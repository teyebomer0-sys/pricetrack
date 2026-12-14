// [[Saatlik ölçüm — collectorStatus + havuz + örnek geçmişler (dashboard sayfasından)]]
const list = await (await fetch("http://127.0.0.1:9222/json/list")).json().catch(() => null);
if (!list) { console.log("CDP YOK (test Chrome kapalı)"); process.exit(0); }
const page = list.find((t) => t.type === "page" && t.url.includes("dashboard.html"));
if (!page) { console.log("DASHBOARD SEKME YOK — hedefler:", list.filter(t=>t.type==="page").map(t=>t.url.slice(0,60)).join(" | ")); process.exit(0); }

const ws = new WebSocket(page.webSocketDebuggerUrl);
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

const expr = `(async () => {
  const out = {};
  const sm = (type, extra = {}) => chrome.runtime.sendMessage({ type, ...extra }).catch((e) => ({ error: String(e) }));
  out.status = await sm("PRICE_TRACKER_STATUS");
  const pool = await sm("PRICE_TRACKER_POOL");
  out.poolCount = pool?.items?.length ?? null;
  out.poolSample = (pool?.items || []).slice(0, 5).map((i) => ({ title: (i.title || "").slice(0, 40), site: i.site, lastPrice: i.lastPrice, cleanUrl: (i.url || "").slice(0, 60) }));
  for (const u of ["http://localhost:8099/", "http://localhost:8099/changing"]) {
    const h = await sm("PRICE_TRACKER_HISTORY", { cleanUrl: u, limit: 365 });
    out["hist:" + u] = (h?.history || []).map((x) => x.price);
  }
  const sim = await sm("PRICE_TRACKER_SIMILAR", { title: "Kablosuz Kulaklık Pro — SesLab", excludeUrl: "http://localhost:8099/" });
  out.similarForDemo = (sim?.items || []).map((i) => ({ title: (i.title || "").slice(0, 40), site: i.site, lastPrice: i.lastPrice, hist: (i.history || []).map((h) => h.price) }));
  return JSON.stringify(out, null, 1);
})()`;
const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
console.log(r.result?.result?.value || r.result?.exceptionDetails?.exception?.description || "YOK");
ws.close();
