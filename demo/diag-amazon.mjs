// [[Teşhis — Amazon fixture sekmesinde ne oluyor]]
import http from "node:http";

const PORT = 18100;
const html = `<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8"><title>Amazon Fixture</title></head><body>
<h1>Amazon Kulaklık X</h1>
<div id="corePrice_feature_div"><span class="a-offscreen">1.199,90 ₺</span></div>
<span class="a-price-whole">1.199</span>
</body></html>`;
const server = http.createServer((req, res) => {
  console.log("SUNUCU İSTEĞİ:", req.url);
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(html);
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));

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

const t = await bsend("Target.createTarget", { url: "about:blank" });
const targetId = t.result.targetId;
const att = await bsend("Target.attachToTarget", { targetId, flatten: true });
const sessionId = att.result.sessionId;
const ctxs = [];
const logs = [];
bws.addEventListener("message", (e) => {
  const m = JSON.parse(e.data);
  if (m.sessionId !== sessionId) return;
  if (m.method === "Runtime.executionContextCreated") ctxs.push(m.params.context);
  if (m.method === "Runtime.consoleAPICalled") logs.push(`console.${m.params.type}: ` + (m.params.args || []).map((a) => a.value ?? a.description ?? "").join(" "));
  if (m.method === "Runtime.exceptionThrown") logs.push("EXCEPTION: " + (m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text));
  if (m.method === "Page.frameNavigated") logs.push("NAV: " + m.params.frame.url);
});
const ssend = (method, params = {}) => bsend(method, params, sessionId);
await ssend("Runtime.enable");
await ssend("Page.enable");
ctxs.length = 0;
const nav = await ssend("Page.navigate", { url: `http://www.amazon.com.tr:${PORT}/dp/B08N5WRWNW?ref=sr_1_1` });
console.log("navigate sonucu:", JSON.stringify(nav.result));
await new Promise((r) => setTimeout(r, 6000));

console.log("\ncontext sayısı:", ctxs.length);
for (const c of ctxs) {
  const x = await ssend("Runtime.evaluate", {
    expression: `JSON.stringify({href: location.href, ready: document.readyState, title: document.title, body: document.body ? document.body.innerText.slice(0,120) : null, hasData: typeof window.__PRICE_TRACKER_DATA__, hasApi: typeof window.__PRICE_TRACKER__})`,
    contextId: c.id, returnByValue: true,
  }).catch((e) => ({ error: e.message }));
  console.log(`ctx ${c.id} default=${c.auxData?.isDefault} type=${c.auxData?.type} →`, x.result?.result?.value || x.error || JSON.stringify(x.result?.exceptionDetails || {}));
}
console.log("\nloglar:");
logs.forEach((l) => console.log(" ", l.slice(0, 300)));
server.close();
bws.close();
