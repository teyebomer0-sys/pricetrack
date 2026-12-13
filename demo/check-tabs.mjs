// [[CDP — 7 sekme: geçişte görünür bölüm + sekme grafikleri + ekran görüntüsü]]
import { writeFileSync } from "node:fs";
import path from "node:path";
const list = await (await fetch("http://127.0.0.1:9222/json/list")).json();
const page = list.find((t) => t.type === "page" && t.url.includes("dashboard.html"));
if (!page) { console.log("PANEL YOK"); process.exit(0); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
const pending = new Map(); let id = 0;
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((res, ext) => { const i = ++id; pending.set(i, (m) => (m.error ? ext(new Error(m.error.message)) : res(m))); ws.send(JSON.stringify({ id: i, method, params })); });
await new Promise((r) => (ws.onopen = r));
await send("Runtime.enable");
await send("Page.enable");
// uzantı yeniden yüklemesi (show.mjs) sonrası sayfanın oturmasını bekle:
// aksi halde ilk tıklamalar eski sayfa bağlamına gidip aralıklı yanlış okunuyordu (hata-botu düzeltmesi)
await new Promise((r) => setTimeout(r, 2500));
const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true }); return r.result?.result?.value; };
const probe = async (tab) => {
  await ev(`document.querySelector('.secnav a[data-target="${tab}"]')?.click(); "tık"`);
  await new Promise((r) => setTimeout(r, 600));
  console.log(tab, "=>", await ev(`JSON.stringify({
    aktif: document.querySelector(".secnav a.active")?.dataset.target,
    gorunur: ["#sec-fiyat","#salesPanel","#sec-benzer","#sec-guven","#sec-yorumlar","#sec-havuz","#sec-kayit"].filter(s => { const el = document.querySelector(s); return el && !el.classList.contains("tab-off"); }),
    grafikler: { chart: document.querySelectorAll("#chart rect").length, satis: document.querySelectorAll("#salesChart rect").length, benzer: document.querySelectorAll("#similarChart rect").length, guven: document.querySelectorAll("#trustGauge rect").length, yorum: document.querySelectorAll("#reviewsChart rect").length, havuz: document.querySelectorAll("#poolChart rect").length, kayitMini: document.querySelectorAll("#historyMini path").length }
  })`));
};
for (const t of ["sec-benzer", "sec-guven", "sec-yorumlar", "sec-havuz", "sec-kayit", "salesPanel", "sec-fiyat"]) await probe(t);
// Benzer sekmesinin görüntüsü (varsa) + Fiyat sekmesinde bitir
await ev(`document.querySelector('.secnav a[data-target="sec-benzer"]')?.click(); "tık"`);
await new Promise((r) => setTimeout(r, 700));
const shot = await send("Page.captureScreenshot", { format: "png" });
writeFileSync(path.join(import.meta.dirname, "ft-tab-benzer.png"), Buffer.from(shot.result.data, "base64"));
console.log("görüntü: ft-tab-benzer.png");
await ev(`document.querySelector('.secnav a[data-target="sec-fiyat"]')?.click(); "tık"`);
await new Promise((r) => setTimeout(r, 400));
console.log("son sekme:", await ev(`document.querySelector(".secnav a.active")?.dataset.target`));
ws.close();
