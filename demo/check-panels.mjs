// [[CDP — dashboard'da yorumlar + benzer ürünler + güven + çapraz geçmiş DOM kontrolü]]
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
await send("Page.reload", { ignoreCache: true });
await new Promise((r) => setTimeout(r, 4500)); // loadSimilar async bitsin

const r = await send("Runtime.evaluate", {
  expression: `JSON.stringify({
    trustScore: document.querySelector("#trustScore")?.textContent,
    samples: document.querySelector("#samples")?.textContent,
    signals: document.querySelectorAll("#trustSignals li").length,
    reviewsCount: document.querySelector("#reviewsCount")?.textContent,
    reviews: [...document.querySelectorAll("#reviewsList .review-item")].map(li => li.innerText.replace(/\\s+/g, " ").slice(0, 110)),
    similarItems: [...document.querySelectorAll("#similarList .similar-item")].map(a => a.innerText.replace(/\\s+/g, " ").slice(0, 140)),
    searchLinks: document.querySelectorAll("#searchLinks a").length,
    poolMeta: document.querySelector("#poolMeta")?.textContent,
    poolItems: document.querySelectorAll("#poolList .similar-item").length
  }, null, 1)`,
  returnByValue: true,
});
console.log(r.result?.result?.value || r.result?.exceptionDetails?.text);

// çapraz geçmiş: havuzdaki Havit ürününün geçmişini grafiğe yüklemeyi dene
const r2 = await send("Runtime.evaluate", {
  expression: `(async () => {
    const res = await chrome.runtime.sendMessage({ type: "PRICE_TRACKER_SIMILAR", title: "Havit H668BT ANC Bluetooth Kulaküstü Kulaklık", excludeUrl: null });
    const items = res?.items || [];
    if (!items.length) return JSON.stringify({ cross: "eşleşme yok (havuzda Havit yoksa normal)" });
    await loadCrossHistory(items[0]);
    return JSON.stringify({
      cross: "denendi",
      item: items[0].title?.slice(0, 60),
      histLen: items[0].history?.length,
      bannerHidden: document.querySelector("#crossBanner")?.hidden,
      bannerLabel: document.querySelector("#crossLabel")?.textContent,
      tableRows: document.querySelectorAll("#rows tr").length
    });
  })()`,
  returnByValue: true, awaitPromise: true,
});
console.log("çapraz geçmiş:", r2.result?.result?.value || r2.result?.exceptionDetails?.exception?.description || "");
ws.close();
