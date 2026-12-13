// [[Mock Supabase E2E — background.js REST katmanını sahte PostgREST'e karşı koşar]]
// Gerçek anahtar varsa: FT_SUPABASE_URL + FT_ANON_KEY env ile canlı moda geçer.
// Yoksa 127.0.0.1:18080'de bellek-içi mock PostgREST ayağa kalkar.
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const BACKGROUND_SRC = path.join(DIR, "..", "background.js");
const LIVE_URL = process.env.FT_SUPABASE_URL || "";
const LIVE_KEY = process.env.FT_ANON_KEY || "";
const MOCK_PORT = 18080;
const PRICE_PORT = 18081;

// --- mock PostgREST ------------------------------------------------------------------
const db = { products: new Map(), prices: new Map(), seq: 0, posts: { products: 0, prices: 0 } };
const mock = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  const sendJson = (code, obj) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    let json = null;
    try { json = body ? JSON.parse(body) : null; } catch {}
    if (req.method === "POST" && u.pathname === "/rest/v1/products") {
      db.posts.products++;
      const rows = (json || []).map((p) => {
        const existing = db.products.get(p.clean_url);
        const row = existing || { id: `p${++db.seq}`, created_at: new Date().toISOString() };
        Object.assign(row, p, { id: row.id });
        db.products.set(p.clean_url, row);
        return row;
      });
      return sendJson(201, rows);
    }
    if (req.method === "POST" && u.pathname === "/rest/v1/price_history") {
      db.posts.prices++;
      const rows = (json || []).map((h) => {
        const row = { product_id: h.product_id, price: h.price, recorded_date: h.recorded_date, created_at: new Date().toISOString() };
        db.prices.set(`${h.product_id}|${h.recorded_date}`, row);
        return row;
      });
      return sendJson(201, rows);
    }
    if (req.method === "GET" && u.pathname === "/rest/v1/products") {
      const cu = (u.searchParams.get("clean_url") || "").replace(/^eq\./, "");
      const pid = (u.searchParams.get("id") || "").replace(/^eq\./, "");
      const rows = [...db.products.values()].filter((p) => (!cu || p.clean_url === cu) && (!pid || p.id === pid));
      return sendJson(200, rows);
    }
    if (req.method === "GET" && u.pathname === "/rest/v1/price_history") {
      const pid = (u.searchParams.get("product_id") || "").replace(/^eq\./, "");
      const limit = parseInt(u.searchParams.get("limit") || "365", 10);
      const rows = [...db.prices.values()]
        .filter((r) => !pid || r.product_id === pid)
        .sort((a, b) => a.recorded_date.localeCompare(b.recorded_date))
        .slice(0, limit);
      return sendJson(200, rows);
    }
    return sendJson(404, { message: `mock: bilinmeyen ${req.method} ${u.pathname}`, code: "404" });
  });
});
if (!LIVE_URL) await new Promise((r) => mock.listen(MOCK_PORT, "127.0.0.1", r));

// --- değişmiş fiyat sunucusu (collector bildirimi için) -------------------------------
const demoHtml = fs.readFileSync(path.join(DIR, "product.html"), "utf8")
  .replaceAll("1299.90", "1199.90")
  .replaceAll("1.299,90", "1.199,90");
const amazonHtml = `<!DOCTYPE html><html lang="tr"><head><title>Amazon Kulaklık X</title></head><body>
<h1>Amazon Kulaklık X</h1>
<div id="corePrice_feature_div"><span class="a-offscreen">1.199,90 ₺</span></div>
<span class="a-price-whole">1.199</span>
</body></html>`;
const priceServer = http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(req.url.includes("/dp/") ? amazonHtml : demoHtml);
});
await new Promise((r) => priceServer.listen(PRICE_PORT, "127.0.0.1", r));

