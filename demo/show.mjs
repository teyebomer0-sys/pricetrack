// [[CDP — Extensions.loadUnpacked + demo sayfa + dashboard sekmesi aç + isolated world doğrulama]]
import os from "node:os";
import path from "node:path";
const EXT_PATH = path.join(os.tmpdir(), "pt-ext");
const DEMO_URL = "http://localhost:8099/";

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
    bpend.set(i, (m) => (m.error ? ext(new Error(method + " → " + m.error.message)) : res(m)));
    bws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
await new Promise((r) => (bws.onopen = r));

// --- 1) eklentiyi yükle ---
const loaded = await bsend("Extensions.loadUnpacked", { path: EXT_PATH });
const extId = loaded.result?.id;
const manifestErrors = loaded.result?.manifestErrors || [];
console.log("EKLENTİ YÜKLENDİ → id:", extId);
console.log("manifest hataları:", manifestErrors.length ? JSON.stringify(manifestErrors) : "yok");

// --- 2) hedef sekme yarat + bağlan + gözle ---
async function openTab(url, waitMs = 4500) {
  const t = await bsend("Target.createTarget", { url: "about:blank" });
  const targetId = t.result.targetId;
  const att = await bsend("Target.attachToTarget", { targetId, flatten: true });
  const sessionId = att.result.sessionId;
  const ctxs = [];
  const logs = [];
  // session mesajlarını yakala: mesajlar aynı ws'ten sessionId ile gelir
  const onMsg = (e) => {
    const m = JSON.parse(e.data);
    if (m.sessionId !== sessionId) return;
    if (m.method === "Runtime.executionContextCreated") ctxs.push(m.params.context);
    if (m.method === "Runtime.consoleAPICalled") {
      logs.push((m.params.args || []).map((a) => a.value ?? a.description ?? "").join(" "));
    }
    if (m.method === "Runtime.exceptionThrown") {
      logs.push("EXCEPTION: " + (m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text));
    }
  };
  bws.addEventListener("message", onMsg);

  const ssend = (method, params = {}) => bsend(method, params, sessionId);
  await ssend("Runtime.enable");
  await ssend("Page.enable");
  ctxs.length = 0;
  await ssend("Page.navigate", { url });
  await new Promise((r) => setTimeout(r, waitMs));
  bws.removeEventListener("message", onMsg);
  return { targetId, sessionId, ctxs, logs, ssend };
}

// --- 3) demo ürün sayfası ---
console.log("\ndemo sayfa açılıyor…");
const demo = await openTab(DEMO_URL);
console.log("context'ler:", demo.ctxs.length);
let data = null;
for (const c of demo.ctxs) {
  const x = await demo.ssend("Runtime.evaluate", {
    expression: `window.__PRICE_TRACKER_DATA__ ? JSON.parse(JSON.stringify(window.__PRICE_TRACKER_DATA__)) : null`,
    contextId: c.id, returnByValue: true, awaitPromise: true,
  });
  const v = x.result?.result?.value;
  console.log(` ctx ${c.id} default=${c.auxData?.isDefault} type=${c.auxData?.type} → ${v ? "VERİ VAR" : "boş"}`);
  if (v) data = v;
}
if (data) {
  console.log("\n=== window.__PRICE_TRACKER_DATA__ ===");
  console.log("ürün:", JSON.stringify(data.product, null, 2));
  console.log("istatistik:", JSON.stringify(data.stats, null, 2));
  console.log("meta:", JSON.stringify(data.meta, null, 2));
} else {
  console.log("\nVERİ YOK — konsol logları:");
  demo.logs.forEach((l) => console.log(" ", l.slice(0, 300)));
}

// --- 4) dashboard sekmesi ---
const dashUrl = `chrome-extension://${extId}/dashboard.html`;
console.log("\npanel açılıyor:", dashUrl);
const dash = await openTab(dashUrl, 4000);
// panelin DOM'unda fiyat basılmış mı doğrula (default context)
const dv = await dash.ssend("Runtime.evaluate", {
  expression: `JSON.stringify({
    title: document.querySelector("#title")?.textContent,
    price: document.querySelector("#price")?.textContent,
    low: document.querySelector("#low")?.textContent,
    panelHidden: document.querySelector("#panel")?.hidden,
    emptyHidden: document.querySelector("#empty")?.hidden,
    collector: document.querySelector("#collector")?.textContent
  })`,
  returnByValue: true,
});
console.log("panel DOM:", dv.result?.result?.value);
// paneli öne al — kullanıcı ilk olarak arayüzü görsün
await dash.ssend("Page.bringToFront").catch(() => {});
await bsend("Target.activateTarget", { targetId: dash.targetId });
console.log("\n✅ PANEL ÖNDE AÇIK (demo ürün sekmesi de açık — sekmelerden geçiş yapabilirsin)");
bws.close();
