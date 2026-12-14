// [[dashboard.js — büyük grafik (eksen + hover), kayıt defteri, dedektör açıklaması]]
// NOT (Freebuff'a): tasarım senin; veri sözleşmesi ve mesaj tipleri için bkz. ILETISIM.md bölüm 2
const $ = (id) => document.getElementById(id);
const NS = "http://www.w3.org/2000/svg";
const state = { data: null, days: 90 };
let chartType = "area"; // area | line | candle (OKX grafik tipi seçimi)
let chartBig = false;   // büyüt düğmesi: ana grafik büyük tuvalde yeniden çizilir
let salesBig = false;   // büyüt düğmesi: satış grafiği büyük tuvalde yeniden çizilir
function applyTheme(t) {
  const r = document.documentElement;
  if (t && t !== "dark") r.dataset.theme = t;
  else delete r.dataset.theme;
}
applyTheme(localStorage.getItem("ft-theme") || "dark");

const fmtPrice = (n, cur = "TRY") =>
  n == null || !Number.isFinite(Number(n))
    ? "—"
    : ({ TRY: "₺", USD: "$", EUR: "€", GBP: "£" }[cur] || "") +
      Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate = (d) => new Date(d + "T00:00:00").toLocaleDateString("en-US", { day: "2-digit", month: "short" });
const mk = (tag, attrs = {}, text) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (text != null) el.textContent = text;
  return el;
};

