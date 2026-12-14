// [[CDP — arama kutusunu temizle → kartları oku]]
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

// arama kutusunu bul ve temizle
const clear = await send("Runtime.evaluate", {
  expression: `(() => {
    const mgr = document.querySelector("extensions-manager");
    if (!mgr?.shadowRoot) return "manager yok";
    const found = [];
    const walk = (root, d) => {
      if (!root || d > 8) return;
      for (const el of root.querySelectorAll("*")) {
        if (el.tagName.toLowerCase().includes("search") && el.shadowRoot) {
          const inp = el.shadowRoot.querySelector("input");
          if (inp) found.push({ tag: el.tagName, id: inp.id, val: inp.value });
        }
        if (el.shadowRoot) walk(el.shadowRoot, d + 1);
      }
    };
    walk(mgr.shadowRoot, 0);
    // temizle
    for (const f of found) {
      const walk2 = (root, d) => {
        if (!root || d > 8) return;
        for (const el of root.querySelectorAll("*")) {
          if (el.tagName.toLowerCase().includes("search") && el.shadowRoot) {
            const inp = el.shadowRoot.querySelector("input");
            if (inp && inp.value) {
              inp.value = "";
              inp.dispatchEvent(new Event("input", { bubbles: true }));
              inp.dispatchEvent(new Event("change", { bubbles: true }));
            }
          }
          if (el.shadowRoot) walk2(el.shadowRoot, d + 1);
        }
      };
      walk2(mgr.shadowRoot, 0);
    }
    return JSON.stringify(found);
  })()`,
  returnByValue: true,
});
console.log("arama kutuları:", clear.result?.result?.value);

await new Promise((r) => setTimeout(r, 3500));

const read = await send("Runtime.evaluate", {
  expression: `(() => {
    const out = { devMode: null, cards: [], listText: "" };
    const mgr = document.querySelector("extensions-manager");
    const tb = mgr?.shadowRoot?.querySelector("extensions-toolbar");
    const dt = tb?.shadowRoot?.querySelector("#devMode");
    out.devMode = dt ? dt.checked : "yok";
    const walk = (root, depth) => {
      if (!root || depth > 9) return;
      for (const el of root.querySelectorAll("*")) {
        if (el.shadowRoot) walk(el.shadowRoot, depth + 1);
        const t = el.tagName.toLowerCase();
        if (t === "extensions-item" || t === "extensions-item-card" || t === "item-card") {
          const sr = el.shadowRoot;
          out.cards.push({
            text: (sr ? sr.textContent : el.textContent).replace(/\\s+/g, " ").trim().slice(0, 450),
            errBtn: sr ? !!sr.querySelector("#errors-button") : false
          });
        }
      }
    };
    if (mgr?.shadowRoot) walk(mgr.shadowRoot, 0);
    const il = [...mgr.shadowRoot.querySelectorAll("*")].find(e => e.tagName.toLowerCase().includes("item-list"));
    if (il?.shadowRoot) out.listText = il.shadowRoot.textContent.replace(/\\s+/g, " ").trim().slice(0, 500);
    return JSON.stringify(out, null, 1);
  })()`,
  returnByValue: true,
});
console.log(read.result?.result?.value || read.result?.exceptionDetails?.text);
ws.close();
