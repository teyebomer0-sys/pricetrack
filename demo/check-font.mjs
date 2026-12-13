// [[CDP — Inter fontu yüklü mü + gövde font ailesi]]
const list = await (await fetch("http://127.0.0.1:9222/json/list")).json();
const page = list.find((t) => t.type === "page" && t.url.includes("dashboard.html"));
if (!page) { console.log("PANEL YOK"); process.exit(0); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
const pending = new Map(); let id = 0;
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((res, ext) => { const i = ++id; pending.set(i, (m) => (m.error ? ext(new Error(m.error.message)) : res(m))); ws.send(JSON.stringify({ id: i, method, params })); });
await new Promise((r) => (ws.onopen = r));
await send("Runtime.enable");
await new Promise((r) => setTimeout(r, 800));
const r = await send("Runtime.evaluate", { expression: `JSON.stringify({ inter: document.fonts.check('16px Inter'), aile: getComputedStyle(document.body).fontFamily.slice(0, 60) })`, returnByValue: true });
console.log(r.result?.result?.value || "YOK");
ws.close();
