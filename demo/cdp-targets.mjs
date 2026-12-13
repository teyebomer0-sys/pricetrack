// [[CDP — tarayıcı hedefi: eklenti yüklü mü, SW kimde, chrome://extensions hataları]]
const ver = await (await fetch("http://127.0.0.1:9222/json/version")).json();
const bws = new WebSocket(ver.webSocketDebuggerUrl);

const bpend = new Map();
let bid = 0;
bws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && bpend.has(m.id)) { bpend.get(m.id)(m); bpend.delete(m.id); }
};
const bsend = (method, params = {}) =>
  new Promise((res, ext) => {
    const i = ++bid;
    bpend.set(i, (m) => (m.error ? ext(new Error(m.error.message)) : res(m)));
    bws.send(JSON.stringify({ id: i, method, params }));
  });
await new Promise((r) => (bws.onopen = r));

const t = await bsend("Target.getTargets");
console.log("=== tüm hedefler ===");
for (const target of t.result.targetInfos) {
  console.log(` ${target.type} | ${target.url.slice(0, 90)}`);
}

// extension service worker'ı var mı?
const sw = t.result.targetInfos.find((x) => x.type === "service_worker" && x.url.includes("background.js"));
if (sw) {
  console.log("\nEKLENTİ SW BULUNDU:", sw.url);
  const attached = await bsend("Target.attachToTarget", { targetId: sw.targetId, flatten: true });
  const sessionId = attached.result.sessionId;
  const r = await new Promise((res) => {
    const i = ++bid;
    bpend.set(i, res);
    bws.send(JSON.stringify({ id: i, method: "Runtime.evaluate", params: {
      expression: `JSON.stringify({ url: chrome.runtime.getURL(""), id: chrome.runtime.id, alarms: !!chrome.alarms })`,
      returnByValue: true,
    }, sessionId }));
  });
  console.log("SW kimliği:", r.result?.result?.value || JSON.stringify(r));
} else {
  console.log("\nbackground.js SW hedefi YOK — eklenti yüklenmemiş olabilir");
}
bws.close();
