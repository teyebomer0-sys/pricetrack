// [[CDP — önce mum modunu seç, sonra sentetik seriyi bas; tema döngüsünü deterministik doğrula]]
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const list = await (await fetch("http://127.0.0.1:9222/json/list")).json();
const page = list.find((t) => t.type === "page" && t.url.includes("dashboard.html"));
if (!page) { console.log("PANEL YOK"); process.exit(1); }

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
await send("Page.enable");

const evalJs = async (expr) => {
  const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) return "ERR " + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
  return r.result?.result?.value;
};

// 1) mum moduna geç (paint gerçek veriyi çizer), 2) sentetik seriyi mum modunda bas
console.log("mum modu sentetik:", await evalJs(`(() => {
  document.querySelector('[data-ct="candle"]').click();
  const pts = [];
  let p = 1000;
  for (let i = 0; i < 30; i++) {
    p = Math.round((p + (i % 7) * 9 - 18) * 100) / 100;
    pts.push({
      date: new Date(Date.now() - (29 - i) * 864e5).toISOString().slice(0, 10),
      price: p,
      sales: 1000 + i * 37 + (i >= 21 ? 750 : 0),
    });
  }
  drawChart(pts, "TRY");
  const svg = document.querySelector("#chart");
  return JSON.stringify({
    rects: svg.querySelectorAll("rect").length,
    paths: svg.querySelectorAll("path").length,
    activeCt: document.querySelector(".ct.active")?.dataset.ct,
    maLegend: [...svg.querySelectorAll("text")].some((t) => t.textContent === "MA25"),
  });
})()`));

// 3) temalar deterministik: light (görüntü) → pitch → dark geri
const setTheme = (t) => evalJs(`(() => {
  applyTheme("${t}");
  localStorage.setItem("ft-theme", "${t}");
  paint();
  return JSON.stringify({
    theme: document.documentElement.dataset.theme || "dark",
    bg: getComputedStyle(document.documentElement).getPropertyValue("--bg").trim(),
    chartBg: getComputedStyle(document.documentElement).getPropertyValue("--chart-bg").trim(),
    grid: getComputedStyle(document.documentElement).getPropertyValue("--chart-grid").trim(),
  });
})()`);
console.log("tema light:", await setTheme("light"));
const shot = await send("Page.captureScreenshot", { format: "png" });
const out = path.join(os.tmpdir(), "pt-theme-light.png");
fs.writeFileSync(out, Buffer.from(shot.result.data, "base64"));
console.log("beyaz tema görüntüsü:", out, fs.statSync(out).size, "bayt");
console.log("tema pitch:", await setTheme("pitch"));
console.log("tema dark (geri):", await setTheme("dark"));
ws.close();
