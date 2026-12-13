// [[CDP — chrome://extensions: extensions-item-list içindeki kartları oku]]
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
await new Promise((r) => setTimeout(r, 5000));

const expr = `(() => {
  const out = { devMode: null, cards: [], listText: "" };
  const mgr = document.querySelector("extensions-manager");
  if (!mgr || !mgr.shadowRoot) return JSON.stringify({ err: "manager yok" });
  const tb = mgr.shadowRoot.querySelector("extensions-toolbar");
  const dt = tb?.shadowRoot?.querySelector("#devMode");
  out.devMode = dt ? dt.checked : "yok";

  const walk = (root, depth) => {
    if (!root || depth > 8) return;
    for (const el of root.querySelectorAll("*")) {
      if (el.shadowRoot) walk(el.shadowRoot, depth + 1);
      const t = el.tagName.toLowerCase();
      if (t === "extensions-item" || t === "extensions-item-card" || t === "item-card") {
        const sr = el.shadowRoot;
        out.cards.push({
          tag: t,
          text: (sr ? sr.textContent : el.textContent).replace(/\\s+/g, " ").trim().slice(0, 500),
          errBtn: sr ? !!sr.querySelector("#errors-button") : false
        });
      }
    }
  };
  walk(mgr.shadowRoot, 0);
  const il = mgr.shadowRoot.querySelector("extensions-item-list") ||
             [...mgr.shadowRoot.querySelectorAll("*")].find(e => e.tagName.toLowerCase().includes("item-list"));
  if (il && il.shadowRoot) out.listText = il.shadowRoot.textContent.replace(/\\s+/g, " ").trim().slice(0, 600);
  return JSON.stringify(out, null, 1);
})()`;

const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true });
console.log(r.result?.result?.value || r.result?.exceptionDetails?.text);
ws.close();