// --- büyük alan grafiği: eksenler, ızgara, hover crosshair --------------------
function drawChart(series, currency, extraSeries = []) {
  const svg = $("chart");
  svg.innerHTML = "";
  if (!series.length) return;

  const W = chartBig ? 1240 : 900, H = chartBig ? 520 : 300, L = 12, R = 68, T = 18, B = 34; // fiyat ekseni SAĞDA (finans uygulamaları düzeni)
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const iw = W - L - R, ih = H - T - B;
  const plotH = Math.round(ih * 0.76); // fiyat paneli; altında ayrı hacim paneli (OKX düzeni)
  const volTop = T + plotH + 8;
  const volH = ih - plotH - 8;
  const cssV = (n, f) => { const v = getComputedStyle(document.documentElement).getPropertyValue(n).trim(); return v || f; };
  const upCol = cssV("--up", "#7A9B7E"), downCol = cssV("--down", "#B4655A");
  const gridCol = cssV("--chart-grid", "#37322a"), dimCol = cssV("--dim", "#a79c8d");
  const ma7Col = cssV("--ma7", "#9AA0A6"), ma25Col = cssV("--ma25", "#6B7078");
  const bgCol = cssV("--chart-bg", "#161513");

  // başka sitelerdeki aynı ürün: her biri kendi rengiyle ayrı çizgi
  const extra = (extraSeries || []).filter((s) => (s.points || []).length);
  const multi = extra.length > 0;
  const all = multi ? [...series, ...extra.flatMap((s) => s.points)] : series;
  const prices = all.map((p) => Number(p.price)).filter((n) => Number.isFinite(n));
  if (!prices.length) return;
  const ownPrices = series.map((p) => Number(p.price));
  let min = Math.min(...prices), max = Math.max(...prices);
  const pad = (max - min || max * 0.05 || 1) * 0.12;
  min = Math.max(0, min - pad);
  max = max + pad;
  const span = max - min || 1;

  const dayNum = (d) => new Date(d + "T00:00:00").getTime() / 86_400_000;
  const t0 = Math.min(...all.map((p) => dayNum(p.date)));
  const t1 = Math.max(...all.map((p) => dayNum(p.date)));
  const spanX = t1 - t0 || 1;

  const xDay = (d) => L + ((dayNum(d) - t0) / spanX) * iw;
  const xIdx = (i) => L + (i / Math.max(1, series.length - 1)) * iw;
  // birden fazla çizgi varsa eksen TARİH tabanlı: iki site aynı gün aynı yerde durur
  const x = (i) => (multi ? xDay(series[i].date) : xIdx(i));
  const y = (v) => T + plotH - ((v - min) / span) * plotH;

  // ızgara + Y etiketleri (5 çizgi)
  // son fiyat etiketi fiyat ekseninde duruyor: altına denk gelen sayıyı yazmayız (üst üste binmesin)
  const tagY = y(ownPrices[ownPrices.length - 1]);
  const g = mk("g");
  for (let i = 0; i <= 4; i++) {
    const v = min + (span * i) / 4;
    const yy = y(v);
    g.append(mk("line", { x1: L, x2: W - R, y1: yy, y2: yy, stroke: gridCol, "stroke-width": 1, "stroke-dasharray": "4 4" }));
    if (Math.abs(yy - tagY) > 12) {
      g.append(
        mk("text", { x: W - R + 8, y: yy + 4, "text-anchor": "start", fill: dimCol, "font-size": 11, "font-family": "monospace" },
          Math.round(v).toLocaleString("en-US"))
      );
    }
  }
  // X etiketleri (tarihler)
  const ticks = Math.min(6, multi ? 6 : series.length);
  for (let i = 0; i < ticks; i++) {
    const f = ticks === 1 ? 0 : i / (ticks - 1);
    let xx, label;
    if (multi) {
      xx = L + f * iw;
      label = fmtDate(new Date(Math.round((t0 + f * spanX) * 86_400_000)).toISOString().slice(0, 10));
    } else {
      const idx = Math.round(f * (series.length - 1));
      xx = xIdx(idx);
      label = fmtDate(series[idx].date);
    }
    g.append(mk("line", { x1: xx, x2: xx, y1: T, y2: T + plotH, stroke: gridCol, "stroke-dasharray": "4 4" }));
    g.append(mk("text", { x: xx, y: H - 10, "text-anchor": "middle", fill: dimCol, "font-size": 11 }, label));
  }
  svg.append(g);
  // fiyat ekseni ayırıcı çizgisi (OKX deseni)
  svg.append(mk("line", { x1: W - R, x2: W - R, y1: T, y2: T + plotH, stroke: gridCol, "stroke-width": 1 }));

  // gradyan
  const defs = mk("defs");
  const grad = mk("linearGradient", { id: "areaG", x1: 0, y1: 0, x2: 0, y2: 1 });
  grad.append(
    mk("stop", { offset: "0%", "stop-color": upCol, "stop-opacity": 0.32 }),
    mk("stop", { offset: "100%", "stop-color": upCol, "stop-opacity": 0 })
  );
  defs.append(grad);
  svg.append(defs);

  // başka siteler: ince kesikli çizgi (her çizgi o sitenin kendi fiyat geçmişi)
  for (const ex of extra) {
    const pts = [...ex.points]
      .filter((p) => Number.isFinite(Number(p.price)))
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
    if (!pts.length) continue;
    const line = pts.map((p, i) => `${i ? "L" : "M"}${xDay(p.date).toFixed(1)},${y(Number(p.price)).toFixed(1)}`).join(" ");
    svg.append(mk("path", {
      d: line, fill: "none", stroke: ex.color || "#8A94A6", "stroke-width": 1.8,
      "stroke-dasharray": "6 4", "stroke-linejoin": "round", opacity: 0.95,
    }));
    const lp = pts[pts.length - 1];
    svg.append(mk("circle", { cx: xDay(lp.date), cy: y(Number(lp.price)), r: 3, fill: ex.color || "#8A94A6" }));
  }

  // alan + çizgi (ana ürün)
  // tek kayıt: çizgi yok → fiyat seviyesinde kesikli referans + "her gün büyür" notu
  if (ownPrices.length === 1) {
    const yy = y(ownPrices[0]);
    svg.append(mk("line", { x1: L, x2: W - R, y1: yy, y2: yy, stroke: upCol, "stroke-width": 1.4, "stroke-dasharray": "5 5", opacity: 0.5 }));
    svg.append(mk("text", { x: L + 6, y: T + 14, fill: dimCol, "font-size": 11, "font-family": "monospace" }, "single record"));
  }
  const d = ownPrices.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const candleGroups = [];
  if (chartType === "candle") {
    // gün-bazlı OHLC: günün ilk/son/min/max fiyatı (gün-içi noktalardan gerçek değerler)
    const byDate = new Map();
    series.forEach((p, i) => {
      const g2 = byDate.get(p.date) || { date: p.date, idxs: [], prices: [] };
      g2.idxs.push(i); g2.prices.push(Number(p.price)); byDate.set(p.date, g2);
    });
    for (const g2 of byDate.values()) {
      const o = g2.prices[0], c = g2.prices[g2.prices.length - 1];
      candleGroups.push({
        date: g2.date, o, h: Math.max(...g2.prices), l: Math.min(...g2.prices), c,
        cx: multi ? xDay(g2.date) : x(g2.idxs[0]), firstIdx: g2.idxs[0],
      });
    }
    const bw = Math.max(3, Math.min(14, (iw / Math.max(1, candleGroups.length)) * 0.62));
    for (const cg of candleGroups) {
      const col = cg.c >= cg.o ? upCol : downCol;
      svg.append(mk("line", { x1: cg.cx, x2: cg.cx, y1: y(cg.h), y2: y(cg.l), stroke: col, "stroke-width": 1.2 }));
      const yO = y(cg.o), yC = y(cg.c);
      svg.append(mk("rect", { x: (cg.cx - bw / 2).toFixed(1), y: Math.min(yO, yC).toFixed(1), width: bw.toFixed(1), height: Math.max(2, Math.abs(yC - yO)).toFixed(1), rx: 1.5, fill: col }));
    }
  } else {
    if (chartType === "area") svg.append(mk("path", { d: `${d} L${x(series.length - 1)},${T + plotH} L${L},${T + plotH} Z`, fill: "url(#areaG)" }));
    svg.append(mk("path", { d, fill: "none", stroke: upCol, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
  }

  // hareketli ortalamalar (OKX deseni: MA7 turuncu, MA25 mor) + sol üst lejant
  const sma = (vals, n) => vals.map((_, i) => (i + 1 >= n ? vals.slice(i + 1 - n, i + 1).reduce((a, b) => a + b, 0) / n : null));
  const maDefs = [["MA7", 7, ma7Col], ["MA25", 25, ma25Col]].filter(([, n]) => ownPrices.length >= n);
  let legendX = L + 8;
  for (const [maName, maN, maColor] of maDefs) {
    const ma = sma(ownPrices, maN);
    let mp = "";
    ma.forEach((v, i) => {
      if (v == null) return;
      mp += `${mp ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)} `;
    });
    if (mp) svg.append(mk("path", { d: mp.trim(), fill: "none", stroke: maColor, "stroke-width": 1.2, opacity: 0.9 }));
    svg.append(mk("line", { x1: legendX, x2: legendX + 14, y1: T + 10, y2: T + 10, stroke: maColor, "stroke-width": 2 }));
    svg.append(mk("text", { x: legendX + 18, y: T + 13, fill: maColor, "font-size": 10, "font-family": "monospace" }, maName));
    legendX += 54;
  }

  // satış hacmi çubukları (ana ürün): noktalar arası kümülatif satış farkı, plot dibinde
  const deltas = ownPrices.map((_, i) => {
    if (i === 0) return 0;
    const a = series[i - 1].sales, b = series[i].sales;
    return a != null && b != null ? Math.max(0, b - a) : 0;
  });
  const vMax = Math.max(...deltas, 0);
  if (vMax > 0) {
    const vH = volH;
    deltas.forEach((dv, i) => {
      if (!dv) return;
      const bx = x(i);
      const bh = Math.max(2, (dv / vMax) * vH);
      const isPeakV = dv === vMax;
      const upBar = ownPrices[i] >= (ownPrices[i - 1] ?? ownPrices[i]);
      svg.append(mk("rect", { x: (bx - 3).toFixed(1), y: (volTop + volH - bh).toFixed(1), width: 6, height: bh.toFixed(1), rx: 1.5, fill: upBar ? upCol : downCol, opacity: isPeakV ? 0.95 : 0.5 }));
    });
    svg.append(mk("text", { x: L + 4, y: volTop - 4, fill: dimCol, "font-size": 10, "font-family": "monospace" }, "sales volume"));
    svg.append(mk("text", { x: W - R + 8, y: volTop + 10, fill: dimCol, "font-size": 10, "font-family": "monospace" }, String(Math.round(vMax))));
  }

  // en düşük / en yüksek işaretleri (yalnız ana ürün)
  const lo = ownPrices.indexOf(Math.min(...ownPrices));
  const hi = ownPrices.indexOf(Math.max(...ownPrices));
  svg.append(mk("circle", { cx: x(lo), cy: y(ownPrices[lo]), r: 4, fill: bgCol, stroke: upCol, "stroke-width": 2 }));
  svg.append(mk("circle", { cx: x(hi), cy: y(ownPrices[hi]), r: 4, fill: bgCol, stroke: downCol, "stroke-width": 2 }));
  if (ownPrices[hi] !== ownPrices[lo]) {
    svg.append(mk("text", { x: x(hi), y: y(ownPrices[hi]) - 10, "text-anchor": "middle", fill: downCol, "font-size": 11, "font-family": "monospace" }, "peak"));
    svg.append(mk("text", { x: x(lo), y: y(ownPrices[lo]) + 20, "text-anchor": "middle", fill: upCol, "font-size": 11, "font-family": "monospace" }, "low"));
  }

  // son fiyat çizgisi + etiketi (TradingView deseni)
  const lastV = ownPrices[ownPrices.length - 1];
  const ly = y(lastV);
  const prevV = ownPrices.length > 1 ? ownPrices[ownPrices.length - 2] : lastV;
  const dirColor = lastV >= prevV ? upCol : downCol;
  svg.append(mk("line", { x1: L, x2: W - R, y1: ly, y2: ly, stroke: dirColor, "stroke-width": 1, "stroke-dasharray": "5 4", opacity: 0.85 }));
  const tagTxt = fmtPrice(lastV, currency);
  const tagW = 60;
  svg.append(mk("rect", { x: W - R + 4, y: ly - 11, width: tagW, height: 22, rx: 6, fill: dirColor }));
  svg.append(mk("text", { x: W - R + 4 + tagW / 2, y: ly + 4, "text-anchor": "middle", fill: "#ffffff", "font-size": 10.5, "font-weight": 700, "font-family": "monospace" }, tagTxt));

  // hover: crosshair + tooltip
  const cross = mk("line", { y1: T, y2: T + ih, stroke: dimCol, "stroke-width": 1, "stroke-dasharray": "3 3", visibility: "hidden" });
  const dot = mk("circle", { r: 4.5, fill: "#fff", visibility: "hidden" });
  svg.append(cross, dot);
  // crosshair eksen etiketleri (OKX deseni): sağ eksende fiyat, altta tarih
  const tagTextCol = cssV("--bg", "#161513");
  const crossPriceRect = mk("rect", { x: W - R + 4, width: 60, height: 20, rx: 5, fill: dimCol, visibility: "hidden" });
  const crossPriceTxt = mk("text", { "text-anchor": "middle", fill: tagTextCol, "font-size": 10.5, "font-weight": 700, "font-family": "monospace", visibility: "hidden" });
  const crossDateRect = mk("rect", { y: H - 26, width: 76, height: 18, rx: 5, fill: dimCol, visibility: "hidden" });
  const crossDateTxt = mk("text", { "text-anchor": "middle", fill: tagTextCol, "font-size": 10.5, "font-family": "monospace", visibility: "hidden" });
  svg.append(crossPriceRect, crossPriceTxt, crossDateRect, crossDateTxt);

  const tip = $("tip");
  svg.onmousemove = (e) => {
    const rect = svg.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const idx = multi
      ? nearestIdx(series, t0 + ((px - L) / iw) * spanX, dayNum)
      : Math.max(0, Math.min(series.length - 1, Math.round(((px - L) / iw) * (series.length - 1))));
    const pt = series[idx];
    const cx = x(idx), cy = y(pt.price);
    cross.setAttribute("x1", cx); cross.setAttribute("x2", cx); cross.setAttribute("visibility", "visible");
    dot.setAttribute("cx", cx); dot.setAttribute("cy", cy); dot.setAttribute("visibility", "visible");
    const py = ((e.clientY - rect.top) / rect.height) * H;
    const priceAtY = min + ((T + plotH - py) / plotH) * span;
    const tagY = Math.max(T, Math.min(T + plotH - 20, py - 10));
    crossPriceRect.setAttribute("y", tagY);
    crossPriceRect.setAttribute("visibility", "visible");
    crossPriceTxt.setAttribute("x", W - R + 34);
    crossPriceTxt.setAttribute("y", tagY + 14);
    crossPriceTxt.setAttribute("visibility", "visible");
    crossPriceTxt.textContent = fmtPrice(Math.max(min, Math.min(max, priceAtY)), currency);
    const dtX = Math.max(L + 38, Math.min(W - R - 38, cx));
    crossDateRect.setAttribute("x", dtX - 38);
    crossDateRect.setAttribute("visibility", "visible");
    crossDateTxt.setAttribute("x", dtX);
    crossDateTxt.setAttribute("y", H - 13);
    crossDateTxt.setAttribute("visibility", "visible");
    crossDateTxt.textContent = fmtDate(pt.date);
    tip.hidden = false;
    const prevPt = series[idx - 1];
    const chg = prevPt ? ((pt.price - prevPt.price) / prevPt.price) * 100 : 0;
    const chgHtml = prevPt ? ` <span style="color:${chg >= 0 ? downCol : upCol}">${chg >= 0 ? "+" : ""}${chg.toFixed(1)}%</span>` : "";
    if (chartType === "candle" && candleGroups.length) {
      const cg = candleGroups.reduce((best, g2) => (Math.abs(g2.cx - cx) < Math.abs(best.cx - cx) ? g2 : best), candleGroups[0]);
      tip.innerHTML = `${fmtDate(cg.date)}<br>O ${fmtPrice(cg.o, currency)} · H ${fmtPrice(cg.h, currency)}<br>L ${fmtPrice(cg.l, currency)} · C <b>${fmtPrice(cg.c, currency)}</b>${chgHtml}`;
    } else {
      tip.innerHTML = `${fmtDate(pt.date)} · <b>${fmtPrice(pt.price, currency)}</b>${chgHtml}`;
    }
    const panel = svg.parentElement.getBoundingClientRect();
    tip.style.left = `${e.clientX - panel.left + 14}px`;
    tip.style.top = `${e.clientY - panel.top - 34}px`;
  };
  svg.onmouseleave = () => {
    cross.setAttribute("visibility", "hidden");
    dot.setAttribute("visibility", "hidden");
    crossPriceRect.setAttribute("visibility", "hidden");
    crossPriceTxt.setAttribute("visibility", "hidden");
    crossDateRect.setAttribute("visibility", "hidden");
    crossDateTxt.setAttribute("visibility", "hidden");
    tip.hidden = true;
  };
  // dokunmatik: parmağı sürüklerken de crosshair + eksen etiketleri görünsün
  svg.onpointermove = svg.onmousemove;
  svg.onpointerleave = svg.onmouseleave;
}

function seriesFor(days) {
  const h = state.data?.stats?.history || [];
  if (!days) return h;
  const cutoff = Date.now() - days * 86_400_000;
  const f = h.filter((p) => new Date(p.date + "T00:00:00").getTime() >= cutoff);
  return f.length >= 2 ? f : h;
}

// tarihe en yakın noktayı bul (çok siteli grafikte hover için)
function nearestIdx(series, day, dayNum) {
  let idx = 0, best = Infinity;
  series.forEach((p, i) => {
    const d = Math.abs(dayNum(p.date) - day);
    if (d < best) { best = d; idx = i; }
  });
  return idx;
}

// --- aynı ürünün BAŞKA İLANLARINDAKİ kendi fiyat geçmişi -------------------------
// Havuzda aynı ürünün onlarca ilanı olabilir (başka site + aynı sitenin başka satıcıları).
// Grafikte en fazla 3 ilan ayrı çizgi olur; hepsinin gün gün EN DÜŞÜĞÜ tek çizgi olur.
let crossSeries = [];   // grafikteki ilan çizgileri
let groupItems = [];    // kıyaslanan tüm ilanlar (ucuzdan pahalıya)
let groupMin = [];      // gün gün en düşük fiyat
const CROSS_COLORS = ["#9AA3AF", "#C7CCD4", "#767E89", "#DDE1E7"];
const MIN_COLOR = "#A6A6A0";   // nötr gri (turuncu/sıcak renk yok — yeşil/kırmızı yalnız ana grafikte)

// birden çok serinin gün gün minimumu
function minByDate(lists) {
  const byDate = new Map();
  for (const list of lists) {
    for (const p of list || []) {
      const d = p.date || p.recorded_date;
      const v = Number(p.price);
      if (!d || !Number.isFinite(v)) continue;
      const cur = byDate.get(d);
      if (cur == null || v < cur) byDate.set(d, v);
    }
  }
  return [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, price]) => ({ date, price }));
}

function renderLegend() {
  const el = $("chartLegend");
  if (!el) return;
  // kıyas yoksa lejantı hiç gösterme (tek kayıtta yazı kalmasın)
  if (!crossSeries.length && groupMin.length < 2) { el.hidden = true; el.innerHTML = ""; return; }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const cur = state.data?.product?.currency || "TRY";
  const ownSite = state.data?.product?.site || "this page";
  const ownPrice = Number(state.data?.product?.price);
  const chips = [`<span class="lg"><i style="background:#7A9B7E"></i>${esc(ownSite)}</span>`];
  if (groupMin.length >= 2) chips.push(`<span class="lg"><i style="background:${MIN_COLOR}"></i>lowest · ${groupItems.length + 1} listings</span>`);
  for (const s of crossSeries) {
    chips.push(`<span class="lg"><i style="background:${s.color}"></i>${esc(s.site)}${s.sameSite ? " · another listing" : ""}${s.lastPrice != null ? " · " + fmtPrice(s.lastPrice, cur) : ""}</span>`);
  }
  const cheap = groupItems.filter((s) => Number.isFinite(s.lastPrice))[0];
  let tail = "solid: this page · dashed: other listings · gray: daily lowest";
  if (cheap && Number.isFinite(ownPrice) && ownPrice > 0) {
    const diff = ((cheap.lastPrice - ownPrice) / ownPrice) * 100;
    tail = diff < -0.05
      ? `cheapest listing ${esc(cheap.site)} · ${fmtPrice(cheap.lastPrice, cur)} · ${Math.abs(diff).toFixed(1)}% below this page`
      : `this page is the cheapest · nearest rival ${Math.abs(diff).toFixed(1)}% ${diff > 0 ? "more expensive" : "equal"}`;
  }
  el.innerHTML = chips.join("") + `<span class="lg dim">${tail}</span>`;
  el.hidden = false;
}

function paint() {
  const p = state.data?.product;
  if (!p || crossActive) return;   // başka ürünün geçmişi açıksa üstüne yazma
  const series = seriesFor(state.days);
  // "en düşük" çizgisi ilk ek seri olur; kesikli çizim yolu onu da kapsar
  const extras = groupMin.length >= 2
    ? [{ site: "lowest", color: MIN_COLOR, points: groupMin }, ...crossSeries]
    : crossSeries;
  drawChart(series, p.currency, extras);
  const ri = $("rangeInfo");
  if (ri) ri.textContent = series.length ? `${series.length} records · ${state.days ? state.days + "d" : "all"}` : "";
  renderTable(series, p.currency);
  renderLegend();
}

async function loadCrossSites(data) {
  const p = data?.product;
  crossSeries = []; groupItems = []; groupMin = [];
  if (!p?.title) { renderLegend(); return; }
  try {
    const res = await chrome.runtime.sendMessage({
      type: "PRICE_TRACKER_GROUP",
      title: p.title,
      cleanUrl: p.cleanUrl || null,
      gtin: p.gtin || null,   // barkod varsa aynı ürün başlıktan bağımsız bulunur
    });
    const items = (res?.items || []).map((it) => ({
      site: it.site || "?",
      sameSite: !!it.sameSite,
      match: it.match || "title",
      lastPrice: it.lastPrice != null ? Number(it.lastPrice) : null,
      points: (it.history || [])
        .map((h) => ({ date: h.date || h.recorded_date, price: Number(h.price) }))
        .filter((x) => x.date && Number.isFinite(x.price)),
    })).filter((s) => s.points.length);
    groupItems = items.slice().sort((a, b) => (a.lastPrice ?? Infinity) - (b.lastPrice ?? Infinity));
    crossSeries = items.slice(0, 3).map((s, i) => ({ ...s, color: CROSS_COLORS[i % CROSS_COLORS.length] }));
    const own = (state.data?.stats?.history || [])
      .map((h) => ({ date: h.date || h.recorded_date, price: Number(h.price) }))
      .filter((x) => x.date && Number.isFinite(x.price));
    groupMin = minByDate([own, ...items.map((s) => s.points)]);
  } catch { crossSeries = []; }
  paint();
}

function renderTable(series, currency) {
  // kayıt mini grafiği (Kayıt sekmesi)
  const mini = $("historyMini");
  if (mini) {
    const vals = (series || []).map((p) => Number(p.price)).filter(Number.isFinite);
    mini.innerHTML = "";
    if (vals.length > 1) {
      const W = 900, H = 90, P = 8;
      const mn = Math.min(...vals), mx = Math.max(...vals), sp = mx - mn || 1;
      const X = (i) => P + (i / (vals.length - 1)) * (W - P * 2);
      const Y = (v) => H - P - ((v - mn) / sp) * (H - P * 2);
      const dd = vals.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
      mini.setAttribute("viewBox", `0 0 ${W} ${H}`);
      mini.append(mk("path", { d: dd, fill: "none", stroke: cssVar("--up", "#2F6B4F"), "stroke-width": 2, "stroke-linejoin": "round" }));
      mini.append(mk("circle", { cx: X(vals.length - 1), cy: Y(vals[vals.length - 1]), r: 4, fill: cssVar("--up", "#2F6B4F") }));
    } else mini.setAttribute("viewBox", "0 0 900 0");
  }
  const rows = [...series].reverse().slice(0, 60);
  $("rows").innerHTML = rows
    .map((p, i) => {
      const prev = rows[i + 1];
      let diff = '<td class="flat">—</td>';
      if (prev) {
        const d = ((p.price - prev.price) / prev.price) * 100;
        const cls = d > 0.01 ? "pos" : d < -0.01 ? "neg" : "flat";
        diff = `<td class="${cls}">${d > 0 ? "+" : ""}${d.toFixed(1)}%</td>`;
      }
      return `<tr><td>${fmtDate(p.date)}</td><td>${fmtPrice(p.price, currency)}</td>${diff}</tr>`;
    })
    .join("");
}

function renderExplain(s) {
  const el = $("explain");
  if (s.isFakeDiscount) {
    el.className = "explain bad";
    el.innerHTML = `<b>⚠ Fake discount suspected</b>
      <span class="dim">Price was raised first, then returned to the old level under a "discount" label. Check the history.</span>`;
    el.hidden = false;
  } else if (s.isRealDeal) {
    el.className = "explain good";
    el.innerHTML = `<b>✓ Real deal</b>
      <span class="dim">Lowest price in the last 90 days (${s.sampleCount} records).</span>`;
    el.hidden = false;
  } else {
    el.hidden = true;
  }
}

function renderReviews(data) {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const list = $("reviewsList");
  const countEl = $("reviewsCount");
  const reviews = data.product?.reviews || [];
  const total = data.product?.trust?.reviewCount ?? (data.product?.reviewCount ?? null);
  const kaynak = reviews.length ? (reviews[0].source === "page" ? "page view" : "JSON-LD") : "";
  countEl.textContent = reviews.length
    ? `${total != null ? `first ${reviews.length} of ${total.toLocaleString("en-US")} reviews` : `first ${reviews.length}`} · source: ${kaynak}`
    : "";
  if (!reviews.length) {
    list.innerHTML = total != null
      ? `<li class="dim"><b>${total.toLocaleString("en-US")} reviews</b> exist; texts may load late — scroll the page and retry.</li>`
      : `<li class="dim">No readable reviews found.</li>`;
    return;
  }
  hBars($("reviewsChart"), [5, 4, 3, 2, 1]
    .map((s) => ({ s, n: reviews.filter((r) => Math.round(Number(r.rating) || 0) === s).length }))
    .filter((b) => b.n > 0)
    .map((b) => ({ label: `${b.s} ★`, value: b.n, display: String(b.n), color: cssVar("--txt", "#EDEAE3") })));
  list.innerHTML = reviews.map((rv) => {
    const stars = rv.rating ? `${"★".repeat(Math.max(1, Math.round(rv.rating)))}<span class="dim"> ${String(rv.rating).replace(".", ",")}/5</span>` : "";
    return `<li class="review-item"><div class="r-head"><span class="r-author">${esc(rv.author || "Anonim")}</span><span class="r-stars">${stars}</span>${rv.date ? `<span class="r-date">${esc(rv.date)}</span>` : ""}</div><div class="r-text">${esc(rv.text || "")}</div></li>`;
  }).join("");
}

let crossActive = false;

async function loadCrossHistory(it) {
  try {
    const msg = it.productId
      ? { type: "PRICE_TRACKER_HISTORY", productId: it.productId, limit: 365 }
      : { type: "PRICE_TRACKER_HISTORY", cleanUrl: it.cleanUrl, limit: 365 };
    const res = await chrome.runtime.sendMessage(msg);
    const series = (res?.history || [])
      .map((h) => ({ date: h.recorded_date || h.date, price: Number(h.price) }))
      .filter((p) => p.date && Number.isFinite(p.price));
    if (!series.length) {
      $("crossLabel").textContent = `No recorded history for ${it.title}.`;
      $("crossBanner").hidden = false;
      return;
    }
    switchTab("sec-fiyat");
    drawChart(series, it.currency || "TRY");
    renderTable(series, it.currency || "TRY");
    crossActive = true;
    $("chartLegend").hidden = true;
    $("crossLabel").textContent = `History from another site: ${it.title} (${it.site}) · ${series.length} records`;
    $("crossBanner").hidden = false;
  } catch {
    $("crossLabel").textContent = "History could not be loaded.";
    $("crossBanner").hidden = false;
  }
}

function isSearchPath(u) {
  try { return ["sr", "ara", "arama", "s", "search"].includes(new URL(u).pathname.split("/").filter(Boolean)[0] || ""); }
  catch { return false; }
}

async function loadPool() {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const box = $("poolList");
  const meta = $("poolMeta");
  if (!box) return;
  try {
    const res = await chrome.runtime.sendMessage({ type: "PRICE_TRACKER_POOL" });
    const items = (res?.items || []).filter((i) => i.title && !isSearchPath(i.url));
    meta.textContent = `${items.length} products`;
    const pb = $("poolBadge");
    if (pb) pb.textContent = items.length ? String(items.length) : "";
    if (!items.length) {
      hBars($("poolChart"), []);
      box.innerHTML = `<span class="dim">Pool is empty — visit product pages and they accumulate here.</span>`;
      return;
    }
    const sorted = [...items].sort((a, b) => (b.lastAttempt || 0) - (a.lastAttempt || 0)).slice(0, 6);
    box.innerHTML = sorted.map((it, idx) =>
      `<div class="similar-item"><span class="chip">${esc(it.site || "?")}</span>` +
      `<span class="s-title">${esc(it.title)}</span>` +
      `<span class="s-price">${it.lastPrice != null ? fmtPrice(it.lastPrice, it.currency) : "—"}</span>` +
      `<button class="btn btn-sm cross-btn pool-open" data-idx="${idx}">open history</button></div>`
    ).join("");
    box._items = sorted;
    hBars($("poolChart"), sorted.filter((i) => i.lastPrice != null).slice(0, 8).map((i) => ({
      label: `${i.site || "?"} · ${i.title || ""}`, value: i.lastPrice,
      display: fmtPrice(i.lastPrice, i.currency), color: cssVar("--dim", "#8E8C86"),
    })));
    box.onclick = async (ev) => {
      const btn = ev.target.closest(".pool-open");
      if (!btn) return;
      const it = (box._items || [])[Number(btn.dataset.idx)];
      if (it) await loadCrossHistory({ title: it.title, site: it.site, cleanUrl: it.url, currency: it.currency });
    };
  } catch {
    box.innerHTML = `<span class="dim">Pool could not be read.</span>`;
  }
}

async function loadSimilar(data) {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const box = $("similarList");
  const links = $("searchLinks");
  const title = data.product?.title || "";
  const q = encodeURIComponent(title);
  links.innerHTML = [
    ["Search Trendyol", `https://www.trendyol.com/sr?q=${q}`],
    ["Search Hepsiburada", `https://www.hepsiburada.com/ara?q=${q}`],
    ["Search Amazon", `https://www.amazon.com.tr/s?k=${q}`],
    ["Search Google", `https://www.google.com/search?q=${q}`],
  ].map(([label, url]) => `<a href="${url}" target="_blank" rel="noopener">↗ ${label}</a>`).join("");
  try {
    const res = await chrome.runtime.sendMessage({ type: "PRICE_TRACKER_SIMILAR", title, excludeUrl: data.product?.cleanUrl || null });
    const items = res?.items || [];
    if (!items.length) {
      hBars($("similarChart"), []);
      box.innerHTML = `<span class="dim">No similar products — they appear here as the pool grows.</span>`;
      return;
    }
    box.innerHTML = items.map((it, idx) => {
      const histTxt = it.history?.length
        ? `<span class="s-hist">${it.history.slice(-3).map((hh) => fmtPrice(hh.price, it.currency)).join(" → ")} · ${it.historyCount ?? it.history.length} records</span>`
        : "";
      return `<div class="similar-item"><a class="s-main" href="${esc(it.cleanUrl || "#")}" target="_blank" rel="noopener"><span class="chip">${esc(it.site || "?")}</span> <span class="s-title">${esc(it.title || "")}</span>${histTxt}</a>` +
        `<span class="s-price">${it.lastPrice != null ? fmtPrice(it.lastPrice, it.currency) : "visit site for price"}</span>` +
        `<span class="dim">%${Math.round((it.score || 0) * 100)}</span>` +
        `<button class="btn btn-sm cross-btn" data-idx="${idx}">open history</button></div>`;
    }).join("");
    box._items = items;
    const bars = [];
    const ownP = Number(data.product?.price);
    if (Number.isFinite(ownP) && ownP > 0) bars.push({ label: "this page", value: ownP, display: fmtPrice(ownP, data.product.currency), color: cssVar("--up", "#2F6B4F") });
    items.filter((i) => i.lastPrice != null).slice(0, 6).forEach((i) => bars.push({ label: i.site || "?", value: i.lastPrice, display: fmtPrice(i.lastPrice, i.currency), color: cssVar("--dim", "#8E8C86") }));
    hBars($("similarChart"), bars);
    box.onclick = async (ev) => {
      const btn = ev.target.closest(".cross-btn");
      if (!btn) return;
      const it = (box._items || [])[Number(btn.dataset.idx)];
      if (it) await loadCrossHistory(it);
    };
  } catch {
    box.innerHTML = `<span class="dim">Similar search failed (background did not respond).</span>`;
  }
}

function cssVar(n, f) { const v = getComputedStyle(document.documentElement).getPropertyValue(n).trim(); return v || f; }

// yatay çubuk grafik (sekme grafikleri): items = [{label, value, display, color}]
function hBars(svg, items) {
  if (!svg) return;
  svg.innerHTML = "";
  if (!items?.length) { svg.style.display = "none"; svg.setAttribute("viewBox", "0 0 900 0"); return; }
  svg.style.display = "";
  const W = 900, L = 185, R = 95, rowH = 27;
  const H = items.length * rowH + 10;
  const max = Math.max(...items.map((i) => Number(i.value) || 0), 1);
  const dim = cssVar("--dim", "#a79c8d");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  items.forEach((it, i) => {
    const y = 6 + i * rowH;
    const bw = Math.max(2, ((Number(it.value) || 0) / max) * (W - L - R));
    svg.append(mk("text", { x: L - 10, y: y + 15, "text-anchor": "end", fill: dim, "font-size": 12 }, String(it.label || "").slice(0, 28)));
    svg.append(mk("rect", { x: L, y, width: bw.toFixed(1), height: 15, rx: 4, fill: it.color }));
    svg.append(mk("text", { x: L + bw + 10, y: y + 13, fill: dim, "font-size": 12, "font-family": "monospace" }, it.display ?? ""));
  });
}

// güven skoru göstergesi (0-100 çubuğu)
function drawTrustGauge(t) {
  const svg = $("trustGauge");
  if (!svg) return;
  svg.innerHTML = "";
  if (!t || t.score == null) { svg.setAttribute("viewBox", "0 0 900 0"); return; }
  const W = 900, H = 44, pad = 6;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const col = t.score >= 75 ? cssVar("--good", "#C9CDD2") : t.score >= 45 ? cssVar("--warn", "#AEB4BC") : cssVar("--bad", "#7E858E");
  const dim = cssVar("--dim", "#a79c8d");
  svg.append(mk("rect", { x: pad, y: 8, width: W - pad * 2, height: 12, rx: 6, fill: cssVar("--line", "#38332b") }));
  svg.append(mk("rect", { x: pad, y: 8, width: Math.max(12, ((W - pad * 2) * t.score) / 100), height: 12, rx: 6, fill: col }));
  [0, 25, 50, 75, 100].forEach((v) => {
    const x = pad + ((W - pad * 2) * v) / 100;
    svg.append(mk("text", { x, y: 38, "text-anchor": "middle", fill: dim, "font-size": 11, "font-family": "monospace" }, String(v)));
  });
}

function drawMini(svg, series, mode) {
  if (!svg || !series?.length) return;
  svg.innerHTML = "";
  const W = 120, H = 28, P = 3;
  const cssV2 = (n, f) => { const v = getComputedStyle(document.documentElement).getPropertyValue(n).trim(); return v || f; };
  const dim = cssV2("--dim", "#a79c8d");
  const up = dim, down = dim; // mini grafikler nötr gri — yeşil/kırmızı yalnız ana grafikte
  const vals = series.map((p) => Number(p.price)).filter(Number.isFinite);
  if (vals.length < 2) return;
  const mn = Math.min(...vals), mx = Math.max(...vals), sp = mx - mn || 1;
  const X = (i) => P + (i / (vals.length - 1)) * (W - P * 2);
  const Y = (v) => H - P - ((v - mn) / sp) * (H - P * 2);
  const lineCol = vals[vals.length - 1] >= vals[0] ? up : down;
  const dPath = vals.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
  svg.append(mk("path", { d: dPath, fill: "none", stroke: lineCol, "stroke-width": 1.6, opacity: 0.9 }));
  if (mode === "low") { const i = vals.indexOf(mn); svg.append(mk("circle", { cx: X(i), cy: Y(mn), r: 2.6, fill: up })); }
  if (mode === "high") { const i = vals.indexOf(mx); svg.append(mk("circle", { cx: X(i), cy: Y(mx), r: 2.6, fill: down })); }
  if (mode === "avg") {
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    svg.append(mk("line", { x1: P, x2: W - P, y1: Y(avg), y2: Y(avg), stroke: dim, "stroke-width": 1.2, "stroke-dasharray": "3 3" }));
  }
  if (mode === "change") {
    vals.forEach((v, i) => {
      if (!i) return;
      const up2 = v >= vals[i - 1];
      const bh = Math.max(2, Math.abs(Y(v) - Y(vals[i - 1])));
      svg.append(mk("rect", { x: (X(i) - 2).toFixed(1), y: Math.min(Y(v), Y(vals[i - 1])).toFixed(1), width: 4, height: bh.toFixed(1), rx: 1, fill: up2 ? up : down, opacity: up2 ? 0.9 : 0.4 }));
    });
  }
}

function drawMinis(s) {
  const h = s?.history || [];
  drawMini($("sparkLow"), h, "low");
  drawMini($("sparkAvg"), h, "avg");
  drawMini($("sparkHigh"), h, "high");
  drawMini($("sparkChange"), h, "change");
}

function drawSales(s) {
  const svg = $("salesChart");
  const meta = $("salesMeta");
  const empty = $("salesEmpty");
  // aynı güne düşen noktalar (gün içi fiyat değişimi) tek çubukta toplanır
  const byDate = new Map();
  for (const p of s?.salesSeries || []) {
    const sold = Number(p.sold);
    if (!Number.isFinite(sold)) continue;
    byDate.set(p.date, (byDate.get(p.date) || 0) + sold);
  }
  const series = [...byDate.entries()]
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])))
    .map(([date, sold]) => ({ date, sold: Math.round(sold * 10) / 10 }));
  const total = s?.totalSold ?? null;
  const last7 = series.slice(-7);
  const avg7 = last7.length ? Math.round((last7.reduce((a, b) => a + b.sold, 0) / last7.length) * 10) / 10 : null;
  const peak = series.length ? series.reduce((a, b) => (b.sold > a.sold ? b : a), series[0]) : null;
  const parts = [];
  if (total != null) parts.push(`total ${Number(total).toLocaleString("en-US")} sales indicator`);
  if (avg7 != null) parts.push(`last ${last7.length}-day avg ${String(avg7).replace(".", ".")}/day`);
  if (peak) parts.push(`spike: ${peak.sold}/day · ${fmtDate(peak.date)}`);
  meta.textContent = parts.join(" · ");
  svg.innerHTML = "";
  // satış geçmişi tablosu: sayfadaki kümülatif "satıldı" sayacının gün gün hâli (en yeni üstte)
  const wrap = $("salesTable"), tbody = $("salesRows");
  if (wrap && tbody) {
    const pts = (s?.history || [])
      .filter((p) => p.sales != null && Number.isFinite(Number(p.sales)))
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
    tbody.innerHTML = "";
    for (const p of pts.slice(-30).reverse()) {
      const i = pts.indexOf(p);
      const prev = i > 0 ? Number(pts[i - 1].sales) : null;
      const diff = prev == null ? null : Number(p.sales) - prev;
      const tr = document.createElement("tr");
      tr.innerHTML = `<td>${fmtDate(p.date)}</td>` +
        `<td class="${diff == null ? "flat" : diff > 0 ? "sale-up" : "flat"}">${diff == null ? "—" : (diff > 0 ? "+" : "") + diff.toLocaleString("en-US")}</td>` +
        `<td>${Number(p.sales).toLocaleString("en-US")}</td>`;
      tbody.append(tr);
    }
    if (tbody.children.length) wrap.removeAttribute("hidden");
    else wrap.setAttribute("hidden", "");
  }
  // boş seride svg'yi gizle: viewBox yüzünden yoksa kocaman boş kutu kalıyordu
  // DİKKAT: SVG elemanında `.hidden` özelliği YOK (yalnız HTMLElement'te var).
  // Bu yüzden gizleme attribute ile yapılır, yoksa grafik boş kutu olarak kalır.
  const panel = $("salesPanel");
  if (!series.length) {
    const hasRows = !!(tbody && tbody.children.length);
    empty.hidden = hasRows; // tabloda satır varsa açıklama metni gerekmez
    svg.setAttribute("hidden", "");
    if (panel) panel.hidden = !hasRows && total == null; // hiç satış verisi yoksa panel bütünüyle gizli (uzunluk yapmaz)
    return;
  }
  if (panel) panel.hidden = false;
  empty.hidden = true;
  svg.removeAttribute("hidden");
  const W = salesBig ? 1240 : 900, H = salesBig ? 300 : 160, L = 8, R = 8, T = 24, B = 26;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const iw = W - L - R, ih = H - T - B;
  const cssV = (n, f) => { const v = getComputedStyle(document.documentElement).getPropertyValue(n).trim(); return v || f; };
  const dimCol = cssV("--dim", "#a79c8d");
  const upCol = cssV("--up", "#2F6B4F"), downCol = cssV("--down", "#9E3D34"); // satış grafiği de grafik: yeşil/kırmızı burada da geçerli
  const max = Math.max(...series.map((p) => p.sold), 1);
  const bw = Math.max(4, (iw / series.length) * 0.62);
  series.forEach((p, i) => {
    const x = L + (i + 0.5) * (iw / series.length);
    const hgt = Math.max(2, (p.sold / max) * ih);
    const isPeak = peak && p.date === peak.date && p.sold === peak.sold;
    svg.append(mk("rect", { x: (x - bw / 2).toFixed(1), y: (T + ih - hgt).toFixed(1), width: bw.toFixed(1), height: hgt.toFixed(1), rx: 3, fill: isPeak ? downCol : upCol, opacity: isPeak ? 1 : 0.75 }));
    if (isPeak) {
      // etiket çerçeve dışına taşmasın: tepe çubuğu sağdaysa sağa yasla, üst sınırı geçme
      const labelW = 90; // "patlama 148/gün" yaklaşık genişliği (12 px)
      const anchor = x + bw / 2 + 6 + labelW > W - R ? "end" : "start";
      const lx = anchor === "end" ? W - R : Math.max(L, x + bw / 2 + 6);
      svg.append(mk("text", { x: lx.toFixed(1), y: Math.max(14, T + ih - hgt - 6).toFixed(1), "text-anchor": anchor, fill: downCol, "font-size": 12, "font-weight": 700 }, `spike ${p.sold}/day`));
    }
  });
  const ticks = Math.min(6, series.length);
  for (let i = 0; i < ticks; i++) {
    const idx = Math.round((i * (series.length - 1)) / Math.max(1, ticks - 1));
    const x = L + (idx + 0.5) * (iw / series.length);
    svg.append(mk("text", { x: x.toFixed(1), y: H - 8, "text-anchor": "middle", fill: dimCol, "font-size": 11 }, fmtDate(series[idx].date)));
  }
}

