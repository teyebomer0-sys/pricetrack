// [[CDP — background.js SW kim + sayfada content script verisi var mı]]
const list = await (await fetch("http://127.0.0.1:9222/json/list")).json();
const sw = list.find((t) => t.type === "service_worker" && t.url.includes("background.js"));
if (!sw) { console.log("SW YOK"); process.exit(1); }

const ws = new WebSocket(sw.webSocketDebuggerUrl);
const pending = new Map();
let id = 0;
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
};
const send = (method, params = {}) =>
  new Promise((res, ext) => {
    const i = ++id;
    pending.set(i, (m) => (m.error ? ext(new Error(m.error.message)) : res(m)));
    ws.send(JSON.stringify({ id: i, method, params }));
  });
await new Promise((r) => (ws.onopen = r));
await send("Runtime.enable");

const r = await send("Runtime.evaluate", {
  expression: `JSON.stringify({
    extUrl: chrome.runtime.getURL(""),
    extId: chrome.runtime.id,
    hasAlarms: !!chrome.alarms,
    supabaseConfigured: typeof SUPABASE_URL !== "undefined" ? !SUPABASE_URL.includes("YOUR-PROJECT-REF") : "const yok (module)"
  })`,
  returnByValue: true,
});
console.log("SW:", r.result?.result?.value || JSON.stringify(r.result?.exceptionDetails || {}));
ws.close();

// --- şimdi sayfayı yenileyip content script dünyasını oku ---
const page = list.find((t) => t.type === "page" && t.url.includes("localhost:8099"));
const pws = new WebSocket(page.webSocketDebuggerUrl);
const ppend = new Map();
let pid = 0;
pws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && ppend.has(m.id)) { ppend.get(m.id)(m); ppend.delete(m.id); }
};
const psend = (method, params = {}) =>
  new Promise((res, ext) => {
    const i = ++pid;
    ppend.set(i, (m) => (m.error ? ext(new Error(m.error.message)) : res(m)));
    pws.send(JSON.stringify({ id: i, method, params }));
  });
await new Promise((r) => (pws.onopen = r));
await psend("Runtime.enable");
await psend("Page.enable");

const evalIn = async (ctxId, expr) => {
  const x = await psend("Runtime.evaluate", { expression: expr, contextId: ctxId, returnByValue: true, awaitPromise: true });
  if (x.result?.exceptionDetails) return "ERR " + (x.result.exceptionDetails.exception?.description || x.result.exceptionDetails.text);
  return x.result?.result?.value;
};

await psend("Page.reload", { ignoreCache: true });
await new Promise((r) => setTimeout(r, 5000));

// executionContextCreated topla
const ctxs = [];
const origOn = pws.onmessage;
pws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && ppend.has(m.id)) { ppend.get(m.id)(m); ppend.delete(m.id); }
  if (m.method === "Runtime.executionContextCreated") ctxs.push(m.params.context);
};
await new Promise((r) => setTimeout(r, 1500));

console.log("\ncontext'ler:");
for (const c of ctxs) {
  const v = await evalIn(c.id, `window.__PRICE_TRACKER_DATA__ ? "HAS_DATA" : (window.__PRICE_TRACKER__ ? "HAS_API" : "EMPTY")`);
  console.log(` ctx ${c.id} default=${c.auxData?.isDefault} → ${v}`);
  if (v === "HAS_DATA") {
    const d = await evalIn(c.id, "JSON.parse(JSON.stringify(window.__PRICE_TRACKER_DATA__))");
    console.log("\n=== window.__PRICE_TRACKER_DATA__ ===");
    console.log("ürün:", JSON.stringify(d.product, null, 2));
    console.log("istatistik:", JSON.stringify(d.stats, null, 2));
    console.log("meta:", JSON.stringify(d.meta, null, 2));
  }
}
pws.close();
