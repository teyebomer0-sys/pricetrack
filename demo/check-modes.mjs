// [[CDP — Alan/Çizgi/Mum modları: her modda SVG eleman sayımı]]
const list = await (await fetch("http://127.0.0.1:9222/json/list")).json();
const page = list.find((t) => t.type === "page" && t.url.includes("dashboard.html"));
if (!page) { console.log("PANEL YOK"); process.exit(0); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
const pending = new Map(); let id = 0;
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((res, ext) => { const i = ++id; pending.set(i, (m) => (m.error ? ext(new Error(m.error.message)) : res(m))); ws.send(JSON.stringify({ id: i, method, params })); });
await new Promise((r) => (ws.onopen = r));
await send("Runtime.enable");
async function probe(mode) {
  await send("Runtime.evaluate", { expression: `document.querySelector('.ct[data-ct="${mode}"]')?.click(); "clicked"` });
  await new Promise((r) => setTimeout(r, 500));
  const r = await send("Runtime.evaluate", { expression: `(() => { const svg = document.querySelector("#chart"); if (!svg) return "chart yok"; const rects = [...svg.querySelectorAll("rect")]; const paths = [...svg.querySelectorAll("path")]; return JSON.stringify({ aktif: document.querySelector(".ct.active")?.dataset.ct, rectToplam: rects.length, alanPath: paths.some(p => (p.getAttribute("fill")||"").includes("areaG")), pathSayi: paths.length, paths: paths.map(p => (p.getAttribute("fill")||"none") + "/" + (p.getAttribute("stroke")||"-")).join(" | ").slice(0,200) }); })()`, returnByValue: true });
  console.log(mode, "=>", r.result?.result?.value || "YOK");
}
for (const m of ["area", "line", "candle", "area"]) await probe(m);
ws.close();