function renderTrust(data) {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const t = data.trust;
  const scoreEl = $("trustScore");
  const infoEl = $("trustInfo");
  const listEl = $("trustSignals");
  if (!t) {
    scoreEl.textContent = "—";
    infoEl.textContent = "No trust data (product not found).";
    listEl.innerHTML = "";
    return;
  }
  scoreEl.textContent = `${t.score}/100 · ${t.seviye}`;
  scoreEl.style.color = t.score >= 75 ? "var(--good)" : t.score >= 45 ? "var(--warn)" : "var(--bad)";
  drawTrustGauge(t);
  const p = data.product || {};
  const tr = p.trust || {};
  const parts = [];
  if (tr.ratingValue != null) parts.push(`★ <b>${tr.ratingValue}/5</b>`);
  if (tr.reviewCount != null) parts.push(`<b>${Number(tr.reviewCount).toLocaleString("en-US")}</b> reviews`);
  if (tr.sellerName) parts.push(`Seller: <b>${esc(tr.sellerName)}</b>`);
  if (p.layer) parts.push(`Source: <b>${esc(p.layer)}</b>`);
  infoEl.innerHTML = parts.length ? parts.join(" · ") : "No rating/seller info visible on the page.";
  const icon = { iyi: "✓", uyari: "⚠", kotu: "✕", bilgi: "i" };
  listEl.innerHTML = (t.signals || []).map((s) =>
    `<li><span class="sev sev-${s.seviye}">${icon[s.seviye] || "i"}</span>` +
    `<span class="lbl">${esc(s.label)}</span>` +
    (s.aciklama ? `<span class="desc">${esc(s.aciklama)}</span>` : "") +
    `<span class="pts">${s.puan > 0 ? "+" + s.puan : s.puan || ""}</span></li>`
  ).join("");
}

