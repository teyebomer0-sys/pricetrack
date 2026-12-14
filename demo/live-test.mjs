// [[Canlı test v2 — gerçek arama sayfası → ilk ürüne tıkla → ürün verisini oku]]
// ÖNEMLİ: Bu script host-resolver-rules İÇERMEYEN profilde koşmalı (fixture
// resolver'ı gerçek hostları 127.0.0.1'e çevirir ve sonuçları bozar).
// Bot duvarına takılırsa olduğu gibi kaydeder; bypass zorlamaz.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(DIR, "..", "..", "canli-test-raporlari");
const EXT_PATH = path.join(os.tmpdir(), "pt-ext");

const TARGETS_ALL = [
  { site: "trendyol", search: "https://www.trendyol.com/sr?q=kablosuz+kulaklik",
    direct: "https://www.trendyol.com/havit/h668bt-anc-bluetooth-kulakustu-kulaklik-80-saat-anc-cift-cihaz-destegi-hi-res-audio-p-898881697",
    clickSel: 'a[href*="-p-"]' },
  { site: "hepsiburada", search: "https://www.hepsiburada.com/ara?q=kablosuz+kulaklik",
    direct: "https://www.hepsiburada.com/anker-soundcore-liberty-4-pro-kulak-ici-bluetooth-kulaklik-aktif-gurultu-engelleme-mat-siyah-a3954-p-HBCV000078VKNR",
    clickSel: 'a[data-test-id="product-card-link"], a[href*="-p-"]' },
  { site: "amazon", search: "https://www.amazon.com.tr/s?k=kablosuz+kulaklik",
    clickSel: '.s-result-item a[href*="/dp/"]' },
  { site: "n11", search: "https://www.n11.com/arama?q=kulaklik",
    clickSel: 'a[href*="/urun/"], a[href*="-p-"]' },
];
const ONLY_ARG = (process.argv.find((a) => a.startsWith("--only=")) || "").split("=")[1] || "";
const TARGETS = ONLY_ARG ? TARGETS_ALL.filter((t) => t.site === ONLY_ARG) : TARGETS_ALL;