// --- chrome stub ----------------------------------------------------------------------
const storageData = {};
const notifications = [];
let messageHandler = null;
globalThis.chrome = {
  storage: {
    local: {
      get: async (defaults) => {
        const out = {};
        for (const k of Object.keys(defaults || {})) out[k] = k in storageData ? storageData[k] : defaults[k];
        return out;
      },
      set: async (obj) => { Object.assign(storageData, obj); },
    },
    session: { get: async (d) => ({}), set: async () => {} },
  },
  alarms: {
    create: () => {},
    get: (_name, cb) => { if (cb) cb(null); },
    clear: async () => true,
    onAlarm: { addListener: () => {} },
  },
  runtime: {
    onInstalled: { addListener: () => {} },
    onStartup: { addListener: () => {} },
    onMessage: { addListener: (fn) => { messageHandler = fn; } },
    getURL: (p) => "chrome-extension://test/" + p,
    getManifest: () => ({ name: "test", version: "0" }),
    id: "testext",
  },
  notifications: { create: (id, opt) => { notifications.push({ id, opt }); } },
  tabs: { query: async () => [], create: async () => ({ id: 999 }), remove: async () => {}, sendMessage: async () => null },
  scripting: { executeScript: async () => [{ result: null }] },
};

// --- background.js'i hedef URL ile kopyala ve içe aktar --------------------------------
let bgCode = fs.readFileSync(BACKGROUND_SRC, "utf8");
const targetUrl = LIVE_URL || `http://127.0.0.1:${MOCK_PORT}`;
bgCode = bgCode.replace(/const SUPABASE_URL\s*=\s*"[^"]*"/, `const SUPABASE_URL = "${targetUrl}"`);
bgCode = bgCode.replace(/const SUPABASE_ANON_KEY\s*=\s*"[^"]*"/, `const SUPABASE_ANON_KEY = "${LIVE_KEY || "test-anon-key-mock"}"`);
const tmpModule = path.join(os.tmpdir(), `ft-bg-test-${Date.now()}.mjs`);
fs.writeFileSync(tmpModule, bgCode);
await import(pathToFileURL(tmpModule).href);

const results = [];
function check(label, cond, detail = "") {
  results.push({ label, pass: !!cond });
  console.log(`${cond ? "PASS" : "FAIL"} ${label}${detail ? " → " + detail : ""}`);
}
function send(msg) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("yanıt zaman aşımı: " + msg.type)), 20_000);
    try {
      const ret = messageHandler(msg, {}, (resp) => { clearTimeout(timer); resolve(resp); });
      if (ret !== true) { /* bazı handler'lar senkron yanıt verir */ }
    } catch (e) { clearTimeout(timer); reject(e); }
  });
}

const PRODUCT = {
  layer: "json-ld",
  title: "Kablosuz Kulaklık Pro — SesLab",
  price: 1299.9,
  salesCount: 1240,
  currency: "TRY",
  image: null,
  externalId: "DEMO-4821",
  cleanUrl: `http://127.0.0.1:${PRICE_PORT}/urun`,
  site: "other",
  sourceUrl: `http://127.0.0.1:${PRICE_PORT}/urun`,
  scrapedAt: new Date().toISOString(),
};
const mode = LIVE_URL ? "CANLI" : "MOCK";
console.log(`mod: ${mode} · hedef: ${targetUrl}`);

// 1) TRACK → ürün + fiyat yazılır, geçmiş döner
const r1 = await send({ type: "PRICE_TRACKER_TRACK", payload: PRODUCT });
check("TRACK ok", r1?.ok === true, JSON.stringify(r1?.error || r1?.productId || ""));
const hist1 = r1?.history || r1?.data?.history || [];
check("TRACK geçmişte fiyat var", hist1.some((h) => Number(h.price) === 1299.9), `kayıt: ${hist1.length}`);
if (!LIVE_URL) check("mock POST products>=1", db.posts.products >= 1, `products=${db.posts.products} prices=${db.posts.prices}`);
if (!LIVE_URL) check("mock POST price_history>=1", db.posts.prices >= 1, `prices=${db.posts.prices}`);
const productId = r1?.productId || r1?.data?.productId || null;

// 2) aynı ürün aynı fiyat → tekrar yazma (dedupe) — mock POST sayıları artmamalı
const before = { ...db.posts };
const r2 = await send({ type: "PRICE_TRACKER_TRACK", payload: PRODUCT });
if (!LIVE_URL) check("aynı gün tekrar yazma yok", db.posts.prices === before.prices, `prices ${before.prices}→${db.posts.prices}`);

// 3) ürün havuza kaydedilir (collector lastPrice=1299.9 ile)
await send({ type: "PRICE_TRACKER_REGISTER", payload: PRODUCT });