function render(data) {
  state.data = data;
  const p = data.product, s = data.stats;
  if (!p || !p.price) {
    $("loading").hidden = true;
    $("empty").hidden = false;
    return;
  }
  $("loading").hidden = true;
  $("panel").hidden = false;

  $("site").textContent = p.site;
  $("layer").textContent = p.layer;
  $("currency").textContent = p.currency;
  $("title").textContent = p.title;
  const ct = $("chartTitle");
  if (ct) { ct.textContent = p.title; ct.href = p.cleanUrl || p.sourceUrl || "#"; }
  $("link").href = p.cleanUrl || p.sourceUrl;
  $("link").textContent = p.cleanUrl || p.sourceUrl;
  $("price").textContent = fmtPrice(p.price, p.currency);
  const updEl = $("updatedAt");
  if (updEl) {
    const ts = data.meta?.extractedAt || data.product?.scrapedAt;
    const d = ts ? new Date(ts) : null;
    updEl.textContent = d && !isNaN(d) ? `last measured ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` : "";
  }
  const ldEl = $("lowDist");
  if (ldEl) {
    const lo = Number(s?.lowestPrice), pr = Number(p.price);
    ldEl.textContent = Number.isFinite(lo) && lo > 0 && Number.isFinite(pr)
      ? (pr <= lo ? "at historic low" : `${(((pr - lo) / lo) * 100).toFixed(1).replace(".", ",")}% above historic low`)
      : "";
  }

  if (p.image) {
    $("thumb").src = p.image;
    $("thumb").hidden = false;
    $("thumb").onerror = () => ($("thumb").hidden = true);
  }

  const cp = s?.changePercent ?? 0;
  const dEl = $("delta");
  dEl.textContent = cp === 0 ? "±0%" : `${cp > 0 ? "▲" : "▼"} %${Math.abs(cp)}`;
  dEl.className = `delta ${cp > 0 ? "up" : cp < 0 ? "down" : "flat"}`;

  $("fake").hidden = !s?.isFakeDiscount;
  $("deal").hidden = !s?.isRealDeal;

  const h = s?.history || [];
  const loPt = h.find((x) => x.price === s?.lowestPrice);
  const hiPt = h.find((x) => x.price === s?.highestPrice);
  $("low").textContent = fmtPrice(s?.lowestPrice, p.currency);
  $("lowDate").textContent = loPt ? fmtDate(loPt.date) : "";
  $("avg").textContent = fmtPrice(s?.averagePrice, p.currency);
  $("samples").textContent = h.length > 1
    ? `${h.length} records · ${fmtDate(h[0].date)} → ${fmtDate(h[h.length - 1].date)}`
    : `${s?.sampleCount ?? 0} records`;
  $("high").textContent = fmtPrice(s?.highestPrice, p.currency);
  const kb = $("kayitBadge");
  if (kb) kb.textContent = h.length ? String(h.length) : "";
  $("highDate").textContent = hiPt ? fmtDate(hiPt.date) : "";
  $("change").textContent = `${cp > 0 ? "+" : ""}${cp}%`;
  $("change").style.color = cp > 0 ? "var(--bad)" : cp < 0 ? "var(--good)" : "var(--txt)";
  // rakamlar güncellenince kısa flaş (kullanıcı isteği)
  ["price", "low", "avg", "high", "change"].forEach((id) => { const e = $(id); if (e) { e.classList.remove("flash"); void e.offsetWidth; e.classList.add("flash"); } });

  const series = seriesFor(state.days);
  paint();
  renderExplain(s);
  renderTrust(data);
  drawSales(s);
  drawMinis(s);
  renderReviews(data);
  loadSimilar(data);
  loadPool();
  loadCrossSites(data);
  $("crossClose").onclick = () => {
    crossActive = false;
    crossSeries = [];
    $("crossBanner").hidden = true;
    paint();
    if (state.data) loadCrossSites(state.data);
  };
}

