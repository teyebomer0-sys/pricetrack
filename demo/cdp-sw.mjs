// [[CDP — service worker'ları teşhis et, eklentinin SW'ini bul]]
const list = await (await fetch("http://127.0.0.1:9222/json/list")).json();
const sws = list.filter((t) => t.type === "service_worker");
console.log("service worker sayısı:", sws.length);

for (const sw of sws) {
  try {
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
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    await send("Runtime.enable");
    const r = await send("Runtime.evaluate", {
      expression: `JSON.stringify({
        url: (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.getURL) ? chrome.runtime.getURL("") : null,
        hasAlarms: typeof chrome !== "undefined" && !!chrome.alarms,
        hasOnMessage: typeof chrome !== "undefined" && chrome.runtime && !!chrome.runtime.onMessage
      })`,
      returnByValue: true,
    });
    console.log("SW:", sw.url.slice(0, 60), "→", r.result?.result?.value);
    ws.close();
  } catch (e) {
    console.log("SW bağlanamadı:", sw.url.slice(0, 60), e.message);
  }
}

// hedefleri de listele (content script hedefleri burada görünür)
const targets = await (await fetch("http://127.0.0.1:9222/json/list")).json();
console.log("\ntüm hedefler:");
targets.forEach((t) => console.log(` ${t.type} | ${t.url.slice(0, 80)}`));
