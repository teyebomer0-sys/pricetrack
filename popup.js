// [[popup.js — veriyi content script'ten çeker, temiz objeyi DOM'a basar]]
// NOT (Freebuff'a): tasarım senin; veri sözleşmesi ve mesaj tipleri için bkz. ILETISIM.md bölüm 2
// Kaynak: window.__PRICE_TRACKER_DATA__ (content.js tarafından yayınlandı)
const $ = (id) => document.getElementById(id);

function applyTheme(t) {
  const r = document.documentElement;
  if (t && t !== "dark") r.dataset.theme = t;
  else delete r.dataset.theme;
}
applyTheme(localStorage.getItem("ft-theme") || "dark");
$("themeBtn").addEventListener("click", () => {
  const cur = document.documentElement.dataset.theme || "dark";
  const next = cur === "dark" ? "pitch" : cur === "pitch" ? "light" : "dark";
  applyTheme(next);
  localStorage.setItem("ft-theme", next);
  boot(); // sparkline yeni temaya göre yeniden çizilir
});

const fmtPrice = (n, cur = "TRY") => {
  if (n == null || !Number.isFinite(Number(n))) return "—";
  const sym = { TRY: "₺", USD: "$", EUR: "€", GBP: "£" }[cur] || "";
  return sym + Number(n).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
const fmtDate = (d) => new Date(d).toLocaleDateString("tr-TR", { day: "2-digit", month: "short" });

function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._h);
  toast._h = setTimeout(() => (t.hidden = true), 1800);
}

// --- elle çizilen SVG sparkline (kütüphane yok) -------------------------------
function drawSpark(svg, series) {
  const upCol = getComputedStyle(document.documentElement).getPropertyValue("--good").trim() || "#7A9B7E";
  const W = 320, H = 72, PAD = 4;
  svg.innerHTML = "";
  if (!series.length) return;

  const prices = series.map((p) => p.price);
  const min = Math.min(...prices), max = Math.max(...prices);
  const span = max - min || 1;
  const x = (i) => PAD + (i / Math.max(1, series.length - 1)) * (W - PAD * 2);
  const y = (v) => H - PAD - ((v - min) / span) * (H - PAD * 2);

  const ns = "http://www.w3.org/2000/svg";
  const mk = (tag, attrs) => {
    const el = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };

  // tek kayıt: çizgi çizilemez → boş grafik yerine düz referans + nokta göster
  if (series.length === 1) {
    svg.append(mk("line", { x1: 0, y1: H / 2, x2: W, y2: H / 2, stroke: "upCol", "stroke-width": 1.2, "stroke-dasharray": "4 5", opacity: 0.5 }));
    svg.append(mk("circle", { cx: W - 8, cy: H / 2, r: 3, fill: "upCol" }));
    svg.append(mk("text", { x: 4, y: H / 2 - 8, fill: "#a79c8d", "font-size": 10, "font-family": "monospace" }, "single record — chart grows daily"));
    return;
  }

  // gradyan dolgu
  const defs = mk("defs", {});
  const grad = mk("linearGradient", { id: "g", x1: 0, y1: 0, x2: 0, y2: 1 });
  grad.append(
    mk("stop", { offset: "0%", "stop-color": "upCol", "stop-opacity": "0.35" }),
    mk("stop", { offset: "100%", "stop-color": "upCol", "stop-opacity": "0" })
  );
  defs.append(grad);
  svg.append(defs);

  const line = prices.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  svg.append(mk("path", { d: `${line} L${x(prices.length - 1)},${H} L${PAD},${H} Z`, fill: "url(#g)" }));
  svg.append(mk("path", { d: line, fill: "none", stroke: "upCol", "stroke-width": "1.6", "stroke-linejoin": "round" }));

  // en düşük nokta
  const li = prices.indexOf(min);
  svg.append(mk("circle", { cx: x(li), cy: y(min), r: 2.6, fill: "#161513", stroke: "upCol", "stroke-width": "1.4" }));
}

// --- ana render --------------------------------------------------------------
function render(data) {
  const p = data.product;
  const s = data.stats;
  if (!p || !p.price) {
    $("loading").hidden = true;
    $("empty").hidden = false;
    return;
  }

  $("loading").hidden = true;
  $("card").hidden = false;
  $("site").textContent = p.site;
  $("title").textContent = p.title || "—";
  $("layer").textContent = p.layer;
  $("scraped").textContent = new Date(p.scrapedAt).toLocaleTimeString("tr-TR");
  $("price").textContent = fmtPrice(p.price, p.currency);

  if (p.image) {
    $("thumb").src = p.image;
    $("thumb").hidden = false;
    $("thumb").onerror = () => ($("thumb").hidden = true);
  }

  // delta
  const d = $("delta");
  const cp = s?.changePercent ?? 0;
  d.textContent = cp === 0 ? "±0%" : `${cp > 0 ? "▲" : "▼"} %${Math.abs(cp)}`;
  d.className = `delta ${cp > 0 ? "up" : cp < 0 ? "down" : "flat"}`;

  // rozetler
  $("fake").hidden = !s?.isFakeDiscount;
  $("deal").hidden = !s?.isRealDeal;
  $("neutral").hidden = !!(s?.isFakeDiscount || s?.isRealDeal);
  $("neutral").textContent = s?.isRealDeal ? "" : "neutral price";

  // güven rozeti (skor content.js computeTrust'ten gelir)
  const ts = $("trustScore");
  const tscore = data.trust?.score;
  if (tscore != null) {
    ts.hidden = false;
    ts.textContent = `trust ${tscore}/100`;
    ts.className = "badge " + (tscore >= 75 ? "badge-good" : tscore >= 45 ? "badge-mute" : "badge-bad");
  } else {
    ts.hidden = true;
  }

  // puan/yorum özeti (varsa)
  const rl = $("reviewLine");
  const trInfo = data.product?.trust || {};
  if (trInfo.reviewCount != null || trInfo.ratingValue != null) {
    rl.hidden = false;
    rl.textContent = `★ ${trInfo.ratingValue ?? "—"} · ${trInfo.reviewCount != null ? trInfo.reviewCount.toLocaleString("en-US") + " reviews" : "no review data"}`;
  } else {
    rl.hidden = true;
  }

  drawSpark($("spark"), s?.history || []);
  $("samples").textContent = s ? `${s.sampleCount} records` : "";
  $("low").textContent = fmtPrice(s?.lowestPrice, p.currency);
  $("avg").textContent = fmtPrice(s?.averagePrice, p.currency);
  $("high").textContent = fmtPrice(s?.highestPrice, p.currency);
}

async function getData() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return null;
  try {
    const res = await chrome.tabs.sendMessage(tab.id, { type: "PRICE_TRACKER_GET_DATA" });
    if (res?.data) return res.data;
  } catch { /* content script yoksa */ }
  // fallback: sayfadan doğrudan oku
  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => window.__PRICE_TRACKER_DATA__ || null,
    });
    return result;
  } catch { return null; }
}

async function boot() {
  const data = await getData();
  if (!data) {
    $("loading").hidden = true;
    $("empty").hidden = false;
    return;
  }
  render(data);
}

$("refresh").addEventListener("click", async () => {
  toast("yenileniyor…");
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    // content.js run() bitince yanıt verir → sabit 900ms beklemek gerekmez
    await chrome.tabs.sendMessage(tab.id, { type: "PRICE_TRACKER_REFRESH" });
  } catch {}
  const data = await getData();
  if (data) render(data);
  toast("updated ✓");
});

$("openDash").addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") });
});

boot();