async function loadData() {
  // panel kendi sekmesinde açıldığı için "aktif sekme" artık panelin kendisi.
  // Çözüm: tüm sekmeleri yokla, verisi olan ilk sekmeyi al (aktif olan öncelikli).
  const tabs = await chrome.tabs.query({});
  tabs.sort((a, b) => (b.active ? 1 : 0) - (a.active ? 1 : 0));
  for (const tab of tabs) {
    if (!tab.id || tab.url?.startsWith("chrome")) continue;
    try {
      const res = await chrome.tabs.sendMessage(tab.id, { type: "PRICE_TRACKER_GET_DATA" });
      if (res?.data?.product) return res.data;
    } catch { /* bu sekmede content script yok */ }
  }
  for (const tab of tabs) {
    if (!tab.id || tab.url?.startsWith("chrome")) continue;
    try {
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => window.__PRICE_TRACKER_DATA__ || null,
      });
      if (result?.product) return result;
    } catch {}
  }
  return null;
}

async function boot() {
  const data = await loadData();
  if (data) render(data);
  else { $("loading").hidden = true; $("empty").hidden = false; }
}

document.querySelectorAll(".rng[data-days]").forEach((b) =>
  b.addEventListener("click", () => {
    document.querySelectorAll(".rng[data-days]").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    state.days = Number(b.dataset.days);
    crossActive = false;
    $("crossBanner").hidden = true;
    if (state.data) paint();
  })
);

