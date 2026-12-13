// [[CDP — havuzdaki yinelenen kayıtları tam URL ile göster]]
const list = await (await fetch("http://127.0.0.1:9222/json/list")).json();
const page = list.find((t) => t.type === "page" && t.url.includes("dashboard.html"));
if (!page) { console.log("PANEL YOK"); process.exit(0); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
const pending = new Map(); let id = 0;
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((res, ext) => { const i = ++id; pending.set(i, (m) => (m.error ? ext(new Error(m.error.message)) : res(m))); ws.send(JSON.stringify({ id: i, method, params })); });
await new Promise((r) => (ws.onopen = r));
await send("Runtime.enable");
const r = await send("Runtime.evaluate", { expression: `(async () => { const pool = await chrome.runtime.sendMessage({ type: "PRICE_TRACKER_POOL" }).catch((e) => ({ error: String(e) })); const items = pool?.items || []; return JSON.stringify(items.map((i) => ({ site: i.site, url: i.url, cleanUrl: i.cleanUrl || null, lastPrice: i.lastPrice })), null, 1); })()`, returnByValue: true, awaitPromise: true });
console.log(r.result?.result?.value || r.result?.exceptionDetails?.exception?.description || "YOK");
ws.close();
