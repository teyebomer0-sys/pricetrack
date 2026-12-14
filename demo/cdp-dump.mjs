// [[CDP — extensions-manager gölge DOM yapısını ham dök]]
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
  const out = [];
  const dump = (root, path, depth) => {
    if (!root || depth > 6) return;
    for (const el of root.querySelectorAll("*")) {
      out.push(path + "/" + el.tagName.toLowerCase() + (el.id ? "#" + el.id : ""));
      if (el.shadowRoot) dump(el.shadowRoot, path + "/" + el.tagName.toLowerCase(), depth + 1);
    }
  };
  const mgr = document.querySelector("extensions-manager");
  if (!mgr) return JSON.stringify({ err: "extensions-manager yok", body: document.body.innerHTML.slice(0, 300) });
  if (mgr.shadowRoot) dump(mgr.shadowRoot, "mgr", 0);
  else out.push("shadowRoot YOK — light DOM: " + mgr.innerHTML.slice(0, 500));
  return JSON.stringify(out.slice(0, 120), null, 1);
})()`;

const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true });
console.log(r.result?.result?.value || r.result?.exceptionDetails?.text);
ws.close();
