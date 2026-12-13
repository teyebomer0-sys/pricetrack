// [[CDP — chrome://extensions yapısal okuma: ad, ID, hata, developer mode]]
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

const expr = `(() => {
  const res = { devMode: null, search: null, items: [], raw: "" };
  const extMgr = document.querySelector("extensions-manager");
  if (!extMgr || !extMgr.shadowRoot) return JSON.stringify({ err: "no extensions-manager" });
  const toolbar = extMgr.shadowRoot.querySelector("extensions-toolbar");
  if (toolbar && toolbar.shadowRoot) {
    const dt = toolbar.shadowRoot.querySelector("#devMode, #developer-mode, input[type=checkbox]");
    res.devMode = dt ? { id: dt.id, checked: dt.checked } : "toolbar yok";
    const si = toolbar.shadowRoot.querySelector("#search, input[type=search], input[type=text]");
    res.search = si ? si.value : null;
  }
  const itemMgr = extMgr.shadowRoot.querySelector("item-manager");
  if (!itemMgr || !itemMgr.shadowRoot) return JSON.stringify({ ...res, err: "no item-manager" });
  const items = itemMgr.shadowRoot.querySelectorAll(".item, item-list item-card");
  for (const el of items) {
    const sr = el.shadowRoot;
    if (!sr) continue;
    const name = sr.querySelector("#name")?.textContent?.trim();
    const idEl = sr.querySelector("#id")?.textContent?.trim();
    const errBtn = sr.querySelector("#errors-button");
    const enableToggle = sr.querySelector("#enableToggle");
    let errText = null;
    if (errBtn && errBtn.shadowRoot) {
      const et = errBtn.shadowRoot.querySelector(".errors-button-text, #errors-button-text");
      errText = et ? et.textContent.trim() : "hata düğmesi var";
    }
    res.items.push({
      name, id: idEl,
      enabled: enableToggle ? !enableToggle.checked === false : "bilinmiyor",
      hasErrorButton: !!errBtn,
      errorText: errText
    });
  }
  res.raw = itemMgr.shadowRoot.textContent.replace(/\\s+/g, " ").slice(0, 800);
  return JSON.stringify(res, null, 1);
})()`;

const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true });
console.log(r.result?.result?.value || r.result?.exceptionDetails?.text);
ws.close();
