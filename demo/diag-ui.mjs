// [[UI teşhis — dashboard tam sayfa görüntüsü + taşma/bozukluk denetimi]]
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const EXT_PATH = path.join(os.tmpdir(), "pt-ext");
const ver = await (await fetch("http://127.0.0.1:9222/json/version")).json();
const bws = new WebSocket(ver.webSocketDebuggerUrl);
const bpend = new Map();
let bid = 0;
bws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && bpend.has(m.id)) { bpend.get(m.id)(m); bpend.delete(m.id); }
};
const bsend = (method, params = {}, sessionId) =>
  new Promise((res, ext) => {
    const i = ++bid;
    bpend.set(i, (m) => (m.error ? ext(new Error(m.error.message)) : res(m)));
    bws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
await new Promise((r) => (bws.onopen = r));

const loaded = await bsend("Extensions.loadUnpacked", { path: EXT_PATH });
const extId = loaded.result?.id;
console.log("eklenti:", extId);

async function openTab(url, waitMs = 4500) {
  const t = await bsend("Target.createTarget", { url: "about:blank" });
  const targetId = t.result.targetId;
  const att = await bsend("Target.attachToTarget", { targetId, flatten: true });
  const sessionId = att.result.sessionId;
  const ctxs = [];
  const logs = [];
  const onMsg = (e) => {
    const m = JSON.parse(e.data);
    if (m.sessionId !== sessionId) return;
    if (m.method === "Runtime.executionContextCreated") ctxs.push(m.params.context);
    if (m.method === "Runtime.exceptionThrown") logs.push("EXCEPTION: " + (m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text));
    if (m.method === "Log.entryAdded") logs.push("LOG " + m.params.entry.level + ": " + m.params.entry.text);
  };
  bws.addEventListener("message", onMsg);
  const ssend = (method, params = {}) => bsend(method, params, sessionId);
  await ssend("Runtime.enable");
  await ssend("Page.enable");
  await ssend("Log.enable").catch(() => {});
  ctxs.length = 0;
  await ssend("Page.navigate", { url });
  await new Promise((r) => setTimeout(r, waitMs));
  return { targetId, sessionId, ctxs, logs, ssend, cleanup: () => bws.removeEventListener("message", onMsg) };
}

// demo ürün sekmesi (veri kaynağı) + dashboard
const demoTab = await openTab("http://localhost:8099/");
await new Promise((r) => setTimeout(r, 2500));
const dash = await openTab(`chrome-extension://${extId}/dashboard.html`, 5000);

const auditExpr = `(() => {
  const out = { overflow: [], tall: [], sections: {} };
  document.querySelectorAll("body *").forEach((el) => {
    if (el.scrollWidth > el.clientWidth + 4 && el.clientWidth > 0) {
      const cs = getComputedStyle(el);
      if (cs.overflowX !== "hidden" && cs.overflowX !== "auto" && cs.overflowX !== "scroll") {
        out.overflow.push({ tag: el.tagName.toLowerCase(), cls: (el.getAttribute("class") || "").slice(0, 60), sw: el.scrollWidth, cw: el.clientWidth, text: (el.innerText || "").replace(/\\s+/g, " ").slice(0, 70) });
      }
    }
    if (el.getBoundingClientRect().height > 420 && el.children.length) {
      out.tall.push({ cls: (el.getAttribute("class") || el.id || el.tagName).slice(0, 50), h: Math.round(el.getBoundingClientRect().height) });
    }
  });
  out.overflow = out.overflow.slice(0, 14);
  out.tall = out.tall.slice(0, 10);
  for (const id of ["panel", "chart", "salesChart", "trustSignals", "reviewsList", "similarList", "poolList", "rows"]) {
    const el = document.getElementById(id);
    out.sections[id] = el ? { hidden: el.hidden, children: el.children.length, h: Math.round(el.getBoundingClientRect().height) } : null;
  }
  out.titleText = document.querySelector("h1")?.innerText?.slice(0, 120);
  out.linkText = document.querySelector("#link")?.innerText?.slice(0, 160);
  out.linkH = document.querySelector("#link") ? Math.round(document.querySelector("#link").getBoundingClientRect().height) : null;
  out.h1H = document.querySelector("h1") ? Math.round(document.querySelector("h1").getBoundingClientRect().height) : null;
  return JSON.stringify(out, null, 1);
})()`;
const r = await dash.ssend("Runtime.evaluate", { expression: auditExpr, returnByValue: true });
console.log("\n=== DENETİM ===");
console.log(r.result?.result?.value || r.result?.exceptionDetails?.exception?.description);
console.log("\nkonsol/log hataları:", dash.logs.length ? dash.logs.slice(0, 8) : "yok");

await dash.ssend("Emulation.setDeviceMetricsOverride", { width: 1240, height: 900, deviceScaleFactor: 1, mobile: false });
await new Promise((res) => setTimeout(res, 800));
const shot = await dash.ssend("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
const outPath = path.join(os.tmpdir(), "pt-dash-full.png");
fs.writeFileSync(outPath, Buffer.from(shot.result.data, "base64"));
console.log("tam sayfa görüntüsü:", outPath, fs.statSync(outPath).size, "bayt");
bws.close();
