// [[CDP — geçmiş denetimi: havuzdaki her ürünün hist bütünlüğü + yinelenen anahtarlar]]
const list = await (await fetch("http://127.0.0.1:9222/json/list")).json();
const page = list.find((t) => t.type === "page" && t.url.includes("dashboard.html"));
if (!page) { console.log("PANEL YOK"); process.exit(0); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
const pending = new Map(); let id = 0;
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((res, ext) => { const i = ++id; pending.set(i, (m) => (m.error ? ext(new Error(m.error.message)) : res(m))); ws.send(JSON.stringify({ id: i, method, params })); });
await new Promise((r) => (ws.onopen = r));
await send("Runtime.enable");
const expr = `(async () => {
  const sm = (type, extra = {}) => chrome.runtime.sendMessage({ type, ...extra }).catch((e) => ({ error: String(e) }));
  const pool = await sm("PRICE_TRACKER_POOL");
  const items = pool?.items || [];
  const all = await chrome.storage.local.get(null);
  const histKeys = Object.keys(all).filter((k) => k.startsWith("hist:"));
  const out = { havuz: items.length, histAnahtar: histKeys.length, urunler: [], supheliAnahtar: histKeys.filter((k) => /dib|qid/.test(k)) };
  for (const it of items) {
    const h = await sm("PRICE_TRACKER_HISTORY", { cleanUrl: it.url, limit: 365 });
    const rows = h?.history || [];
    let maxGap = 0;
    for (let i = 1; i < rows.length; i++) {
      const d = (new Date(rows[i].date + "T00:00:00") - new Date(rows[i - 1].date + "T00:00:00")) / 86400000;
      if (d > maxGap) maxGap = Math.round(d);
    }
    out.urunler.push({
      site: it.site, nokta: rows.length,
      ilk: rows[0]?.date || null, son: rows[rows.length - 1]?.date || null,
      maxBoslukGun: maxGap,
      tsYok: rows.filter((x) => x.ts == null).length,
      salesVar: rows.filter((x) => x.sales != null).length,
    });
  }
  return JSON.stringify(out, null, 1);
})()`;
const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
console.log(r.result?.result?.value || r.result?.exceptionDetails?.exception?.description || "YOK");
ws.close();
