// [[CDP — background.js SW kimlik doğrulaması + extensions kartı okuma]]
const list = await (await fetch("http://127.0.0.1:9222/json/list")).json();
console.log("hedefler:");
list.forEach((t) => console.log(` ${t.type} | ${t.url.slice(0, 90)}`));

const sw = list.find((t) => t.type === "service_worker" && t.url.includes("background.js"));
if (sw) {
  const ws = new WebSocket(sw.webSocketDebuggerUrl);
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
  const r = await send("Runtime.evaluate", {
    expression: `JSON.stringify({
      name: chrome.runtime.getManifest().name,
      version: chrome.runtime.getManifest().version,
      root: chrome.runtime.getURL(""),
      id: chrome.runtime.id,
      hasContentScript: !!chrome.runtime.getManifest().content_scripts
    })`,
    returnByValue: true,
  });
  console.log("\nSW KİMLİĞİ:", r.result?.result?.value || JSON.stringify(r.result?.exceptionDetails || {}));
  ws.close();
} else {
  console.log("\nSW uykuda (normal) — extensions kartından bakalım");
}

// extensions sayfası: developer mode aç → kartı oku
const r0 = await fetch("http://127.0.0.1:9222/json/new?chrome://extensions", { method: "PUT" });
const ep = await r0.json();
const ews = new WebSocket(ep.webSocketDebuggerUrl);
const epend = new Map();
let eid = 0;
ews.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && epend.has(m.id)) { epend.get(m.id)(m); epend.delete(m.id); }
};
const esend = (method, params = {}) =>
  new Promise((res, ext) => {
    const i = ++eid;
    epend.set(i, (m) => (m.error ? ext(new Error(m.error.message)) : res(m)));
    ews.send(JSON.stringify({ id: i, method, params }));
  });
await new Promise((r) => (ews.onopen = r));
await esend("Runtime.enable");
await new Promise((r) => setTimeout(r, 4500));

// developer mode'u aç
await esend("Runtime.evaluate", {
  expression: `(() => {
    const dt = document.querySelector("extensions-manager")?.shadowRoot?.querySelector("extensions-toolbar")?.shadowRoot?.querySelector("#devMode");
    if (dt && !dt.checked) dt.click();
    return dt ? dt.checked : "yok";
  })()`,
  returnByValue: true,
});
await new Promise((r) => setTimeout(r, 4000));

const r = await esend("Runtime.evaluate", {
  expression: `(() => {
    const out = { devMode: null, cards: [], listText: "" };
    const mgr = document.querySelector("extensions-manager");
    const tb = mgr?.shadowRoot?.querySelector("extensions-toolbar");
    out.devMode = tb?.shadowRoot?.querySelector("#devMode")?.checked;
    const walk = (root, depth) => {
      if (!root || depth > 9) return;
      for (const el of root.querySelectorAll("*")) {
        if (el.shadowRoot) walk(el.shadowRoot, depth + 1);
        const t = el.tagName.toLowerCase();
        if (t === "extensions-item" || t === "extensions-item-card" || t === "item-card") {
          const sr = el.shadowRoot;
          out.cards.push({
            text: (sr ? sr.textContent : el.textContent).replace(/\\s+/g, " ").trim().slice(0, 500),
            errBtn: sr ? !!sr.querySelector("#errors-button") : false
          });
        }
      }
    };
    if (mgr?.shadowRoot) walk(mgr.shadowRoot, 0);
    const il = [...mgr.shadowRoot.querySelectorAll("*")].find(e => e.tagName.toLowerCase().includes("item-list"));
    if (il?.shadowRoot) out.listText = il.shadowRoot.textContent.replace(/\\s+/g, " ").trim().slice(0, 600);
    return JSON.stringify(out, null, 1);
  })()`,
  returnByValue: true,
});
console.log("\nextensions kartları:\n", r.result?.result?.value);
ews.close();
