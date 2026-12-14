// [[CDP — yorumlar sekmesi aralıklı kayma tanılama: anlık + gecikmeli okuma]]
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
for (let i = 1; i <= 4; i++) {
  const res = await ev(`(() => { document.querySelector('.secnav a[data-target="sec-fiyat"]')?.click(); const el = document.querySelector('.secnav a[data-target="sec-yorumlar"]'); el?.click(); return document.querySelector(".secnav a.active")?.dataset.target + " | ft-tab=" + localStorage.getItem("ft-tab"); })()`);
  console.log(`deneme ${i} anlık:`, res);
  await new Promise((r) => setTimeout(r, 700));
  console.log(`deneme ${i} 700ms sonra:`, await ev(`document.querySelector(".secnav a.active")?.dataset.target + " | ft-tab=" + localStorage.getItem("ft-tab")`));
}
ws.close();