// 7 ayrı sekme: her üst menü öğesi kendi sayfası gibi davranır (kullanıcı isteği)
const TAB_GROUPS = {
  "sec-fiyat": ["#sec-fiyat", ".hero", ".cards", "#explain"],
  "salesPanel": ["#salesPanel"],
  "sec-benzer": ["#sec-benzer"],
  "sec-guven": ["#sec-guven"],
  "sec-yorumlar": ["#sec-yorumlar"],
  "sec-havuz": ["#sec-havuz"],
  "sec-kayit": ["#sec-kayit"],
};
const TAB_ALL = Object.values(TAB_GROUPS).flat();
function switchTab(id) {
  if (!TAB_GROUPS[id]) id = "sec-fiyat";
  const show = new Set(TAB_GROUPS[id]);
  TAB_ALL.forEach((sel) => document.querySelectorAll(sel).forEach((el) => el.classList.toggle("tab-off", !show.has(sel))));
  document.querySelectorAll(".secnav a").forEach((a) => a.classList.toggle("active", a.dataset.target === id));
  const sec = document.getElementById(id);
  const body = sec?.classList.contains("fold") ? sec.querySelector(".fold-body") : null;
  if (sec && body && body.hidden) { body.hidden = false; sec.classList.add("open"); }
  try { localStorage.setItem("ft-tab", id); } catch {}
  window.scrollTo({ top: 0 });
}
try { switchTab(localStorage.getItem("ft-tab") || "sec-fiyat"); } catch { switchTab("sec-fiyat"); }