// 4) COLLECT_NOW → collector 18081'den güncel fiyatı (1199.9) çeker, yazar, bildirim atar
const r4 = await send({ type: "PRICE_TRACKER_COLLECT_NOW" });
check("COLLECT_NOW ok", r4?.ok === true, JSON.stringify(r4?.status || r4?.error || ""));
const status = await send({ type: "PRICE_TRACKER_STATUS" });
check("STATUS havuz>=1", (status?.pool ?? 0) >= 1, `pool=${status?.pool}`);
check("STATUS checked>=1", (status?.status?.checked ?? 0) >= 1, `checked=${status?.status?.checked} written=${status?.status?.written}`);
if (!LIVE_URL) {
  const todayRows = [...db.prices.values()].filter((r) => r.product_id === productId);
  check("mock bugün tek satır + güncel fiyat 1199.9", todayRows.length === 1 && Number(todayRows[0].price) === 1199.9,
    JSON.stringify(todayRows));
}
check("fiyat düşüşü bildirimi oluşturuldu", notifications.length >= 1, JSON.stringify(notifications[0]?.opt?.message || "yok"));

// 5) HISTORY sorgusu güncellenmiş fiyatı görür
if (productId) {
  const r5 = await send({ type: "PRICE_TRACKER_HISTORY", productId, limit: 30 });
  const h = r5?.history || [];
  check("HISTORY son kayıt 1199.9", h.length >= 1 && Number(h[h.length - 1].price) === 1199.9, JSON.stringify(h.slice(-1)));
}

// 6) Collector Amazon offscreen çıkarımı: parça fiyat (1.199) değil tam fiyat (1199.9) yazılmalı
const PRODUCT2 = {
  layer: "dom-heuristic", title: "Amazon Kulaklık X", price: 1199.9, currency: "TRY",
  image: null, externalId: "amz-B08N5WRWNW",
  cleanUrl: `http://127.0.0.1:${PRICE_PORT}/dp/B08N5WRWNW`, site: "amazon",
  sourceUrl: `http://127.0.0.1:${PRICE_PORT}/dp/B08N5WRWNW`, scrapedAt: new Date().toISOString(),
};
const r6a = await send({ type: "PRICE_TRACKER_TRACK", payload: PRODUCT2 });
await send({ type: "PRICE_TRACKER_REGISTER", payload: PRODUCT2 });
await send({ type: "PRICE_TRACKER_COLLECT_NOW" });
if (!LIVE_URL) {
  const rows2 = [...db.prices.values()].filter((r) => r.product_id === r6a?.productId);
  check("collector Amazon offscreen fiyatı (1199.9, parça değil)", rows2.length === 1 && Number(rows2[0].price) === 1199.9, JSON.stringify(rows2));
}

// 6.5) cleanUrl ile HISTORY: yerel + sunucu geçmişi birleşmeli (seed'lenmiş eski nokta dahil)
if (!LIVE_URL && productId) {
  db.prices.set(`${productId}|2026-12-10`, { product_id: productId, price: 1099.9, recorded_date: "2026-12-10" });
  const r65 = await send({ type: "PRICE_TRACKER_HISTORY", cleanUrl: PRODUCT.cleanUrl, limit: 365 });
  const h65 = r65?.history || [];
  check("cleanUrl HISTORY sunucu geçmişini de içeriyor", h65.length >= 2 && Number(h65[0].price) === 1099.9 && Number(h65[h65.length - 1].price) === 1199.9, JSON.stringify(h65));
}

// 6.6) productId ile HISTORY: yerel gün-içi noktalar da birleşmeli (remote-only değil)
if (!LIVE_URL && productId) {
  const r66 = await send({ type: "PRICE_TRACKER_HISTORY", productId, limit: 365 });
  const h66 = r66?.history || [];
  check("productId HISTORY yerel noktaları da içeriyor", h66.some((x) => Number(x.price) === 1299.9) && h66.some((x) => Number(x.price) === 1099.9), JSON.stringify(h66.map((x) => x.price)));
}

