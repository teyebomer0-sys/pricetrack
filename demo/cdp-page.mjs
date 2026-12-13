// [[CDP — sayfada content script dünyasını bul ve veriyi oku]]
const list = await (await fetch("http://127.0.0.1:9222/json/list")).json();
const page = list.find((t) => t.type === "page" && t.url.includes("localhost:8099"));
if (!page) { console.log("SAYFA YOK"); process.exit(1); }

const ws = new WebSocket(page.webSocketDebuggerUrl);
const pending = new Map();
const ctxs = [];
const logs = [];
let id = 0;
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === "Runtime.executionContextCreated") ctxs.push(m.params.context);
  if (m.method === "Runtime.consoleAPICalled") {
    logs.push({ ctx: m.params.executionContextId, type: m.params.type,
      args: (m.params.args || []).map((a) => a.value ?? a.description ?? "").join(" ") });
  }
};
const send = (method, params = {}) =>
  new Promise((res, ext) => {
    const i = ++id;
    pending.set(i, (m) => (m.error ? ext(new Error(m.error.message)) : res(m)));
    ws.send(JSON.stringify({ id: i, method, params }));
  });
await new Promise((r) => (ws.onopen = r));
await send("Runtime.enable");
await send("Page.enable");

const evalIn = async (ctxId, expr) => {
  const x = await send("Runtime.evaluate", { expression: expr, contextId: ctxId, returnByValue: true, awaitPromise: true });
  if (x.result?.exceptionDetails) return "ERR " + (x.result.exceptionDetails.exception?.description || x.result.exceptionDetails.text);
  return x.result?.result?.value;
};

// yenile → tüm world'ler yeniden oluşur
ctxs.length = 0;
await send("Page.reload", { ignoreCache: true });
await new Promise((r) => setTimeout(r, 6000));

console.log("context'ler:");
let found = null;
for (const c of ctxs) {
  const v = await evalIn(c.id, `window.__PRICE_TRACKER_DATA__ ? "HAS_DATA" : (window.__PRICE_TRACKER__ ? "HAS_API" : "EMPTY")`);
  console.log(` ctx ${c.id} default=${c.auxData?.isDefault} origin=${c.origin} → ${v}`);
  if (v !== "EMPTY" && !found) found = c;
}

if (found) {
  const d = await evalIn(found.id, "JSON.parse(JSON.stringify(window.__PRICE_TRACKER_DATA__))");
  if (typeof d === "string" && d.startsWith("ERR")) console.log(d);
  else {
    console.log("\n=== window.__PRICE_TRACKER_DATA__ ===");
    console.log("ürün:", JSON.stringify(d.product, null, 2));
    console.log("istatistik:", JSON.stringify(d.stats, null, 2));
    console.log("meta:", JSON.stringify(d.meta, null, 2));
  }
  console.log("\nevent fırladı mı:", await evalIn(found.id,
    "new Promise(r=>{ window.addEventListener('PriceTrackerReady',()=>r(true),{once:true}); setTimeout(()=>r(false),400); })"));
} else {
  console.log("\nhiçbir world'de veri YOK");
}

console.log("\nkonsol logları:");
logs.forEach((l) => console.log(` [ctx ${l.ctx}] ${l.type}: ${l.args.slice(0, 300)}`));
ws.close();
