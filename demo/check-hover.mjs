// [[CDP — crosshair eksen etiketlerini hover ile doğrula]]
const list = await (await fetch("http://127.0.0.1:9222/json/list")).json();
const page = list.find((t) => t.type === "page" && t.url.includes("dashboard.html"));
if (!page) { console.log("PANEL YOK"); process.exit(0); }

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

const expr = `(() => {
  const svg = document.querySelector("#chart");
  if (!svg) return "chart yok";
  const r = svg.getBoundingClientRect();
  const ev = new MouseEvent("mousemove", { bubbles: true, clientX: r.left + r.width * 0.62, clientY: r.top + r.height * 0.42 });
  svg.dispatchEvent(ev);
  const vis = (el) => el && el.getAttribute("visibility");
  const rects = [...svg.querySelectorAll("rect")];
  const priceTag = rects.find((x) => x.getAttribute("width") === "60");
  const texts = [...svg.querySelectorAll("text")].map((t) => t.textContent);
  return JSON.stringify({
    crosshairTags: rects.filter((x) => x.getAttribute("visibility") === "visible").length,
    textsSample: texts.slice(0, 8),
    tipVisible: !document.querySelector("#tip")?.hidden,
    tipText: document.querySelector("#tip")?.innerText?.slice(0, 80),
  });
})()`;
const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
console.log(r.result?.result?.value || r.result?.exceptionDetails?.exception?.description || "YOK");
ws.close();