// 6.7) HISTORY limiti: cleanUrl dalı da limiti uygular (son N kayıt)
if (!LIVE_URL && productId) {
  const r67 = await send({ type: "PRICE_TRACKER_HISTORY", cleanUrl: PRODUCT.cleanUrl, limit: 2 });
  const h67 = r67?.history || [];
  check("HISTORY limiti uygulanıyor", h67.length === 2 && Number(h67[1].price) === 1199.9, JSON.stringify(h67.map((x) => x.price)));
}

// 6.8) remote created_at zaman damgası merge'e işleniyor
if (!LIVE_URL && productId) {
  const SEED_TS = "2026-12-09T08:00:00.000Z";
  db.prices.set(`${productId}|2026-12-09`, { product_id: productId, price: 1049.9, recorded_date: "2026-12-09", created_at: SEED_TS });
  const r68 = await send({ type: "PRICE_TRACKER_HISTORY", cleanUrl: PRODUCT.cleanUrl, limit: 365 });
  const h68 = r68?.history || [];
  const seeded = h68.find((x) => Number(x.price) === 1049.9);
  check("remote created_at ts olarak korunuyor", seeded?.ts === Date.parse(SEED_TS), JSON.stringify(seeded));
}

// 7) Ölü kayıt koruması: failCount>=4 sonrası collector aynı URL'yi tekrar denemez
const DEAD_URL = "http://127.0.0.1:9/olu-urun";
await send({ type: "PRICE_TRACKER_REGISTER", payload: { cleanUrl: DEAD_URL, title: "Ölü Ürün", price: 100, currency: "TRY", site: "other", externalId: null, image: null } });
if (storageData.tracked?.[DEAD_URL]) storageData.tracked[DEAD_URL].failCount = 3;
await send({ type: "PRICE_TRACKER_COLLECT_NOW" }); // ilk deneme: başarısız -> failCount 4 -> dead işaretlenmeli
const dead1 = storageData.tracked?.[DEAD_URL];
check("ölü kayıt ilk denemede işaretlendi", dead1?.dead === true, JSON.stringify({ fail: dead1?.failCount, dead: dead1?.dead }));
if (storageData.tracked?.[DEAD_URL]) storageData.tracked[DEAD_URL].lastAttempt = 0; // backoff'u bayatlat: yine de atlanmalı
await send({ type: "PRICE_TRACKER_COLLECT_NOW" }); // ikinci tur: ölü kayıt atlanmalı
const stAfter = await send({ type: "PRICE_TRACKER_STATUS" });
check("ölü kayıt ikinci turda atlandı", (stAfter?.status?.checked ?? -1) === 0, `checked=${stAfter?.status?.checked}`);

// 8) Arama sayfası kaydı collector'da atlanır (havuz kirlenmesi koruması)
const SEARCH_URL = "https://www.trendyol.com/sr?q=kulaklik";
await send({ type: "PRICE_TRACKER_REGISTER", payload: { cleanUrl: SEARCH_URL, title: "Arama Sonuçları", price: 899, currency: "TRY", site: "trendyol", externalId: null, image: null } });
await send({ type: "PRICE_TRACKER_COLLECT_NOW" });
const st8 = await send({ type: "PRICE_TRACKER_STATUS" });
check("arama kaydı collector'da atlandı", (st8?.status?.checked ?? -1) === 0, `checked=${st8?.status?.checked}`);

// 9) Satış sayısı: tracked kayda + yerel geçmiş noktasına işleniyor
if (!LIVE_URL) {
  const tr9 = storageData.tracked?.[PRODUCT.cleanUrl];
  check("tracked kayda satış sayısı işlendi", tr9?.salesCount === 1240, JSON.stringify(tr9?.salesCount));
  const r9 = await send({ type: "PRICE_TRACKER_HISTORY", cleanUrl: PRODUCT.cleanUrl, limit: 365 });
  const h9 = r9?.history || [];
  check("geçmiş noktasında satış sayısı var", h9.some((x) => x.sales === 1240), JSON.stringify(h9.map((x) => x.sales)));
}

const failed = results.filter((r) => !r.pass);
console.log(`\n=== SONUÇ (${mode}): ${results.length - failed.length}/${results.length} PASS${failed.length ? `, ${failed.length} FAIL` : ""} ===`);
mock.close?.();
priceServer.close();
process.exit(failed.length ? 1 : 0);