const ver = await (await fetch("http://127.0.0.1:9222/json/version")).json();
const bws = new WebSocket(ver.webSocketDebuggerUrl);
const bpend = new Map();
let bid = 0;
bws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && bpend.has(m.id)) { bpend.get(m.id)(m); bpend.delete(m.id); }
};
const bsend = (method, params = {}, sessionId) =>
  new Promise((res, ext) => {
    const i = ++bid;
    bpend.set(i, (m) => (m.error ? ext(new Error(m.error.message)) : res(m)));
    bws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
await new Promise((r) => (bws.onopen = r));
const loaded = await bsend("Extensions.loadUnpacked", { path: EXT_PATH }).catch(() => null);
console.log("eklenti:", loaded?.result?.id || "(zaten yüklü olabilir)");

async function probe(target) {
  const t = await bsend("Target.createTarget", { url: "about:blank" });
  const targetId = t.result.targetId;
  const att = await bsend("Target.attachToTarget", { targetId, flatten: true });
  const sessionId = att.result.sessionId;
  const ctxs = [];
  const onMsg = (e) => {
    const m = JSON.parse(e.data);
    if (m.sessionId !== sessionId) return;
    if (m.method === "Runtime.executionContextCreated") ctxs.push(m.params.context);
  };
  bws.addEventListener("message", onMsg);
  const ssend = (method, params = {}) => bsend(method, params, sessionId);
  await ssend("Runtime.enable").catch(() => {});
  await ssend("Page.enable").catch(() => {});
  ctxs.length = 0;

  const evalAny = async (expr) => {
    for (const c of ctxs) {
      try {
        const x = await ssend("Runtime.evaluate", { expression: expr, contextId: c.id, returnByValue: true, awaitPromise: true });
        const v = x.result?.result?.value;
        if (v !== undefined && v !== null) return v;
      } catch {}
    }
    return null;
  };
  const defaultCtx = () => ctxs.find((c) => c.auxData?.isDefault);

  let navError = null;
  const tryNav = async (u) => {
    const nav = await ssend("Page.navigate", { url: u });
    return nav.result?.errorText || null;
  };
  try { navError = await tryNav(target.direct || target.search); } catch (e) { navError = e.message; }
  if (navError) {
    // geçici ağ hatası (ERR_NETWORK_CHANGED vb.): 3 sn bekleyip bir kez tekrar dene
    await new Promise((r) => setTimeout(r, 3000));
    try { navError = await tryNav(target.direct || target.search); } catch (e) { navError = e.message; }
  }
  await new Promise((r) => setTimeout(r, 6000));

  // ilk ürünün bağlantısını alıp aynı sekmede ürüne git (yeni sekme açan kartları da yakalar)
  let clicked = null;
  const dctx = defaultCtx();
  if (dctx && !navError && !target.direct) {
    const hrefExpr = `(() => {
      const els = [...document.querySelectorAll(${JSON.stringify(target.clickSel)})];
      const good = els.find((el) => { const h = el.href || ""; return !h.includes("sponsored-ads") && (h.includes("/dp/") || h.includes("-p-") || h.includes("/urun/")); });
      const el = good || els.find((el) => !(el.href || "").includes("sponsored-ads")) || els[0];
      return el ? (el.href || el.getAttribute("href")) : null;
    })()`;
    try {
      const x = await ssend("Runtime.evaluate", { expression: hrefExpr, contextId: dctx.id, returnByValue: true, awaitPromise: true });
      clicked = x.result?.result?.value || null;
    } catch {}
    if (!clicked) {
      // ürün kartları geç yükleniyor olabilir: kaydır, bekle, bir kez daha dene
      await ssend("Runtime.evaluate", { expression: "window.scrollTo(0, 1600)", contextId: dctx.id, returnByValue: true }).catch(() => {});
      await new Promise((r) => setTimeout(r, 3500));
      try {
        const x2 = await ssend("Runtime.evaluate", { expression: hrefExpr, contextId: dctx.id, returnByValue: true, awaitPromise: true });
        clicked = x2.result?.result?.value || null;
      } catch {}
    }
    if (clicked) {
      const abs = new URL(clicked, target.search).toString();
      await ssend("Page.navigate", { url: abs }).catch(() => {});
      await new Promise((r) => setTimeout(r, 8000));
    }
  }

  const pageInfoRaw = await evalAny(`JSON.stringify({
    href: location.href, title: document.title,
    body: (document.body?.innerText || "").slice(0, 400)
  })`);
  let info = {};
  try { info = JSON.parse(pageInfoRaw || "{}"); } catch {}

  let data = null;
  for (let i = 0; i < 6 && !data; i++) {
    const v = await evalAny("window.__PRICE_TRACKER_DATA__ ? JSON.parse(JSON.stringify(window.__PRICE_TRACKER_DATA__)) : null");
    if (v && v.product) data = v;
    else await new Promise((r) => setTimeout(r, 800));
  }
  // arama sayfasından kalan bayat veriyi ele: ürün sayfasında değilsek ürünü sayma
  const onProductPage = target.direct ? true : !!clicked;

  const hay = `${info.title || ""} ${info.body || ""}`.toLowerCase();
  const blocked = /robot|captcha|unusual traffic|erişim engellendi|access denied|verify you are|güvenlik doğrulama|bot/.test(hay);

  bws.removeEventListener("message", onMsg);
  await bsend("Target.closeTarget", { targetId }).catch(() => {});

  return {
    site: target.site,
    searchUrl: target.search,
    navError,
    clickedHref: clicked,
    finalUrl: info.href || null,
    title: info.title || null,
    blocked,
    onProductPage,
    product: data && onProductPage ? {
      title: (data.product.title || "").slice(0, 120), price: data.product.price, currency: data.product.currency,
      layer: data.product.layer, site: data.product.site,
      ratingValue: data.product.ratingValue ?? null,
      reviewCount: data.product.reviewCount ?? null,
      sellerName: data.product.sellerName ?? null,
      reviews: (data.product.reviews || []).length,
      trustScore: data.trust?.score ?? null,
    } : null,
    searchPageData: data && !onProductPage ? { price: data.product.price, layer: data.product.layer } : null,
    bodySnippet: (info.body || "").replace(/\s+/g, " ").slice(0, 200),
  };
}

const results = [];
for (const t of TARGETS) {
  console.log(`\n--- ${t.site}: arama açılıyor`);
  const r = await probe(t);
  results.push(r);
  console.log(`sonuç: title=${JSON.stringify(r.title)} blocked=${r.blocked} navError=${r.navError} clicked=${r.clickedHref} product=${r.product ? JSON.stringify(r.product) : "YOK"}`);
  await new Promise((res) => setTimeout(res, 3000));
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const d = new Date();
const pad = (n) => String(n).padStart(2, "0");
const TARIH = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const lines = [
  `# Canlı Test Raporu — ${TARIH}`,
  ``,
  `> demo/live-test.mjs v2 (arama → ilk ürün) · ${new Date().toISOString()}. Bot duvarı bypass edilmez, sonuç olduğu gibi kaydedilir.`,
  ``,
  `| Site | Sonuç | Katman | Fiyat | Puan/Yorum | Güven | Not |`,
  `|---|---|---|---|---|---|---|`,
  ...results.map((r) => {
    const p = r.product;
    const sonuc = r.navError ? `nav: ${r.navError}` : r.blocked ? "bot duvarı/blokaj" : p ? "ürün verisi okundu" : r.searchPageData ? "arama sayfası (ürüne tıklanamadı)" : "veri yok";
    return `| ${r.site} | ${sonuc} | ${p?.layer || "-"} | ${p ? `${p.price} ${p.currency}` : "-"} | ${p?.ratingValue ?? "-"} / ${p?.reviewCount ?? "-"} | ${p?.trustScore ?? "-"} | ${(r.bodySnippet || "").slice(0, 60)} |`;
  }),
  ``,
  `## Detay`,
  ...results.flatMap((r) => [
    `### ${r.site}`,
    `- Arama: ${r.searchUrl}`,
    `- Tıklanan ürün: ${r.clickedHref || "-"}`,
    `- Final URL: ${r.finalUrl || "-"}`,
    `- Başlık: ${r.title || "-"}`,
    `- Ürün: ${r.product ? JSON.stringify(r.product) : "yok"}`,
    `- Sayfa kesiti: ${r.bodySnippet || "-"}`,
    ``,
  ]),
];
const outName = ONLY_ARG ? `${TARIH}-${ONLY_ARG}.md` : `${TARIH}.md`;
fs.writeFileSync(path.join(OUT_DIR, outName), lines.join("\n"));
console.log(`\nrapor: ${path.join(OUT_DIR, outName)}`);
bws.close();
process.exit(0);
