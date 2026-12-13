// [[e2e — gerçek Chrome'u ayrı profilde açar, eklentiyi yükler, uçtan uca doğrular]]
// Kullanıcının kendi Chrome'una dokunmaz: ayrı profil + ayrı port (9333).
// Denetler: content.js enjeksiyonu, background yerel yazımı, dashboard render'ı.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const EXT = path.resolve(import.meta.dirname, "..");
const PORT = 9333;
const PROFILE = mkdtempSync(path.join(tmpdir(), "ft-e2e-"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);

// NOT: Chrome 137+ `--load-extension` bayrağını kaldırdı. Eklentiyi CDP'nin
// Extensions.loadUnpacked komutuyla yüklüyoruz (--enable-unsafe-extension-debugging şart).
const chrome = spawn(CHROME, [
  "--headless",
  "--enable-unsafe-extension-debugging",
  `--user-data-dir=${PROFILE}`,
  `--remote-debugging-port=${PORT}`,
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-features=DialMediaRouteProvider",
  "about:blank",
], { stdio: "ignore" });

let failed = 0;
const check = (name, ok, extra = "") => {
  log(`${ok ? "✓" : "✗"} ${name}${extra ? " — " + extra : ""}`);
  if (!ok) failed++;
};

function connect(wsUrl) {
  return new Promise((resolve) => {
    const ws = new WebSocket(wsUrl);
    const pending = new Map();
    let id = 0;
    const contexts = [];
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.method === "Runtime.executionContextCreated") contexts.push(m.params.context);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    };
    const send = (method, params = {}) =>
      new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
    ws.onopen = () => resolve({ ws, send, contexts });
  });
}

async function evaluate(conn, expr, contextId) {
  const r = await conn.send("Runtime.evaluate", {
    expression: expr, returnByValue: true, awaitPromise: true, ...(contextId ? { contextId } : {}),
  });
  if (r.result?.exceptionDetails) return { __error: r.result.exceptionDetails.text };
  return r.result?.result?.value;
}

async function targets() {
  const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
  return r.json();
}

