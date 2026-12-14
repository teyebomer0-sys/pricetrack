// [[CDP — chrome://policy içinde developer/extension ile ilgili satırları hedefli ara]]
const r0 = await fetch("http://127.0.0.1:9222/json/new?chrome://policy", { method: "PUT" });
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

const expr = `(() => {
  const lines = [];
  const walk = (root, depth) => {
    if (!root || depth > 14) return;
    if (!root.querySelectorAll) return;
    for (const el of root.querySelectorAll("*")) {
      if (el.shadowRoot) walk(el.shadowRoot, depth + 1);
      const t = (el.childNodes ? [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("") : "").trim();
      if (t) lines.push(t);
    }
  };
  walk(document, 0);
  const hits = [];
  for (let i = 0; i < lines.length; i++) {
    if (/developer|extensioninstall|blocklist|unpack|CommandLineFlag/i.test(lines[i])) {
      hits.push(i + ": " + lines[i].slice(0, 120) + "  ||  " + lines.slice(i+1, i+4).join(" / ").slice(0, 160));
    }
  }
  return JSON.stringify({ total: lines.length, hits: hits.slice(0, 30) }, null, 1);
})()`;

const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true });
console.log(r.result?.result?.value || r.result?.exceptionDetails?.text);
ws.close();
