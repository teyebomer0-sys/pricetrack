// [[CDP — tema döngüsü: --chart-bg ve grafik alanı rengi]]
const list = await (await fetch("http://127.0.0.1:9222/json/list")).json();
const page = list.find((t) => t.type === "page" && t.url.includes("dashboard.html"));
if (!page) { console.log("PANEL YOK"); process.exit(0); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
const pending = new Map(); let id = 0;
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((res, ext) => { const i = ++id; pending.set(i, (m) => (m.error ? ext(new Error(m.error.message)) : res(m))); ws.send(JSON.stringify({ id: i, method, params })); });
await new Promise((r) => (ws.onopen = r));
await send("Runtime.enable");
const probe = async (label) => {
  const r = await send("Runtime.evaluate", { expression: `(() => { const cs = getComputedStyle(document.documentElement); const svg = document.querySelector("#chart"); const bg = svg ? [...svg.querySelectorAll("rect")].map(x=>x.getAttribute("fill")).find(f=>f && f.startsWith("#")) : null; return JSON.stringify({ theme: document.documentElement.dataset.theme || "(varsayılan)", chartBgVar: cs.getPropertyValue("--chart-bg").trim(), bodyBg: getComputedStyle(document.body).backgroundColor, panelBg: document.querySelector(".card") ? getComputedStyle(document.querySelector(".card")).backgroundColor : null, svgFirstFill: bg }); })()`, returnByValue: true });
  console.log(label, r.result?.result?.value || "YOK");
};
await probe("ilk:  ");
await send("Runtime.evaluate", { expression: `document.querySelector("#themeBtn")?.click(); "ok"` });
await new Promise((r) => setTimeout(r, 600));
await probe("1.tık:");
await send("Runtime.evaluate", { expression: `document.querySelector("#themeBtn")?.click(); "ok"` });
await new Promise((r) => setTimeout(r, 600));
await probe("2.tık:");
ws.close();
