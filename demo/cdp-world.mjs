// [[CDP — isolated world (content script dünyası) tespiti + orada okuma]]
const list = await (await fetch("http://127.0.0.1:9222/json/list")).json();
const page = list.find((t) => t.type === "page" && t.url.includes("localhost:8099"));
if (!page) { console.log("SAYFA YOK"); process.exit(1); }

const ws = new WebSocket(page.webSocketDebuggerUrl);
const pending = new Map();
const contexts = [];
const logs = [];
let id = 0;
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === "Runtime.executionContextCreated") contexts.push(m.params.context);
  if (m.method === "Runtime.executionContextDestroyed") {
    const i = contexts.findIndex((c) => c.id === m.params.executionContextId);
    if (i > -1) contexts.splice(i, 1);
  }
  if (m.method === "Runtime.consoleAPICalled") {
    logs.push({ ctx: m.params.executionContextId, type: m.params.type,
      args: (m.params.args || []).map((a) => a.value ?? a.description ?? "").join(" ") });
  }
  if (m.method === "Runtime.exceptionThrown") {
    logs.push({ ctx: -1, type: "EXCEPTION",
      args: m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text });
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

console.log("mevcut context'ler:");
contexts.forEach((c) => console.log(`  id=${c.id} aux=${JSON.stringify(c.auxData || {})} origin=${c.origin}`));

// sayfayı yenile → content script yeniden enjekte olur, context event'leri yakalanır
contexts.length = 0;
console.log("\nsayfa yeniden yükleniyor…");
await send("Page.reload", { ignoreCache: true });
await new Promise((r) => setTimeout(r, 5000));

console.log("yenileme sonrası context'ler:");
contexts.forEach((c) => console.log(`  id=${c.id} aux=${JSON.stringify(c.auxData || {})} origin=${c.origin}`));

// main world dışındaki her context'te veriyi dene
const tryExpr = async (ctxId, expr) => {
  const r = await send("Runtime.evaluate", { expression: expr, contextId: ctxId, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) return "ERR " + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
  return r.result?.result?.value;
};

let found = null;
for (const c of contexts) {
  const isMain = c.auxData?.isDefault;
  const v = await tryExpr(c.id, `window.__PRICE_TRACKER_DATA__ ? "HAS_DATA" : (window.__PRICE_TRACKER__ ? "HAS_API" : "EMPTY")`);
  console.log(`ctx ${c.id} (default=${isMain}) → ${v}`);
  if (v === "HAS_DATA" || v === "HAS_API") found = c;
}

if (found) {
  console.log("\n=== content script dünyasında veri bulundu (ctx " + found.id + ") ===");
  const data = await tryExpr(found.id, "JSON.parse(JSON.stringify(window.__PRICE_TRACKER_DATA__))");
  console.log("ürün:", JSON.stringify(data?.product, null, 2));
  console.log("istatistik:", JSON.stringify(data?.stats, null, 2));
  console.log("meta:", JSON.stringify(data?.meta, null, 2));
} else {
  console.log("\nhiçbir world'de veri yok — enjeksiyon gerçekleşmedi");
}

console.log("\nkonsol logları:");
logs.forEach((l) => console.log(`  [ctx ${l.ctx}] ${l.type}: ${l.args}`));
ws.close();
