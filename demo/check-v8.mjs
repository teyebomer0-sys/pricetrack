// [[CDP — v8: ürün adı grafikte, katlanır bölümler, büyüt düğmeleri, satış renkleri]]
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
console.log("ürün adı:", await ev(`document.querySelector("#chartTitle")?.textContent`));
console.log("fold varsayılan gizli:", await ev(`[...document.querySelectorAll("section.fold .fold-body")].map(b => b.hidden).join(",")`));
await ev(`document.querySelector("#sec-kayit .chart-hd")?.click(); "tık"`);
await new Promise((r) => setTimeout(r, 300));
console.log("kayıt tık sonrası:", await ev(`JSON.stringify({ hidden: document.querySelector("#sec-kayit .fold-body")?.hidden, acik: document.querySelector("#sec-kayit")?.classList.contains("open"), satir: document.querySelectorAll("#rows tr").length })`));
console.log("grafik viewBox önce:", await ev(`document.querySelector("#chart")?.getAttribute("viewBox")`));
await ev(`document.querySelector("#chartBigBtn")?.click(); "tık"`);
await new Promise((r) => setTimeout(r, 400));
console.log("büyüt sonrası:", await ev(`JSON.stringify({ vb: document.querySelector("#chart")?.getAttribute("viewBox"), btn: document.querySelector("#chartBigBtn")?.textContent })`));
await ev(`document.querySelector("#chartBigBtn")?.click(); "tık"`);
await new Promise((r) => setTimeout(r, 300));
console.log("küçült sonrası:", await ev(`document.querySelector("#chart")?.getAttribute("viewBox")`));
console.log("satış çubuk renkleri:", await ev(`(()=>{ const rs=[...document.querySelectorAll("#salesChart rect")]; const fills=[...new Set(rs.map(x=>x.getAttribute("fill")))]; return JSON.stringify({ adet: rs.length, fills }); })()`));
console.log("rakam flaşı:", await ev(`document.querySelector("#price")?.className`));
ws.close();
