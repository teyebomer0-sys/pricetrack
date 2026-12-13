// [[CDP — görünür test profilindeki demo geçmişini doldur (inceleme için)]]
const list = await (await fetch("http://127.0.0.1:9222/json/list")).json();
const page = list.find((t) => t.type === "page" && t.url.includes("dashboard.html"));
if (!page) { console.log("PANEL YOK"); process.exit(0); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
const pending = new Map(); let id = 0;
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((res, ext) => { const i = ++id; pending.set(i, (m) => (m.error ? ext(new Error(m.error.message)) : res(m))); ws.send(JSON.stringify({ id: i, method, params })); });
await new Promise((r) => (ws.onopen = r));
await send("Runtime.enable");
const expr = `(() => {
  const prices = [1382, 1355, 1398, 1312, 1286, 1301, 1345, 1329, 1294, 1282, 1311, 1299.9];
  const sales  = [982, 1004, 1026, 1048, 1070, 1092, 1114, 1136, 1154, 1192, 1238, 1240];
  const pts = prices.map((p, i) => {
    const d = new Date(Date.now() - (prices.length - 1 - i) * 86400000);
    return { recorded_date: d.toISOString().slice(0, 10), ts: d.getTime() + 3600000, price: p, sales: sales[i] };
  });
  return chrome.storage.local.set({ ["hist:http://localhost:8099/"]: pts }).then(() => "seed-ok " + pts.length);
})()`;
const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
console.log(r.result?.result?.value || r.result?.exceptionDetails?.exception?.description || "YOK");
await send("Runtime.evaluate", { expression: `location.reload(); "reloading"` });
await new Promise((res) => setTimeout(res, 4000));
const r2 = await send("Runtime.evaluate", { expression: `document.querySelector("#samples")?.textContent || document.body.innerText.slice(0, 120)`, returnByValue: true });
console.log("panel:", r2.result?.result?.value);
ws.close();