document.querySelectorAll(".secnav a").forEach((a) =>
  a.addEventListener("click", (ev) => {
    ev.preventDefault();
    switchTab(a.dataset.target);
  })
);

// klavye kısayolu: 1-7 tuşları sekmeler arasında geçer
document.addEventListener("keydown", (e) => {
  if (e.target?.matches?.("input, textarea, select")) return;
  const n = Number(e.key);
  if (n >= 1 && n <= 7) {
    const link = document.querySelectorAll(".secnav a")[n - 1];
    if (link) switchTab(link.dataset.target);
  }
});

$("themeBtn").addEventListener("click", () => {
  const cur = document.documentElement.dataset.theme || "dark";
  const next = cur === "dark" ? "pitch" : cur === "pitch" ? "light" : "dark";
  applyTheme(next);
  localStorage.setItem("ft-theme", next);
  if (state.data) paint(); // grafik renkleri yeni temaya göre yeniden çizilir
});
document.querySelectorAll(".ct").forEach((b) =>
  b.addEventListener("click", () => {
    document.querySelectorAll(".ct").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    chartType = b.dataset.ct;
    crossActive = false;
    $("crossBanner").hidden = true;
    if (state.data) paint();
  })
);

// büyüt düğmeleri: ana grafik + satış grafiği büyük tuvalde yeniden çizilir
$("chartBigBtn")?.addEventListener("click", (e) => {
  e.stopPropagation();
  chartBig = !chartBig;
  e.currentTarget.textContent = chartBig ? "⤢ shrink" : "⤢ expand";
  if (state.data) paint();
});
$("salesBigBtn")?.addEventListener("click", (e) => {
  e.stopPropagation();
  salesBig = !salesBig;
  e.currentTarget.textContent = salesBig ? "⤢ shrink" : "⤢ expand";
  if (state.data?.stats) drawSales(state.data.stats);
});

