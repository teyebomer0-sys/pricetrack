// [[Geçmiş kanıtı — değişen fiyat sayfasını izle, noktaların biriktiğini göster]]
const URL_CHANGING = "http://localhost:8099/changing";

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
// Eklenti show.mjs ile zaten yüklü olmalı; burada loadUnpacked YAPMA (dashboard sekmesini düşürür)

const t = await bsend("Target.createTarget", { url: "about:blank" });
const att = await bsend("Target.attachToTarget", { targetId: t.result.targetId, flatten: true });
const sessionId = att.result.sessionId;
const ctxs = [];
bws.addEventListener("message", (e) => {
  const m = JSON.parse(e.data);
  if (m.sessionId !== sessionId) return;
  if (m.method === "Runtime.executionContextCreated") ctxs.push(m.params.context);
  if (m.method === "Runtime.executionContextDestroyed") {
    const i = ctxs.findIndex((c) => c.id === m.params.executionContextId);
    if (i > -1) ctxs.splice(i, 1);
  }
});
const ssend = (method, params = {}) => bsend(method, params, sessionId);
await ssend("Runtime.enable");
await ssend("Page.enable");
ctxs.length = 0;
await ssend("Page.navigate", { url: URL_CHANGING });

async function readData() {
  for (const c of ctxs) {
    try {
      const x = await ssend("Runtime.evaluate", {
        expression: "window.__PRICE_TRACKER_DATA__ ? JSON.parse(JSON.stringify(window.__PRICE_TRACKER_DATA__)) : null",
        contextId: c.id, returnByValue: true, awaitPromise: true,
      });
      const v = x.result?.result?.value;
      if (v && v.product) return v;
    } catch {}
  }
  return null;
}

console.log("değişen fiyat izleniyor (12 sn adım, ~85 sn)…");
let lastSig = "";
for (let i = 0; i < 17; i++) {
  await new Promise((r) => setTimeout(r, 5000));
  const d = await readData();
  if (!d) { console.log(`  [${i}] veri yok`); continue; }
  const sig = `${d.product.price}|${d.stats?.history?.length}`;
  if (sig !== lastSig) {
    lastSig = sig;
    console.log(`  [${i}] fiyat=${d.product.price} geçmiş=${(d.stats?.history || []).map((h) => h.price).join(" → ")} (kayıt=${d.stats?.sampleCount})`);
  }
}
console.log("SEKME AÇIK BIRAKILDI (panelden benzer/geçmiş bölümünde görünür)");
bws.close();
