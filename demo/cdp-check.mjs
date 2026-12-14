// [[CDP doğrulama — Node 22 global WebSocket, sıfır bağımlılık]]
const list = await (await fetch("http://127.0.0.1:9222/json/list")).json();
const page = list.find((t) => t.type === "page" && t.url.includes("localhost:8099")) || list.find((t) => t.type === "page");
if (!page) { console.log("SAYFA YOK"); process.exit(1); }

const ws = new WebSocket(page.webSocketDebuggerUrl);
const pending = new Map();
let id = 0;
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
};
const send = (method, params = {}) =>
  new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });

await new Promise((r) => (ws.onopen = r));
await send("Runtime.enable");

const evalJs = async (expr) => {
  const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  return r.result?.result?.value;
};

// sayfa hazır mı + veri oluştu mu bekle
let data = null;
for (let i = 0; i < 20; i++) {
  data = await evalJs("window.__PRICE_TRACKER_DATA__ ? JSON.parse(JSON.stringify(window.__PRICE_TRACKER_DATA__)) : null");
  if (data) break;
  await new Promise((r) => setTimeout(r, 500));
}

console.log("URL:", page.url);
if (!data) {
  console.log("VERİ YOK — events:", await evalJs("window.__PRICE_TRACKER__ ? 'api var' : 'api yok'"));
} else {
  console.log("=== window.__PRICE_TRACKER_DATA__ ===");
  console.log("ürün:", JSON.stringify(data.product, null, 2));
  console.log("istatistik:", JSON.stringify(data.stats, null, 2));
  console.log("meta:", JSON.stringify(data.meta, null, 2));
  console.log("event fırladı mı:", await evalJs(
    "new Promise(r=>{ window.addEventListener('PriceTrackerReady',()=>r(true),{once:true}); setTimeout(()=>r(false),300); })"
  ));
}
ws.close();
