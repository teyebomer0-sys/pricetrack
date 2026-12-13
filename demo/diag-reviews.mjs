// [[Teşhis — gerçek ürün sayfalarında yorum DOM desenlerini dök]]
const TARGETS = [
  { site: "trendyol", url: "https://www.trendyol.com/havit/h668bt-anc-bluetooth-kulakustu-kulaklik-80-saat-anc-cift-cihaz-destegi-hi-res-audio-p-898881697" },
  { site: "hepsiburada", url: "https://www.hepsiburada.com/anker-soundcore-liberty-4-pro-kulak-ici-bluetooth-kulaklik-aktif-gurultu-engelleme-mat-siyah-a3954-p-HBCV000078VKNR" },
];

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

async function probe(target) {
  const t = await bsend("Target.createTarget", { url: "about:blank" });
  const targetId = t.result.targetId;
  const att = await bsend("Target.attachToTarget", { targetId, flatten: true });
  const sessionId = att.result.sessionId;
  const ctxs = [];
  bws.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.sessionId !== sessionId) return;
    if (m.method === "Runtime.executionContextCreated") ctxs.push(m.params.context);
  });
  const ssend = (method, params = {}) => bsend(method, params, sessionId);
  await ssend("Runtime.enable").catch(() => {});
  await ssend("Page.enable").catch(() => {});
  ctxs.length = 0;
  await ssend("Page.navigate", { url: target.url }).catch(() => {});
  await new Promise((r) => setTimeout(r, 6000));
  // lazy-load tetikle: sayfayı adım adım kaydır
  const dctx = ctxs.find((c) => c.auxData?.isDefault);
  if (dctx) {
    for (const y of [600, 1400, 2400, 3600, 5200, 99999]) {
      await ssend("Runtime.evaluate", { expression: `window.scrollTo(0, ${y})`, contextId: dctx.id, returnByValue: true }).catch(() => {});
      await new Promise((r) => setTimeout(r, 1200));
    }
  }
  await new Promise((r) => setTimeout(r, 2500));

  const dumpExpr = `(() => {
    const out = { title: document.title, href: location.href, jsonld: [], candidates: [] };
    document.querySelectorAll('script[type="application/ld+json"]').forEach(s => {
      try {
        const str = s.textContent;
        out.jsonld.push({
          hasAggregate: str.includes('aggregateRating'),
          hasReviewArray: /"review"\\s*:/.test(str),
          snippet: str.slice(0, 300).replace(/\\s+/g, " ")
        });
      } catch {}
    });
    const seen = new Set();
    document.querySelectorAll('*').forEach(el => {
      const cls = el.getAttribute('class') || '';
      const tid = el.getAttribute('data-testid') || '';
      const id = el.id || '';
      const hay = cls + ' ' + tid + ' ' + id;
      if (!/review|yorum|rvw|comment/i.test(hay)) return;
      const key = (el.tagName + '|' + cls + '|' + tid).slice(0, 110);
      if (seen.has(key)) return;
      seen.add(key);
      out.candidates.push({
        tag: el.tagName.toLowerCase(),
        cls: cls.slice(0, 110),
        testid: tid,
        id: id.slice(0, 40),
        text: (el.innerText || '').replace(/\\s+/g, ' ').slice(0, 150)
      });
    });
    out.candidates = out.candidates.slice(0, 45);
    return JSON.stringify(out, null, 1);
  })()`;
  const x = await ssend("Runtime.evaluate", { expression: dumpExpr, contextId: dctx?.id, returnByValue: true }).catch(() => null);
  console.log(`\n===== ${target.site} =====`);
  console.log(x?.result?.result?.value || "DUMP YOK");
  await bsend("Target.closeTarget", { targetId }).catch(() => {});
}

for (const t of TARGETS) await probe(t);
bws.close();
