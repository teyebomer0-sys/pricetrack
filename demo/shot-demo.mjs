// [[CDP — demo ürün sekmesinin ekran görüntüsü]]
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const list = await (await fetch("http://127.0.0.1:9222/json/list")).json();
const page = list.find((t) => t.type === "page" && t.url.includes("localhost:8099"));
if (!page) { console.log("DEMO SEKMESİ YOK"); process.exit(1); }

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
await send("Page.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1240, height: 900, deviceScaleFactor: 1, mobile: false });
await new Promise((r) => setTimeout(r, 1000));
const shot = await send("Page.captureScreenshot", { format: "png" });
const out = path.join(os.tmpdir(), "pt-demo-v2.png");
fs.writeFileSync(out, Buffer.from(shot.result.data, "base64"));
console.log("demo ekran görüntüsü:", out, fs.statSync(out).size, "bayt");
ws.close();
