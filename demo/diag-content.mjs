// [[Teşhis — mevcut demo sekmesinde içerik scripti hatasını yakala]]
const list = await (await fetch("http://127.0.0.1:9222/json/list")).json();
const page = list.find((t) => t.type === "page" && t.url.startsWith("http://localhost:8099"));
if (!page) { console.log("DEMO SEKME YOK"); process.exit(0); }
console.log("hedef:", page.url);

const ws = new WebSocket(page.webSocketDebuggerUrl);
const pending = new Map();
const logs = [];
let id = 0;
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === "Runtime.consoleAPICalled") {
    logs.push(`console.${m.params.type} [ctx ${m.params.executionContextId}]: ` + (m.params.args || []).map((a) => a.value ?? a.description ?? "").join(" "));
  }
  if (m.method === "Runtime.exceptionThrown") {
    const d = m.params.exceptionDetails;
    logs.push(`EXCEPTION [ctx ${d.executionContextId}]: ` + (d.exception?.description || d.text || "").split("\n").slice(0, 4).join(" | "));
  }
  if (m.method === "Log.entryAdded") {
    logs.push(`LOG ${m.params.entry.level}: ${m.params.entry.text}`.slice(0, 300));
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
await send("Log.enable").catch(() => {});

console.log("yeniden yukleniyor, 6 sn bekleniyor…");
await send("Page.reload", { ignoreCache: true });
await new Promise((r) => setTimeout(r, 6000));

const r = await send("Runtime.evaluate", {
  expression: `JSON.stringify({
    href: location.href,
    ready: document.readyState,
    hasData: typeof window.__PRICE_TRACKER_DATA__,
    hasApi: typeof window.__PRICE_TRACKER__,
    dataPrice: window.__PRICE_TRACKER_DATA__?.product?.price ?? null
  })`,
  returnByValue: true,
});
console.log("main world:", r.result?.result?.value);

console.log("\n--- loglar (son 25) ---");
logs.slice(-25).forEach((l) => console.log(l.slice(0, 320)));
ws.close();