async function newTab(url) {
  // yeni Chrome sürümleri PUT ister, eskisi GET — ikisini de dene
  for (const method of ["PUT", "GET"]) {
    const r = await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(url)}`, { method });
    if (r.ok) return r.json();
    await sleep(150);
  }
  throw new Error("sekme açılamadı");
}

try {
  // 1) Chrome + CDP hazır mı
  let up = false;
  for (let i = 0; i < 60; i++) {
    try { await fetch(`http://127.0.0.1:${PORT}/json/version`); up = true; break; } catch { await sleep(250); }
  }
  check("Chrome açıldı (headless, ayrı profil)", up);
  if (!up) throw new Error("CDP yok");

  // 2) Eklentiyi CDP ile yükle → extension id
  const ver = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
  const browser = await connect(ver.webSocketDebuggerUrl);
  const loaded = await browser.send("Extensions.loadUnpacked", { path: EXT });
  const extId = loaded.result?.id;
  check("eklenti yüklendi", !!extId, extId || JSON.stringify(loaded.error));
  if (!extId) throw new Error("eklenti yüklenemedi");

  let sw = null;
  for (let i = 0; i < 40; i++) {
    // Chrome'da başka bileşen eklentileri de var: bizim id'mizle eşleşeni bul
    sw = (await targets()).find((t) => t.type === "service_worker" && t.url.includes(extId));
    if (sw) break;
    await sleep(250);
  }
  check("Eklenti service worker yüklendi", !!sw, sw?.url);
  if (!sw) throw new Error("eklenti yüklenmedi");


  // 3) Service worker konsolu: hata var mı
  const swConn = await connect(sw.webSocketDebuggerUrl);
  await swConn.send("Runtime.enable");
  const swErrors = [];
  swConn.ws.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.method === "Runtime.exceptionThrown") swErrors.push(m.params.exceptionDetails.text);
  });
  // sendMessage service worker'dan kendine gitmez → manifest'ten bak
  // Service worker bağlamı hazır olmadan evaluate boş dönebiliyor (yüklü makinede
  // görüldü: iki kontrol üst üste düştü). Aynı kontrolü kısa aralıkla tekrar dene.
  let man = null;
  for (let i = 0; i < 10; i++) {
    man = await evaluate(swConn, "JSON.parse(JSON.stringify(chrome.runtime.getManifest()))");
    if (man?.name) break;
    await sleep(300);
  }
  check("manifest okundu", !!man?.name, man?.name);
  check("scripting izni var", (man?.permissions || []).includes("scripting"), (man?.permissions || []).join(","));

  // 4) Demo ürün sayfası → content.js enjekte oldu mu
  await newTab("http://127.0.0.1:8099/");
  await sleep(2500);
  const page = (await targets()).find((t) => t.type === "page" && t.url.includes("8099"));
  const pageConn = await connect(page.webSocketDebuggerUrl);
  await pageConn.send("Runtime.enable");
  const pageErrors = [];
  pageConn.ws.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.method === "Runtime.exceptionThrown") {
      const d = m.params.exceptionDetails;
      pageErrors.push(d.exception?.description || d.text);
    }
  });

  // content script AYRI bir JS dünyasında koşar: window.__PRICE_TRACKER_DATA__ ana
  // dünyadan görünmez. Veriyi kendi dünyasının bağlamında okuyoruz.
  let isoCtx = null;
  for (let i = 0; i < 20; i++) {
    isoCtx = pageConn.contexts.find((c) => c.auxData?.type === "isolated")?.id || null;
    if (isoCtx) break;
    await sleep(250);
  }
  check("content script kendi dünyasında yüklendi", !!isoCtx, isoCtx ? `context ${isoCtx}` : "izole dünya yok");

  const READ = "window.__PRICE_TRACKER_DATA__ ? JSON.parse(JSON.stringify(window.__PRICE_TRACKER_DATA__)) : null";
  let data = null;
  for (let i = 0; i < 20; i++) {
    data = await evaluate(pageConn, READ, isoCtx);
    if (data?.product) break;
    await sleep(500);
  }
  check("content.js veri yayınladı", !!data?.product,
    data?.product ? `${data.product.title} · ${data.product.price} ${data.product.currency} · katman=${data.product.layer}` : "veri yok");
  if (!data?.product) {
    const diag = await evaluate(pageConn, `JSON.parse(JSON.stringify({
      api: typeof window.__PRICE_TRACKER__,
      ext: typeof chrome !== 'undefined' && chrome.runtime ? chrome.runtime.id : 'yok',
      ready: document.readyState,
      ld: document.querySelectorAll('script[type="application/ld+json"]').length,
      text: document.body?.innerText?.slice(0, 80)
    }))`, isoCtx);
    log("  teşhis:", JSON.stringify(diag));
    if (pageErrors.length) log("  sayfa hataları:", pageErrors.slice(0, 3).join(" | "));
  }
  check("sahte indirim/istatistik bloğu var", !!data?.stats, `kayıt=${data?.stats?.sampleCount}`);
  check("yorumlar sayfanın kendi verisinden geldi (uydurma yok)",
    (data?.product?.reviews?.length || 0) >= 2 &&
      data.product.reviews.every((r) => r.text && r.text.length >= 20 && r.source === "json-ld"),
    `${data?.product?.reviews?.length || 0} yorum · kaynak=${data?.product?.reviews?.[0]?.source || "-"}`);
  // olay ilk yüklemede fırladı (dinleyici yoktu) → yenile deyip bekliyoruz
  check("PriceTrackerReady olayı fırlıyor", await evaluate(pageConn, `new Promise((r) => {
    window.addEventListener('PriceTrackerReady', (e) => r(!!e.detail?.product), { once: true });
    window.__PRICE_TRACKER__.refresh();
    setTimeout(() => r(false), 8000);
  })`, isoCtx));

  // 5) background yerel geçmişe yazdı mı (Supabase YOK — yerel yol)
  await sleep(1200);
  const local = await evaluate(swConn, `new Promise(r => chrome.storage.local.get(null, r))`);
  const histKeys = Object.keys(local || {}).filter((k) => k.startsWith("hist:"));
  const todayKey = `hist:http://127.0.0.1:8099/`;
  const rec = local?.[todayKey] || [];
  check("yerel geçmiş yazıldı", histKeys.length > 0, `${histKeys.length} ürün anahtarı`);
  check("bugünün fiyatı kayıtta", rec.length > 0 && Number(rec.at(-1).price) === 1299.9,
    rec.length ? `${rec.at(-1).recorded_date} = ${rec.at(-1).price}` : "kayıt yok");


  // 6) panel aç → gerçekten çiziyor mu
  await newTab(`chrome-extension://${extId}/dashboard.html`);
  await sleep(3000);
  const dash = (await targets()).find((t) => t.type === "page" && t.url.includes("dashboard.html"));
  const dashConn = await connect(dash.webSocketDebuggerUrl);
  await dashConn.send("Runtime.enable");
  const ui = await evaluate(dashConn, `JSON.parse(JSON.stringify({
    price: document.getElementById('price')?.textContent,
    title: document.getElementById('title')?.textContent,
    low: document.getElementById('low')?.textContent,
    loadingVisible: !document.getElementById('loading')?.hidden &&
      document.getElementById('loading')?.getBoundingClientRect().height > 0,
    panelVisible: !document.getElementById('panel')?.hidden,
    collector: document.getElementById('collector')?.textContent,
    rows: document.querySelectorAll('#rows tr').length,
    chartPaths: document.querySelectorAll('#chart path').length
  }))`);
  check("panel fiyatı çizdi", ui?.price?.includes("1.299"), ui?.price);
  check("panel görünür", ui?.panelVisible === true);
  check("'yükleniyor' yazısı kayboldu", ui?.loadingVisible === false);
  check("toplayıcı durumu okundu (depo bilgisi)", /yerel|supabase/.test(ui?.collector || ""), ui?.collector?.trim());
  check("grafik çizildi", (ui?.chartPaths || 0) >= 2, `${ui?.chartPaths} path`);
  check("kayıt defterinde satır var", (ui?.rows || 0) > 0, `${ui?.rows} satır`);

  // --- sahte indirim dedektörü: gerçek computeStats() fonksiyonuna senaryo veriyoruz ---
  const day = (n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const series = (from, to, price) => {
    const out = [];
    for (let i = from; i <= to; i++) out.push({ d: day(i), p: price });
    return out;
  };
  const cases = [
    { name: "boş geçmiş", hist: [], price: 100, exp: { sampleCount: 0, fake: false, deal: false } },
    {
      name: "sahte indirim (önce zam, sonra 'indirim')",
      hist: [...series(-60, -40, 1000), ...series(-14, -8, 1000), ...series(-7, -3, 1300), ...series(-1, -1, 1200)],
      price: 1200, exp: { fake: true, deal: false },
    },
    {
      name: "gerçek fırsat (90 günün dibi)",
      hist: [...series(-90, -1, 1000), { d: day(0), p: 700 }],
      price: 700, exp: { fake: false, deal: true },
    },
    {
      name: "sabit fiyat (nötr)",
      hist: series(-30, 0, 500), price: 500, exp: { fake: false, deal: false, change: 0 },
    },
    {
      name: "sadece zam (indirim iddiası yok)",
      hist: [...series(-10, -1, 100), { d: day(0), p: 150 }],
      price: 150, exp: { fake: false, deal: false, change: 50 },
    },
    {
      name: "tek kayıt",
      hist: [{ d: day(0), p: 100 }], price: 100, exp: { sampleCount: 1, change: 0 },
    },
  ];
  const results = await evaluate(pageConn, `JSON.parse(JSON.stringify(${JSON.stringify(cases)}.map(c => {
    const s = window.__PRICE_TRACKER__.computeStats(c.hist.map(r => ({ recorded_date: r.d, price: r.p })), c.price);
    return { name: c.name, exp: c.exp, got: { sampleCount: s.sampleCount, fake: s.isFakeDiscount, deal: s.isRealDeal, change: s.changePercent } };
  })))`, isoCtx);
  for (const r of results) {
    const bad = Object.entries(r.exp).filter(([k, v]) => r.got[k] !== v);
    check(`dedektör: ${r.name}`, bad.length === 0,
      bad.length ? bad.map(([k, v]) => `${k} beklenen=${v} gelen=${r.got[k]}`).join(", ") : JSON.stringify(r.got));
  }

  // background'a uzantı sayfasından sor: sendMessage SW'den kendine gitmez
  const bridge = await evaluate(dashConn, `(async () => {
    const ping = await chrome.runtime.sendMessage({ type: 'PING' });
    const pool = await chrome.runtime.sendMessage({ type: 'PRICE_TRACKER_POOL' });
    const tabs = await chrome.tabs.query({});
    const demoTab = tabs.find(t => t.url && t.url.includes('8099'));
    const live = demoTab ? await chrome.tabs.sendMessage(demoTab.id, { type: 'PRICE_TRACKER_GET_DATA' }) : null;
    return { ping, poolSize: pool?.items?.length || 0, livePrice: live?.data?.product?.price ?? null, stats: !!live?.data?.stats };
  })()`);
  check("PING yanıtı (depo yapılandırması)", bridge?.ping?.ok === true, `configured=${bridge?.ping?.configured}`);
  check("toplayıcı havuzunda ürün var", (bridge?.poolSize || 0) > 0, `${bridge?.poolSize || 0} ürün`);
  check("canlı sekmeden veri okunabiliyor", bridge?.livePrice === 1299.9, `${bridge?.livePrice} · istatistik=${bridge?.stats}`);

  // --- toplayıcı turu: bot duvarı olan sayfa gerçek sekme yoluyla okunuyor mu ---
  await newTab("http://127.0.0.1:8099/botwall");
  await sleep(3000);
  const before = await evaluate(dashConn, "(async () => (await chrome.runtime.sendMessage({ type: 'PRICE_TRACKER_POOL' }))?.items?.length || 0)()");
  check("bot duvarlı sayfa havuza girdi", before >= 2, `${before} ürün`);

  await evaluate(dashConn, "chrome.runtime.sendMessage({ type: 'PRICE_TRACKER_COLLECT_NOW' })");
  await sleep(14000);
  const after = await evaluate(dashConn, `(async () => {
    const s = await chrome.runtime.sendMessage({ type: 'PRICE_TRACKER_STATUS' });
    const pool = await chrome.runtime.sendMessage({ type: 'PRICE_TRACKER_POOL' });
    const local = await chrome.storage.local.get(null);
    return {
      status: s.status,
      poolSize: pool?.items?.length || 0,
      wallHist: (local['hist:http://127.0.0.1:8099/botwall'] || []).length,
      errs: (pool?.items || []).map(i => i.lastError).filter(Boolean)
    };
  })()`);
  check("toplayıcı turu çalıştı", (after?.status?.checked || 0) >= 2,
    `checked=${after?.status?.checked} yazılan=${after?.status?.written} hata=${after?.status?.errors}`);
  check("bot duvarı sekme yoluyla aşıldı (geçmiş yazıldı)", (after?.wallHist || 0) > 0,
    `botwall kayıt=${after?.wallHist || 0}`);
  check("toplayıcı hata bırakmadı", (after?.errs || []).length === 0, (after?.errs || []).join(" | "));

  // --- geçmiş her gün büyümeli: fiyat sabit kalsa da günlük nokta yazılmalı ---
  const daily = await evaluate(dashConn, `(async () => {
    const url = 'http://127.0.0.1:8099/';
    await chrome.storage.local.set({ ['hist:' + url]: [{ recorded_date: '2026-12-01', price: 1299.9, ts: 1 }] });
    const tabs = await chrome.tabs.query({});
    const t = tabs.find((x) => x.url && x.url.includes('8099') && !x.url.includes('botwall'));
    if (!t) return { n: -1 };
    const d = await chrome.tabs.sendMessage(t.id, { type: 'PRICE_TRACKER_GET_DATA' });
    await chrome.runtime.sendMessage({ type: 'PRICE_TRACKER_TRACK', payload: d.data.product });
    const after = (await chrome.storage.local.get({ ['hist:' + url]: [] }))['hist:' + url];
    return { n: after.length, dates: after.map((r) => r.recorded_date), last: after.at(-1)?.price };
  })()`);
  check("fiyat değişmese de günde bir geçmiş noktası yazılıyor", daily?.n === 2 && daily?.last === 1299.9,
    `${daily?.n} kayıt: ${(daily?.dates || []).join(", ")}`);

  // --- aynı ürün başka sitede: kendi geçmişiyle bulunmalı ---
  const crossGroup = await evaluate(dashConn, `(async () => {
    const URL2 = 'https://www.trendyol.com/x/kablosuz-kulaklik-pro-seslab-p-123';
    const tracked = (await chrome.storage.local.get({ tracked: {} })).tracked;
    tracked[URL2] = { title: 'Kablosuz Kulaklık Pro SesLab', site: 'trendyol', currency: 'TRY',
      lastPrice: 1249.9, addedAt: Date.now(), failCount: 0, dead: true };
    await chrome.storage.local.set({ tracked, ['hist:' + URL2]: [
      { recorded_date: '2026-12-05', price: 1399.9, ts: 1 },
      { recorded_date: '2026-12-10', price: 1249.9, ts: 2 }
    ] });
    const g = await chrome.runtime.sendMessage({ type: 'PRICE_TRACKER_GROUP',
      title: 'Kablosuz Kulaklık Pro — SesLab', cleanUrl: 'http://127.0.0.1:8099/' });
    return { n: g?.items?.length || 0, site: g?.items?.[0]?.site || null, hist: g?.items?.[0]?.history?.length || 0 };
  })()`);
  check("aynı ürün başka sitede geçmişiyle bulunuyor", (crossGroup?.n || 0) >= 1 && (crossGroup?.hist || 0) >= 2,
    `${crossGroup?.n} ürün · ${crossGroup?.site} · ${crossGroup?.hist} kayıt`);
  check("barkod (gtin) sayfadan okundu", data?.product?.gtin === "8690000000017", String(data?.product?.gtin));

  // --- barkod eşleşmesi: başlıklar hiç benzemese de aynı GTIN = aynı ürün ---
  const gtinGroup = await evaluate(dashConn, `(async () => {
    const URL3 = 'https://www.hepsiburada.com/x/xyz-p-999';
    const tracked = (await chrome.storage.local.get({ tracked: {} })).tracked;
    tracked[URL3] = { title: 'SesLab SL-700 TWS', site: 'hepsiburada', currency: 'TRY',
      gtin: '8690000000017', lastPrice: 1219.9, addedAt: Date.now(), failCount: 0, dead: true };
    await chrome.storage.local.set({ tracked, ['hist:' + URL3]: [{ recorded_date: '2026-12-09', price: 1219.9, ts: 1 }] });
    const g = await chrome.runtime.sendMessage({ type: 'PRICE_TRACKER_GROUP',
      title: 'Kablosuz Kulaklık Pro — SesLab', cleanUrl: 'http://127.0.0.1:8099/', gtin: '8690000000017' });
    const hit = (g?.items || []).find((x) => x.site === 'hepsiburada');
    return { found: !!hit, match: hit?.match || null };
  })()`);
  check("barkod aynıysa başlık farklı olsa da ürün bulunuyor", gtinGroup?.found === true && gtinGroup?.match === "gtin",
    `eşleşme türü=${gtinGroup?.match}`);

  // --- aynı sitenin BAŞKA İLANI (başka satıcı) da kıyaslamaya girmeli ---
  const sameSiteGroup = await evaluate(dashConn, `(async () => {
    const URL4 = 'http://127.0.0.1:8099/satici-2/kablosuz-kulaklik-pro-seslab-p-77';
    const tracked = (await chrome.storage.local.get({ tracked: {} })).tracked;
    tracked[URL4] = { title: 'Kablosuz Kulaklık Pro SesLab', site: 'demo', currency: 'TRY',
      lastPrice: 1349.9, addedAt: Date.now(), failCount: 0, dead: true };
    await chrome.storage.local.set({ tracked, ['hist:' + URL4]: [{ recorded_date: '2026-12-08', price: 1349.9, ts: 1 }] });
    const g = await chrome.runtime.sendMessage({ type: 'PRICE_TRACKER_GROUP',
      title: 'Kablosuz Kulaklık Pro — SesLab', cleanUrl: 'http://127.0.0.1:8099/' });
    const hit = (g?.items || []).find((x) => x.cleanUrl === URL4);
    return { found: !!hit, sameSite: hit?.sameSite ?? null };
  })()`);
  check("aynı sitenin başka ilanı da kıyaslamaya giriyor", sameSiteGroup?.found === true && sameSiteGroup?.sameSite === true,
    `bulundu=${sameSiteGroup?.found} sameSite=${sameSiteGroup?.sameSite}`);

  const chart = await evaluate(dashConn, `(async () => {
    document.getElementById('back').click();
    await new Promise((r) => setTimeout(r, 3500));
    const lg = document.getElementById('chartLegend');
    return {
      paths: document.querySelectorAll('#chart path').length,
      legend: lg ? !lg.hidden : null,
      legendText: lg?.textContent?.trim() || '',
      reviews: document.querySelectorAll('#reviewsList .review-item').length,
      reviewCount: document.getElementById('reviewsCount')?.textContent || ''
    };
  })()`);
  check("başka sitenin geçmişi ana grafikte çiziliyor", chart?.legend === true && (chart?.paths || 0) >= 3,
    `${chart?.paths} path · ${chart?.legendText}`);
  check("kıyas: gün gün en düşük çizgisi ve lejantı var", String(chart?.legendText || "").includes("en düşük"),
    String(chart?.legendText || "").slice(0, 120));
  check("yorumlar panelde gerçek metinle görünüyor", (chart?.reviews || 0) >= 2,
    `${chart?.reviews} yorum · ${chart?.reviewCount?.trim()}`);

  check("service worker'da yakalanmamış hata yok", swErrors.length === 0, swErrors.join(" | "));
} catch (e) {
  check("test çalıştı", false, e.message);
} finally {
  chrome.kill();
  await sleep(600);
  try { rmSync(PROFILE, { recursive: true, force: true }); } catch {}
  log(failed === 0 ? "\nSONUÇ: hepsi geçti" : `\nSONUÇ: ${failed} kontrol başarısız`);
  process.exit(failed === 0 ? 0 : 1);
}
