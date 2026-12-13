// [[CDP — sekme tıklama tanılama: tıklanan öğe + tüm aktif sınıflar]]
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
for (const tab of ["sec-guven", "sec-yorumlar"]) {
  const clicked = await ev(`(() => { const el = document.querySelector('.secnav a[data-target="${tab}"]'); if (!el) return "YOK"; const before = el.dataset.target; el.click(); return "tıklandı:" + before + " | nav-sırası:" + [...document.querySelectorAll(".secnav a")].map(a => a.dataset.target).join(","); })()`);
  console.log(tab, "önce:", clicked);
  await new Promise((r) => setTimeout(r, 700));
  console.log("  sonra aktifler:", await ev(`[...document.querySelectorAll(".secnav a.active")].map(a => a.dataset.target).join("+") + " | görünür:" + ["#sec-fiyat","#salesPanel","#sec-benzer","#sec-guven","#sec-yorumlar","#sec-havuz","#sec-kayit"].filter(s => { const el = document.querySelector(s); return el && !el.classList.contains("tab-off"); }).join(",")`));
}
ws.close();
