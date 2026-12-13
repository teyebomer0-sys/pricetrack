// [[shot-dash — panelin ekran görüntüsü: ayrı headless Chrome + demo ürün sayfası]]
// Kullanım: node demo/shot-dash.mjs   (demo sunucu 8099 açık olmalı)
// Çıktı: %TEMP%/ft-dash.png yolu yazdırılır.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const EXT = path.resolve(import.meta.dirname, "..");
const PORT = 9344;
const PROFILE = mkdtempSync(path.join(tmpdir(), "ft-shot-"));
const OUT = path.join(tmpdir(), "ft-dash.png");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(CHROME, [
  "--headless",
  "--enable-unsafe-extension-debugging",
  `--user-data-dir=${PROFILE}`,
  `--remote-debugging-port=${PORT}`,
  "--no-first-run",
  "--no-default-browser-check",
  "--hide-scrollbars",
  "about:blank",
], { stdio: "ignore" });

function connect(wsUrl) {
  return new Promise((resolve) => {
    const ws = new WebSocket(wsUrl);
    const pending = new Map();
    let id = 0;
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    };
    const send = (method, params = {}) =>
      new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
    ws.onopen = () => resolve({ ws, send });
  });
}

async function newTab(url) {
  for (const method of ["PUT", "GET"]) {
    const r = await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(url)}`, { method });
    if (r.ok) return r.json();
    await sleep(150);
  }
  throw new Error("sekme açılamadı");
}

try {
  let up = false;
  for (let i = 0; i < 60; i++) {
    try { await fetch(`http://127.0.0.1:${PORT}/json/version`); up = true; break; } catch { await sleep(250); }
  }
  if (!up) throw new Error("CDP açılmadı");

  const ver = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
  const browser = await connect(ver.webSocketDebuggerUrl);
  const loaded = await browser.send("Extensions.loadUnpacked", { path: EXT });
  const extId = loaded.result?.id;
  if (!extId) throw new Error("eklenti yüklenemedi: " + JSON.stringify(loaded.error));

  await newTab("http://127.0.0.1:8099/");
  await sleep(3500);
  await newTab(`chrome-extension://${extId}/dashboard.html`);
  await sleep(4500);

  const page = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json())
    .find((t) => t.type === "page" && t.url.includes("dashboard.html"));
  if (!page) throw new Error("panel sekmesi yok");
  const conn = await connect(page.webSocketDebuggerUrl);

  // SEED_GROUP=1 → aynı ürünün başka ilanlarını (başka site + aynı sitenin başka satıcısı)
  // sahte geçmişle ekle; "en düşük" çizgisi ve lejant böyle görünür.
  if (process.env.SEED_GROUP) {
    await conn.send("Runtime.evaluate", {
      expression: `(async () => {
        const day = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
        const base = [
          { u: 'https://www.trendyol.com/x/kablosuz-kulaklik-pro-seslab-p-123', s: 'trendyol', p: 1249.9 },
          { u: 'https://www.hepsiburada.com/x/kablosuz-kulaklik-pro-seslab-p-9', s: 'hepsiburada', p: 1219.9 },
          { u: 'http://127.0.0.1:8099/satici-2/kablosuz-kulaklik-pro-seslab-p-77', s: 'demo', p: 1349.9 }
        ];
        const tracked = (await chrome.storage.local.get({ tracked: {} })).tracked;
        const set = {};
        base.forEach((b, i) => {
          tracked[b.u] = { title: 'Kablosuz Kulaklık Pro SesLab', site: b.s, currency: 'TRY',
            lastPrice: b.p, addedAt: Date.now(), failCount: 0 };
          set['hist:' + b.u] = Array.from({ length: 8 }, (_, k) => ({
            recorded_date: day(7 - k), ts: Date.now() - (7 - k) * 86400000,
            price: Math.round((b.p + Math.sin(k + i) * 25) * 100) / 100
          }));
        });
        await chrome.storage.local.set({ tracked, ...set });
        return true;
      })()`,
      awaitPromise: true, returnByValue: true,
    });
    await conn.send("Page.reload");
    await sleep(4000);
  }
  // satış geçmişi: açık ürünün yerel geçmiş noktalarına kümülatif "satıldı" sayacı ekle
  const seedSales = await conn.send("Runtime.evaluate", {
    expression: `(async () => {
      const cu = state?.data?.product?.cleanUrl;
      if (!cu) return 'cleanUrl yok';
      const key = 'hist:' + cu;
      const now = state?.data?.product?.price ?? 1299.9;
      const day = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
      let list = (await chrome.storage.local.get({ [key]: [] }))[key] || [];
      if (list.length < 8) { // demo profili boş: 8 günlük sahte geçmiş kur
        list = Array.from({ length: 8 }, (_, k) => ({
          recorded_date: day(7 - k), ts: Date.now() - (7 - k) * 86400000,
          price: Math.round((Number(now) + Math.sin(k) * 18) * 100) / 100,
        }));
      }
      const out = list.map((p, i) => ({ ...p, sales: 960 + i * 22 + (i === list.length - 1 ? 40 : 0) }));
      await chrome.storage.local.set({ [key]: out });
      // ürün sekmesi geçmişi kendi hafızasında tutuyor: yeniden çalıştır (yoksa panel eski 1 noktayı gösterir)
      const tabs = await chrome.tabs.query({});
      const demo = tabs.find((t) => t.id && /8099/.test(t.url || ''));
      if (demo) { try { await chrome.tabs.sendMessage(demo.id, { type: 'PRICE_TRACKER_REFRESH' }); } catch {} }
      return cu + ' nokta=' + out.length;
    })()`,
    awaitPromise: true, returnByValue: true,
  });
  console.log("satış tohumu:", seedSales.result?.result?.value);
  await sleep(2500);
  await conn.send("Page.reload");
  await sleep(4500);
  await conn.send("Page.enable");
  await conn.send("Emulation.setDeviceMetricsOverride", { width: 1240, height: 2600, deviceScaleFactor: 1, mobile: false });
  await sleep(1200);

  const info = await conn.send("Runtime.evaluate", {
    expression: `JSON.stringify({
      panel: !document.getElementById('panel')?.hidden,
      price: document.getElementById('price')?.textContent,
      reviews: document.querySelectorAll('#reviewsList .review-item').length,
      legend: document.getElementById('chartLegend')?.textContent?.trim(),
      signals: document.querySelectorAll('#trustSignals li').length,
      rows: document.querySelectorAll('#rows tr').length,
      salesHidden: document.getElementById('salesChart')?.hidden,
      salesRect: document.getElementById('salesChart')?.getBoundingClientRect().height,
      salesPanelRect: document.querySelector('.sales-panel')?.getBoundingClientRect().height,
      salesEmptyHidden: document.getElementById('salesEmpty')?.hidden,
      salesRows: document.querySelectorAll('#salesRows tr').length,
      salesTableHidden: document.getElementById('salesTable')?.hidden,
      salesFirstRow: document.querySelector('#salesRows tr')?.textContent?.trim()
    })`,
    returnByValue: true,
  });
  console.log("panel durumu:", info.result?.result?.value);

  const shot = await conn.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(OUT, Buffer.from(shot.result.data, "base64"));
  console.log("ekran görüntüsü:", OUT);
} finally {
  chrome.kill();
  await sleep(500);
  try { rmSync(PROFILE, { recursive: true, force: true }); } catch {}
}
