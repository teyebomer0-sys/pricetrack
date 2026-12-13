// [[CDP — chrome://extensions durumunu oku]]
const list = await (await fetch("http://127.0.0.1:9222/json/list")).json();
let extPage = list.find((t) => t.type === "page" && t.url.startsWith("chrome://extensions"));
if (!extPage) {
  // yeni sekme aç
  const r = await fetch("http://127.0.0.1:9222/json/new?chrome://extensions", { method: "PUT" });
  extPage = await r.json();
}
const ws = new WebSocket(extPage.webSocketDebuggerUrl);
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
await new Promise((r) => { ws.onopen = r; });
await send("Runtime.enable");
await new Promise((r) => setTimeout(r, 2500));

const r = await send("Runtime.evaluate", {
  expression: `JSON.stringify([...document.querySelectorAll("extensions-manager") .shadowRoot?.querySelectorAll("item-manager") ?.shadowRoot?.querySelectorAll(".item") || []].map(el => {
     const mg = el.shadowRoot;
     return {
       name: mg?.querySelector("#name")?.textContent?.trim(),
       id: mg?.querySelector("#id")?.textContent?.trim(),
       enabled: !mg?.querySelector("#enableToggle")?.checked === false,
       errors: mg?.querySelector("#errors-button") ? true : false
     };
  }))`,
  returnByValue: true,
});
console.log("extensions:", r.result?.result?.value || r.result?.exceptionDetails?.text);

// shadow DOM derin — basit innerText yedeği
const r2 = await send("Runtime.evaluate", {
  expression: `document.body.innerText.slice(0, 1500)`,
  returnByValue: true,
});
console.log("\nsayfa metni:\n", r2.result?.result?.value);
ws.close();
