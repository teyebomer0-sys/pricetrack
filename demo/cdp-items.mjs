// [[CDP — extensions listesindeki item elementlerini bul + eklenti adlarını çek]]
const r0 = await fetch("http://127.0.0.1:9222/json/new?chrome://extensions", { method: "PUT" });
const page = await r0.json();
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
await new Promise((r) => setTimeout(r, 4500));

const expr = `(() => {
  const out = { itemTags: [], cards: [], searchInput: null };
  const walk = (root, depth) => {
    if (!root || depth > 8) return;
    for (const el of root.querySelectorAll("*")) {
      const t = el.tagName.toLowerCase();
      if (t.includes("item")) out.itemTags.push(t + (el.id ? "#" + el.id : ""));
      if (t === "extensions-item" || t === "item-card" || t.includes("extensions-item")) {
        const sr = el.shadowRoot;
        out.cards.push({
          tag: t,
          text: (sr ? sr.textContent : el.textContent).replace(/\\s+/g, " ").trim().slice(0, 300)
        });
      }
      if (el.shadowRoot) walk(el.shadowRoot, depth + 1);
    }
  };
  walk(document, 0);
  const si = document.querySelector("extensions-manager")?.shadowRoot
    ?.querySelector("extensions-toolbar")?.shadowRoot
    ?.querySelector("cr-toolbar-search-field")?.shadowRoot?.querySelector("#searchInput");
  out.searchInput = si ? si.value : "yok";
  out.itemTags = [...new Set(out.itemTags)];
  return JSON.stringify(out, null, 1);
})()`;

const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true });
console.log(r.result?.result?.value || r.result?.exceptionDetails?.text);
ws.close();
