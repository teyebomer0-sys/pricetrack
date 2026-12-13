// [[CDP teşhis — konsol logları + enjeksiyon durumu + manuel tetik]]
const list = await (await fetch("http://127.0.0.1:9222/json/list")).json();
const page = list.find((t) => t.type === "page" && t.url.includes("localhost:8099"));
if (!page) { console.log("SAYFA YOK"); process.exit(1); }

const ws = new WebSocket(page.webSocketDebuggerUrl);
const pending = new Map();
const logs = [];
let id = 0;
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === "Runtime.consoleAPICalled") {
    const args = (m.params.args || []).map((a) => a.value ?? a.description ?? "").join(" ");
    logs.push(`${m.params.type}: ${args}`);
  }
  if (m.method === "Runtime.exceptionThrown") {
    logs.push("EXCEPTION: " + JSON.stringify(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text));
  }
};
const send = (method, params = {}) =>
  new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });

await new Promise((r) => (ws.onopen = r));
await send("Runtime.enable");
await send("Page.enable");

const evalJs = async (expr) => {
  const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) return "ERR: " + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
  return r.result?.result?.value;
};

console.log("enjeksiyon durumu:", await evalJs(`JSON.stringify({
  ready: document.readyState,
  hasChrome: typeof chrome !== "undefined",
  hasRuntime: typeof chrome !== "undefined" && !!chrome.runtime,
  runtimeId: typeof chrome !== "undefined" && chrome.runtime ? chrome.runtime.id : null,
  apiVar: !!window.__PRICE_TRACKER__,
  dataVar: !!window.__PRICE_TRACKER_DATA__
})`));

// sayfayı yeniden yükle → content script bu sefer enjekte olur
console.log("sayfa yeniden yükleniyor…");
await send("Page.reload", { ignoreCache: true });
await new Promise((r) => setTimeout(r, 4500));

let data = null;
for (let i = 0; i < 15; i++) {
  data = await evalJs("window.__PRICE_TRACKER_DATA__ ? JSON.parse(JSON.stringify(window.__PRICE_TRACKER_DATA__)) : null");
  if (data) break;
  await new Promise((r) => setTimeout(r, 500));
}

console.log("\n--- konsol logları ---");
logs.forEach((l) => console.log(l));

if (data) {
  console.log("\n=== window.__PRICE_TRACKER_DATA__ ===");
  console.log("ürün:", JSON.stringify(data.product, null, 2));
  console.log("istatistik:", JSON.stringify(data.stats, null, 2));
  console.log("meta:", JSON.stringify(data.meta, null, 2));
  console.log("event fırladı mı:", await evalJs(
    "new Promise(r=>{ window.addEventListener('PriceTrackerReady',()=>r(true),{once:true}); setTimeout(()=>r(false),300); })"
  ));
} else {
  console.log("\nHÂLÂ VERİ YOK");
}
ws.close();