// katlanır bölümler: başlığa dokununca açılır/kapanır (varsayılan gizli)
document.querySelectorAll("section.fold > .chart-hd").forEach((hd) => {
  hd.style.cursor = "pointer";
  hd.title = "aç / kapat";
  hd.addEventListener("click", () => {
    const sec = hd.closest("section.fold");
    const body = sec?.querySelector(".fold-body");
    if (!sec || !body) return;
    body.hidden = !body.hidden;
    sec.classList.toggle("open", !body.hidden);
  });
});

// KPI kartları: tıklayınca mini grafik büyür
document.querySelectorAll(".cards .card").forEach((c) => {
  c.title = "mini grafiği büyütmek için tıkla";
  c.addEventListener("click", () => c.classList.toggle("big"));
});

// secnav katlanır bölüme giderse bölümü açsın
document.querySelectorAll(".secnav a").forEach((a) =>
  a.addEventListener("click", () => {
    const sec = document.getElementById(a.dataset.target || "");
    const body = sec?.classList.contains("fold") ? sec.querySelector(".fold-body") : null;
    if (sec && body && body.hidden) { body.hidden = false; sec.classList.add("open"); }
  })
);

$("back").addEventListener("click", boot);
$("back2").addEventListener("click", boot);

// --- sürekli toplayıcı durumu ------------------------------------------------
function fmtAgo(ts) {
  if (!ts) return "never run";
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ago`;
}

async function loadCollector() {
  const el = $("collector");
  try {
    const res = await chrome.runtime.sendMessage({ type: "PRICE_TRACKER_STATUS" });
    if (!res?.ok) return (el.textContent = "collector: error");
    const s = res.status || {};
    const dot = s.running ? "↻" : s.lastRun ? "●" : "○";
    const color = s.running ? "var(--warn,#f5a623)" : s.lastRun ? "var(--accent)" : "var(--dim)";
    const depo = res.storage === "supabase" ? "supabase" : "local";
    el.innerHTML = `<span style="color:${color}">${dot}</span> ${res.pool} products · ${depo} · ${
      s.lastRun ? `last run ${fmtAgo(s.lastRun)} (${s.written ?? 0} written${s.errors ? `, ${s.errors} errors` : ""})` : "waiting for first run"
    }`;
  } catch {
    el.textContent = "collector: unreachable";
  }
}

$("scanNow").addEventListener("click", async () => {
  const el = $("collector");
  el.textContent = "↻ running…";
  try {
    await chrome.runtime.sendMessage({ type: "PRICE_TRACKER_COLLECT_NOW" });
  } catch {}
  setTimeout(loadCollector, 1200);
});

setInterval(loadCollector, 15_000);
loadCollector();
boot();
