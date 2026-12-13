// [[CDP — developer mode'u aç → eklenti listesini ve hataları oku]]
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
await new Promise((r) => setTimeout(r, 4000));

const readExpr = `(() => {
  const res = { devMode: null, items: [], toolbarText: "" };
  const extMgr = document.querySelector("extensions-manager");
  if (!extMgr || !extMgr.shadowRoot) return JSON.stringify({ err: "no manager" });
  const toolbar = extMgr.shadowRoot.querySelector("extensions-toolbar");
  if (toolbar && toolbar.shadowRoot) {
    const dt = toolbar.shadowRoot.querySelector("#devMode");
    res.devMode = dt ? dt.checked : "yok";
    res.toolbarText = toolbar.shadowRoot.textContent.replace(/\\s+/g, " ").slice(0, 400);
  }
  const itemMgr = extMgr.shadowRoot.querySelector("item-manager");
  if (itemMgr && itemMgr.shadowRoot) {
    const list = itemMgr.shadowRoot.querySelector("item-list");
    const root = list && list.shadowRoot ? list.shadowRoot : itemMgr.shadowRoot;
    const cards = root.querySelectorAll("item-card");
    for (const el of cards) {
      const sr = el.shadowRoot;
      if (!sr) continue;
      res.items.push({
        name: sr.querySelector("#name")?.textContent?.trim() || null,
        id: sr.querySelector("#id")?.textContent?.trim() || null,
        enabled: sr.querySelector("#enableToggle") ? !sr.querySelector("#enableToggle").checked : null,
        hasError: !!sr.querySelector("#errors-button"),
        desc: (sr.querySelector("#errors-button")?.textContent || "").trim().slice(0, 120)
      });
    }
    if (!cards.length) res.items.push({ note: "item-card yok", text: itemMgr.shadowRoot.textContent.replace(/\\s+/g, " ").slice(0, 400) });
  } else {
    res.items.push({ note: "item-manager yok" });
  }
  return JSON.stringify(res, null, 1);
})()`;

let r = await send("Runtime.evaluate", { expression: readExpr, returnByValue: true });
console.log("=== DURUM ===\n", r.result?.result?.value);

// developer mode'u aç
const toggle = await send("Runtime.evaluate", {
  expression: `(() => {
    const tb = document.querySelector("extensions-manager")?.shadowRoot?.querySelector("extensions-toolbar");
    const dt = tb?.shadowRoot?.querySelector("#devMode");
    if (!dt) return "checkbox yok";
    if (dt.checked) return "zaten açık";
    dt.click();
    return "tıkladım";
  })()`,
  returnByValue: true,
});
console.log("\ndeveloper mode:", toggle.result?.result?.value);

await new Promise((res) => setTimeout(res, 3500));
r = await send("Runtime.evaluate", { expression: readExpr, returnByValue: true });
console.log("\n=== AÇTIKTAN SONRA ===\n", r.result?.result?.value);
ws.close();
