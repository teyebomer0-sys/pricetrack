// [[CDP — v12 UI: son ölçüm, rozetler, klavye kısayolu]]
const list = await (await fetch("http://127.0.0.1:9222/json/list")).json();
const page = list.find((t) => t.type === "page" && t.url.includes("dashboard.html"));
if (!page) { console.log("PANEL YOK"); process.exit(0); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
const pending = new Map(); let id = 0;
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((res, ext) => { const i = ++id; pending.set(i, (m) => (m.error ? ext(new Error(m.error.message)) : res(m))); ws.send(JSON.stringify({ id: i, method, params })); });
await new Promise((r) => (ws.onopen = r));
await send("Runtime.enable");
const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true }); return r.result?.result?.value; };
console.log("son ölçüm:", await ev(`document.querySelector("#updatedAt")?.textContent`));
console.log("rozetler:", await ev(`JSON.stringify({ havuz: document.querySelector("#poolBadge")?.textContent, kayit: document.querySelector("#kayitBadge")?.textContent })`));
console.log("tuş 3:", await ev(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "3", bubbles: true })); document.querySelector(".secnav a.active")?.dataset.target`));
await new Promise((r) => setTimeout(r, 300));
console.log("tuş 1:", await ev(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true })); document.querySelector(".secnav a.active")?.dataset.target`));
ws.close();
