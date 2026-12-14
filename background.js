// =============================================================================
// background.js — MV3 Service Worker v2
// NOT (backend ↔ Freebuff): arayüz tasarımı Freebuff'ta; iletişim/sözleşme için bkz. ILETISIM.md
// İki görev var:
//   1) anlık köprü:  content.js → Supabase REST (CORS'suz, temiz)
//   2) SÜREKLİ TOPLAYICI: chrome.alarms ile takip listesini periyodik gezer,
//      sayfayı çeker, fiyat çıkarır, günlük tek kayıt kuralıyla yazar.
//      Sekme açık olmak zorunda değil — service worker kendi döngüsünde koşar.
// =============================================================================

// >>> SUPABASE AYARLARI — KENDİ PROJENİ YAZ <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<
const SUPABASE_URL = "https://YOUR-PROJECT-REF.supabase.co";   // Örn: https://abcxyz.supabase.co
const SUPABASE_ANON_KEY = "YOUR-ANON-PUBLIC-KEY";              // Settings > API > anon public
// >>> SON <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

const CONFIGURED = !SUPABASE_URL.includes("YOUR-PROJECT-REF") && !SUPABASE_ANON_KEY.includes("YOUR-");
const REST = `${SUPABASE_URL}/rest/v1`;
const HEADERS = {
  "Content-Type": "application/json",
  apikey: SUPABASE_ANON_KEY,
  Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
  Prefer: "return=representation,resolution=merge-duplicates",
};

// --- toplayıcı ayarları -------------------------------------------------------
const ALARM_COLLECT = "price-collector";
const COLLECT_PERIOD_MIN = 30;     // her 30 dakikada bir tur
const STALE_MS = 15 * 60_000;      // bir ürün en az 15 dakikada bir tekrar ziyaret edilir
const MAX_PER_HOST = 10;           // bir turda aynı siteden en fazla 10 sayfa (kibar scraper)
const HOST_GAP_MS = 800;           // aynı siteye ard arda istekler arası bekleme
const CONCURRENCY = 3;             // eşzamanlı sayfa çekimi
const MAX_CYCLE_ITEMS = 120;       // tek turda en fazla 120 sayfa (service worker ölmesin)
const MAX_TABS_PER_CYCLE = 5;      // bot duvarını aşmak için turda en fazla 5 gerçek sekme
const FETCH_TIMEOUT_MS = 15_000;
const MAX_BACKOFF_MS = 6 * 3600_000; // hata üstü üstelemeli gecikme tavanı: 6 saat

const today = () => new Date().toISOString().slice(0, 10);
const store = {
  get: async (k, d) => (await chrome.storage.local.get({ [k]: d }))[k],
  set: async (k, v) => chrome.storage.local.set({ [k]: v }),
  del: async (k) => chrome.storage.local.remove(k),
};

// ===========================================================================
// YEREL GEÇMİŞ — Supabase olmadan da çalışır
// Anahtar: hist:<cleanUrl> → [{ recorded_date, price }]
// ===========================================================================
const LOCAL_PREFIX = "hist:";
const LOCAL_MAX_DAYS = 400;      // ürün başına en fazla 400 gün
const LOCAL_MAX_PRODUCTS = 150;  // storage.local kotası için ürün tavanı (en eski gider)

async function localHistory(cleanUrl) {
  return (await store.get(LOCAL_PREFIX + cleanUrl, [])) || [];
}

// true dönerse kayıt gerçekten yazıldı/değişti
// Yerel geçmiş: HER GÜN en az bir nokta + gün içindeki her fiyat değişimi.
async function localWrite(cleanUrl, price, date = today(), sales = null) {
  const key = LOCAL_PREFIX + cleanUrl;
  const list = await localHistory(cleanUrl);
  const last = list[list.length - 1];
  const now = Date.now();
  let changed = false;
  const salesDiff = sales != null && (!last || last.sales !== sales);

  if (!last || Number(last.price) !== Number(price) || salesDiff) {
    // mikro-titreşim koruması: 60 sn içinde <%0.1'lik salınım yeni nokta açmaz, son noktayı günceller
    const rel = last ? Math.abs(Number(price) - Number(last.price)) / Number(last.price) : 1;
    const flutter = last && last.recorded_date === date && last.ts && (now - last.ts) < 60_000 && rel < 0.001 && !salesDiff;
    if (flutter) {
      last.price = Number(price);
      last.ts = now;
      if (sales != null) last.sales = sales;
    } else {
      list.push({ recorded_date: date, ts: now, price: Number(price), sales: sales ?? null });
    }
    changed = true;
  } else if (last.recorded_date !== date) {
    // HATA düzeltmesi: eski sürüm yalnız fiyat DEĞİŞİNCE nokta yazıyordu. Fiyatı
    // sabit kalan ürünün geçmişi 1 noktada donuyordu → grafik boş görünüyordu.
    // Artık her gün bir nokta var; fiyat değişirse gün içinde de nokta eklenir.
    list.push({ recorded_date: date, ts: now, price: Number(price), sales: sales ?? null });
    changed = true;
  }

  if (changed) {
    await store.set(key, list.slice(-LOCAL_MAX_DAYS * 4));
  }
  await touchLocalIndex(cleanUrl);
  return changed;
}

// ürün sayısını tavanda tut (en eski ziyaret edilen silinir)
async function touchLocalIndex(cleanUrl) {
  const idx = await store.get("localIndex", {});
  idx[cleanUrl] = Date.now();
  const keys = Object.keys(idx);
  if (keys.length > LOCAL_MAX_PRODUCTS) {
    keys.sort((a, b) => idx[a] - idx[b]);
    for (const k of keys.slice(0, keys.length - LOCAL_MAX_PRODUCTS)) {
      delete idx[k];
      await store.del(LOCAL_PREFIX + k);
    }
  }
  await store.set("localIndex", idx);
}

// yerel + sunucu geçmişini birleştir: yerel gün-içi noktalar korunur,
// sunucunun o günkü nihai fiyatı günün SON yerel noktasına işlenir.
function mergeHist(local, remote) {
  const out = [];
  const lastIdxByDate = new Map();
  for (const r of local || []) {
    const date = r.recorded_date || r.date;
    if (!date || !Number.isFinite(Number(r.price))) continue;
    lastIdxByDate.set(date, out.length);
    out.push({ date, price: Number(r.price), ts: r.ts ?? (r.created_at ? Date.parse(r.created_at) : null), sales: r.sales ?? null });
  }
  for (const r of remote || []) {
    const date = r.recorded_date || r.date;
    if (!date || !Number.isFinite(Number(r.price))) continue;
    if (lastIdxByDate.has(date)) {
      out[lastIdxByDate.get(date)].price = Number(r.price);
      if (r.created_at) out[lastIdxByDate.get(date)].ts = Date.parse(r.created_at);
    } else {
      lastIdxByDate.set(date, out.length);
      out.push({ date, price: Number(r.price), ts: r.ts ?? (r.created_at ? Date.parse(r.created_at) : null), sales: r.sales ?? null });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || ((a.ts || 0) - (b.ts || 0))); // gün + zaman damgası sırası
}

// ===========================================================================
// SUPABASE REST
// ===========================================================================
async function rest(path, options = {}) {
  if (!CONFIGURED) throw new Error("Supabase yapılandırılmadı: background.js içindeki SUPABASE_URL ve SUPABASE_ANON_KEY boş");
  // zaman aşımı şart: takılan istek trackProduct/collector döngüsünü sonsuza dek kilitleyebilirdi
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const res = await fetch(`${REST}${path}`, { ...options, headers: { ...HEADERS, ...(options.headers || {}) }, signal: ctrl.signal });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Supabase ${res.status}: ${body.slice(0, 300)}`);
    }
    return res.status === 204 ? null : res.json();
  } finally { clearTimeout(timer); }
}

async function upsertProduct(product) {
  // on_conflict ZORUNLU: yoksa PostgREST çakışmayı birincil anahtarda (id) arar,
  // clean_url unique ihlali 409 verir ve ürün bir daha hiç güncellenmez.
  const rows = await rest("/products?on_conflict=clean_url", {
    method: "POST",
    body: JSON.stringify([{
      clean_url: product.cleanUrl,
      title: product.title,
      currency: product.currency || "TRY",
      site: product.site || "other",
      external_id: product.externalId || null,
      image: product.image || null,
    }]),
  });
  return Array.isArray(rows) ? rows[0] : rows;
}

// Günlük tek kayıt kuralı: (product_id, recorded_date) UNIQUE → upsert
async function upsertPrice(productId, price, date = today()) {
  // on_conflict ZORUNLU: günlük tek kayıt kuralı (product_id, recorded_date) üzerinden
  const rows = await rest("/price_history?on_conflict=product_id,recorded_date", {
    method: "POST",
    body: JSON.stringify([{ product_id: productId, price, recorded_date: date }]),
  });
  return Array.isArray(rows) ? rows[0] : rows;
}

async function fetchHistory(productId, limit = 365) {
  return rest(
    `/price_history?product_id=eq.${encodeURIComponent(productId)}` +
    `&select=price,recorded_date,created_at&order=recorded_date.asc&limit=${limit}`
  );
}

// Aynı URL'e dakikada 1 istek (anlık köprü için debounce)
const recentUpserts = new Map();
const DEDUPE_MS = 60_000;

// ===========================================================================
// TAKİP LİSTESİ — kitle kaynaklı havuz
// her kayıt: { title, currency, site, externalId, image, lastPrice,
//              lastPushDate, lastPushPrice, lastAttempt, failCount, addedAt }
// ===========================================================================
async function registerTracked(p) {
  const tracked = await store.get("tracked", {});
  // aynı ürün (site+externalId) farklı takip parametreli URL ile gelirse yeni anahtar açma, eskisini güncelle
  let key = p.cleanUrl;
  if (p.site && p.externalId) {
    const found = Object.keys(tracked).find((k) => tracked[k].site === p.site && tracked[k].externalId === p.externalId);
    if (found) key = found;
  }
  const cur = tracked[key] || { addedAt: Date.now(), failCount: 0 };
  tracked[key] = {
    ...cur,
    title: p.title || cur.title,
    currency: p.currency || cur.currency || "TRY",
    site: p.site || cur.site,
    externalId: p.externalId || cur.externalId || null,
    image: p.image || cur.image || null,
    lastPrice: p.price ?? cur.lastPrice ?? null,
    salesCount: p.salesCount ?? cur.salesCount ?? null,
    // barkod/GTIN: aynı ürünü başka sitede tanımanın en güvenilir yolu
    gtin: p.gtin || cur.gtin || null,
    dead: false, // yeniden ziyaret edilirse ölü işareti kalkar
  };
  // havuz tavanı: 5.000 ürün (storage limitine takılmamak için)
  const keys = Object.keys(tracked);
  if (keys.length > 5000) {
    keys.sort((a, b) => (tracked[a].addedAt || 0) - (tracked[b].addedAt || 0));
    for (const k of keys.slice(0, keys.length - 5000)) delete tracked[k];
  }
  await store.set("tracked", tracked);
}

async function pushStatus(patch) {
  const s = await store.get("collectorStatus", {});
  await store.set("collectorStatus", { ...s, ...patch, updatedAt: Date.now() });
}

// --- anlık köprü: içerik script'inden gelen kayıt ----------------------------
async function trackProduct(product) {
  const now = Date.now();
  const deduped = now - (recentUpserts.get(product.cleanUrl) || 0) < DEDUPE_MS;

  // 1) HER ZAMAN yerel yaz: Supabase ayarlanmasa da geçmiş birikir
  await localWrite(product.cleanUrl, product.price, today(), product.salesCount ?? null);
  await registerTracked(product);

  let remote = [];
  let productId = null;
  let supabaseReady = false;

  // 2) Supabase ayarlıysa aynası (hata olsa bile yerel veri durur)
  if (CONFIGURED && !deduped) {
    recentUpserts.set(product.cleanUrl, now);
    try {
      const row = await upsertProduct(product);
      if (!row?.id) throw new Error("product upsert boş döndü");
      productId = row.id;
      const hist = await fetchHistory(row.id, 30);
      const todayRec = hist.find((h) => h.recorded_date === today());
      if (!todayRec || Number(todayRec.price) !== Number(product.price)) {
        await upsertPrice(row.id, product.price);
      }
      remote = await fetchHistory(row.id);
      supabaseReady = true;
    } catch (e) {
      await pushStatus({ lastBridgeError: String(e.message || e).slice(0, 200) });
      console.warn("[PriceTrack] supabase atlandı:", e.message || e);
    }
  }

  const history = mergeHist(await localHistory(product.cleanUrl), remote);
  return { ok: true, productId, history, deduped, storage: supabaseReady ? "supabase" : "local" };
}

// ===========================================================================
// SÜREKLİ TOPLAYICI — sayfa çek + fiyat çıkar + yaz
// ===========================================================================

// HTML'den fiyat çıkarma: aynı 3 katman, DOM'suz sürüm
// "1.240 satıldı" / "10K+ bought" → kümülatif satış sayısı (content.js ile aynı mantık)
function parseSalesCount(text) {
  if (!text) return null;
  const m = String(text).match(/(\d[\d.,]*)\s*([KMB])?\+?\s*(?:satıldı|bought|adet satıldı)/i);
  if (!m) return null;
  const suf = (m[2] || "").toUpperCase();
  let v;
  if (suf) v = parseFloat(m[1].replace(",", "."));
  else if (/^\d{1,3}([.,]\d{3})+$/.test(m[1])) v = parseFloat(m[1].replace(/[.,]/g, ""));
  else v = parseFloat(m[1].replace(",", "."));
  if (!Number.isFinite(v) || v <= 0) return null;
  const mult = suf === "M" ? 1e6 : (suf === "K" || suf === "B") ? 1e3 : 1;
  return Math.round(v * mult) || null;
}

function parsePrice(raw) {
  if (raw == null) return null;
  let s = String(raw).replace(/[^\d.,]/g, "");
  if (!s) return null;
  const lc = s.lastIndexOf(","), ld = s.lastIndexOf(".");
  if (lc > -1 && ld > -1) s = lc > ld ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (lc > -1) s = s.length - lc - 1 === 3 && s.replace(/,/g, "").length <= 6 ? s.replace(/,/g, "") : s.replace(",", ".");
  else if (ld > -1) {
    // tek nokta binlik grupları (content.js ile parite): 1.199 → 1299 değil 1199
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
    else if (s.length - ld - 1 === 3 && ld <= 3) s = s.replace(".", "");
  }
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

const stripTags = (h) => h.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

function walkJson(node, out) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) return node.forEach((n) => walkJson(n, out));
  if (node["@type"] === "Product" || (Array.isArray(node["@type"]) && node["@type"].includes("Product"))) out.push(node);
  if (node["@graph"]) walkJson(node["@graph"], out);
  Object.values(node).forEach((v) => { if (v && typeof v === "object") walkJson(v, out); });
}

function extractFromHtml(html, url) {
  const salesCount = parseSalesCount(stripTags(html).slice(0, 80000));
  // Katman 1: JSON-LD
  const ldMatches = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const m of ldMatches) {
    let data;
    try { data = JSON.parse(m[1]); } catch { continue; }
    const products = [];
    walkJson(data, products);
    for (const p of products) {
      const offers = Array.isArray(p.offers) ? p.offers[0] : p.offers;
      const price = parsePrice(offers?.price) ?? parsePrice(offers?.lowPrice) ?? parsePrice(p.price);
      if (!p.name || !price) continue;
      const agg = p.aggregateRating || {};
      const seller = offers?.seller || p.seller || {};
      const reviews = Array.isArray(p.review) ? p.review.slice(0, 6).map((rv) => ({
        author: (typeof rv.author === "string" ? rv.author : rv.author?.name) || "Anonymous",
        rating: parseFloat(String(rv.reviewRating?.ratingValue ?? "").replace(",", ".")) || null,
        text: String(rv.reviewBody || "").slice(0, 300),
        date: rv.datePublished || null,
      })).filter((rv) => rv.text) : [];
      return {
        layer: "json-ld", title: String(p.name).slice(0, 300), price,
        currency: offers?.priceCurrency || "TRY",
        image: typeof p.image === "string" ? p.image : Array.isArray(p.image) ? p.image[0] : null,
        externalId: p.sku || p.productID || null,
        ratingValue: parseFloat(String(agg.ratingValue ?? "").replace(",", ".")) || null,
        reviewCount: parseInt(String(agg.reviewCount ?? "").replace(/[^\d]/g, ""), 10) || null,
        sellerName: (typeof seller === "string" ? seller : seller?.name) || null,
        salesCount,
        reviews,
      };
    }
  }
  // Katman 2: meta etiketleri
  const meta = (re) => {
    const m = html.match(re);
    return m ? m[1] : null;
  };
  const metaPrice = parsePrice(
    meta(/<meta[^>]+property=["']product:price:amount["'][^>]+content=["']([^"']+)["']/i) ||
    meta(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']product:price:amount["']/i) ||
    meta(/<meta[^>]+property=["']og:price:amount["'][^>]+content=["']([^"']+)["']/i) ||
    meta(/<meta[^>]+name=["']twitter:data1["'][^>]+content=["']([^"']+)["']/i)
  );
  if (metaPrice) {
    const ogTitle = meta(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
                    meta(/<title[^>]*>([^<]+)<\/title>/i);
    return {
      layer: "open-graph",
      title: (ogTitle || "Product").replace(/\s+[|–\-]\s+.*$/, "").slice(0, 300),
      price: metaPrice,
      currency: (meta(/<meta[^>]+property=["']product:price:currency["'][^>]+content=["']([^"']+)["']/i) || "TRY").toUpperCase(),
      image: meta(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i),
      externalId: null,
      salesCount,
    };
  }
  // Katman 3: yaygın fiyat kalıpları (server-side DOM yok — regex yedeği)
  const patterns = [
    // site-özel tam fiyat desenleri ÖNCE (parça fiyata düşme tuzağı: collector kanıtı)
    /class=["'][^"']*a-offscreen[^"']*["'][^>]*>([^<]+)</i,
    /class=["'][^"']*prc-dsc[^"']*["'][^>]*>([^<]+)</i,
    /data-test-id=["']price-current-price["'][^>]*>([^<]+)</i,
    /"price"\s*:\s*"?(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2})?)"?/i,
    /"lowPrice"\s*:\s*"?(\d+(?:[.,]\d{2})?)"?/i,
    /itemprop=["']price["'][^>]*content=["']([^"']+)["']/i,
    /class=["'][^"']*(?:price|fiyat)[^"']*["'][^>]*>\s*(?:₺|\$|€|£|TL)?\s*([\d.,]+)/i,
  ];
  for (const re of patterns) {
    const price = parsePrice(html.match(re)?.[1]);
    if (price) {
      const ogTitle = meta(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
                      meta(/<title[^>]*>([^<]+)<\/title>/i);
      return {
        layer: "html-pattern",
        title: (ogTitle || new URL(url).pathname.split("/").pop() || "Product").replace(/\s+[|–\-]\s+.*$/, "").slice(0, 300),
        price,
        currency: (meta(/<meta[^>]+property=["'](?:product|og):price:currency["'][^>]+content=["']([^"']+)["']/i) || "TRY").toUpperCase(),
        image: meta(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i),
        externalId: null,
        salesCount,
      };
    }
  }
  return null;
}

async function fetchPage(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      redirect: "follow",
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "tr-TR,tr;q=0.9,en;q=0.6",
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(t);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let tabsUsed = 0;                  // bu turda kaç gerçek sekme açıldı

// content.js'in izole dünyasından veriyi oku (aynı uzantı = aynı dünya)
async function readFromTab(tabId) {
  try {
    const res = await chrome.tabs.sendMessage(tabId, { type: "PRICE_TRACKER_GET_DATA" });
    if (res?.data?.product?.price) return res.data;
  } catch { /* content script henüz yok */ }
  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => window.__PRICE_TRACKER_DATA__ || null,
    });
    if (result?.product?.price) return result;
  } catch { /* sayfa izin vermedi */ }
  return null;
}

// Gerçek sekmede oku: Trendyol/Hepsiburada bot duvarı fetch'e 403 verir,
// ama gerçek tarayıcı isteği geçer. Sekme arkada açılır, iş bitince kapanır.
async function readInTab(url) {
  let tab = null;
  try {
    tab = await chrome.tabs.create({ url, active: false });
    for (let i = 0; i < 25; i++) {          // en fazla ~10 sn (content.js geç yüklenebilir)
      await sleep(400);
      const data = await readFromTab(tab.id);
      if (data?.product?.price) return data.product;
    }
    return null;
  } finally {
    if (tab?.id) { try { await chrome.tabs.remove(tab.id); } catch {} }
  }
}

// Fiyatı iki yoldan okumayı dener: önce ucuz fetch, olmazsa gerçek sekme.
async function readPrice(cleanUrl) {
  try {
    const html = await fetchPage(cleanUrl);
    const found = extractFromHtml(html, cleanUrl);
    if (found?.price) return found;          // bot duvarı yok → sekme açmaya gerek yok
  } catch { /* 403 / zaman aşımı → sekmeye geç */ }

  if (tabsUsed >= MAX_TABS_PER_CYCLE) throw new Error("tur sekme tavanı doldu, sonraki turda denenir");
  tabsUsed++;
  const p = await readInTab(cleanUrl);
  if (!p?.price) throw new Error("fiyat çıkarılamadı (fetch + sekme denendi)");
  return p;
}

// tek bir takip kaydını tazele
async function refreshTracked(cleanUrl, entry) {
  const found = await readPrice(cleanUrl);

  const product = {
    cleanUrl,
    title: found.title || entry.title,
    currency: found.currency || entry.currency,
    site: entry.site,
    externalId: entry.externalId,
    image: found.image || entry.image,
    price: found.price,
    salesCount: found.salesCount ?? entry.salesCount ?? null,
  };

  // yerel geçmiş her zaman yazılır (Supabase olmadan da geçmiş büyür)
  let wrote = await localWrite(cleanUrl, found.price, today(), found.salesCount ?? null);

  if (CONFIGURED) {
    try {
      const row = await upsertProduct(product);
      if (!row?.id) throw new Error("product upsert boş döndü");
      const hist = await fetchHistory(row.id, 30);
      const todayRec = hist.find((h) => h.recorded_date === today());
      if (!todayRec) {
        await upsertPrice(row.id, found.price);
        wrote = true;
      } else if (Number(todayRec.price) !== Number(found.price)) {
        await upsertPrice(row.id, found.price); // aynı gün fiyat değişti → güncelle
        wrote = true;
      }
    } catch (e) {
      console.warn("[PriceTrack] collection: supabase skipped:", e.message || e);
    }
  }

  // fiyat düşüşü bildirimi: yeni kayıt yazıldıysa ve eski fiyattan düşükse haber ver
  if (wrote && entry.lastPrice && found.price < entry.lastPrice && chrome.notifications) {
    try {
      chrome.notifications.create(`price-drop-${cleanUrl}`, {
        type: "basic",
        iconUrl: chrome.runtime.getURL("icons/icon128.png"),
        title: "Price drop",
        message: `${product.title}: ${entry.lastPrice} → ${found.price} ${product.currency || ""}`,
        priority: 1,
      });
    } catch { /* bildirim kritik değil */ }
  }

  return { wrote, price: found.price, title: product.title };
}

// bir toplama turu
const hostOf = (url) => { try { return new URL(url).hostname; } catch { return "?"; } };

// aynı siteye istekleri sıraya sok (kibar scraper): aynı host'a eşzamanlı yüklenme
const hostChain = {};
function hostGate(host) {
  if (!host || host === "?") return Promise.resolve();
  const prev = hostChain[host] || Promise.resolve();
  const next = prev.then(() => new Promise((r) => setTimeout(r, HOST_GAP_MS)));
  hostChain[host] = next.catch(() => {});
  return next;
}

let cycleRunning = false;   // iki tur üst üste binmesin (alarm + manuel tetik)

// Arama/listeleme yolu mu? (ürün kaydı değil — collector + benzer aramasında elenir)
function isSearchUrl(u) {
  try {
    const seg = new URL(u).pathname.split("/").filter(Boolean)[0] || "";
    return ["sr", "ara", "arama", "s", "search"].includes(seg);
  } catch { return false; }
}

async function collectCycle() {
  if (cycleRunning) return;
  cycleRunning = true;
  tabsUsed = 0;
  const started = Date.now();
  try {
    const tracked = await store.get("tracked", {});
    const entries = Object.entries(tracked);
    if (!entries.length) {
      await pushStatus({ lastRun: started, checked: 0, written: 0, errors: 0, pool: 0, note: "havuz boş — bir ürün sayfası aç" });
      return;
    }

    // sıraya al: bayat olan önce, hata üstü üstelemeli gecikme uygula
    const now = Date.now();
    const due = entries
      .map(([url, e]) => ({ url, e }))
      .filter(({ url, e }) => {
        if (e.dead || isSearchUrl(url)) return false; // ölü/arama kaydı collector turuna girmez (geçmişi havuzda kalır)
        const backoff = Math.min(STALE_MS * Math.pow(2, e.failCount || 0), MAX_BACKOFF_MS);
        return now - (e.lastAttempt || 0) >= backoff;
      })
      .sort((a, b) => (a.e.lastAttempt || 0) - (b.e.lastAttempt || 0));

    // site başına turda en fazla MAX_PER_HOST sayfa. Elenen kayıtlar sonraki turda
    // listenin başında olur (en eski denenen önce) → kendi kendine sıra gelir.
    const hostCount = {};
    const queue = [];
    for (const item of due) {
      if (queue.length >= MAX_CYCLE_ITEMS) break;
      const host = hostOf(item.url);
      const c = hostCount[host] || 0;
      if (c >= MAX_PER_HOST) continue;
      hostCount[host] = c + 1;
      queue.push({ ...item, host });
    }

    let written = 0, errors = 0, checked = 0;
    let cursor = 0;

    async function worker() {
      while (cursor < queue.length) {
        const { url, e, host } = queue[cursor++];
        checked++;
        tracked[url] = { ...(tracked[url] || e), lastAttempt: Date.now() };
        try {
          await hostGate(host);
          const r = await refreshTracked(url, e);
          tracked[url].failCount = 0;
          tracked[url].dead = false;
          tracked[url].lastError = null;
          tracked[url].lastPrice = r.price;
          if (r.wrote) written++;
        } catch (err) {
          tracked[url].failCount = (e.failCount || 0) + 1;
          if (tracked[url].failCount >= 4) tracked[url].dead = true; // ~5.5 saatlik üst üste başarısızlıkta collector turlarından düş (kayıt havuzda kalır)
          tracked[url].lastError = String(err.message || err).slice(0, 200);
          errors++;
        }
        // her 5 kayıtta bir storage yaz (crash'e karşı dayanıklılık)
        if (checked % 5 === 0) await store.set("tracked", tracked);
      }
    }

    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
    await store.set("tracked", tracked);

    await pushStatus({
      lastRun: started,
      durationMs: Date.now() - started,
      checked, written, errors,
      pool: entries.length,
      due: due.length,
    });

    console.log(`[PriceTrack] collection run: ${checked} checked, ${written} written, ${errors} errors`);
  } finally {
    cycleRunning = false;
  }
}

// ===========================================================================
// ALARM DÖNGÜSÜ — kurulumda ve tarayıcı açılışında başlar
// ===========================================================================
// DİKKAT: her uyanışta create() çağırmak alarmı sıfırlar → toplayıcı hiç çalışmaz.
// Sadece alarm yoksa kur.
function ensureAlarm() {
  chrome.alarms.get(ALARM_COLLECT, (a) => {
    if (chrome.runtime.lastError || !a) {
      chrome.alarms.create(ALARM_COLLECT, { periodInMinutes: COLLECT_PERIOD_MIN, delayInMinutes: 0.5 });
    }
  });
}
chrome.runtime.onInstalled.addListener(() => { ensureAlarm(); pushStatus({ installedAt: Date.now() }); });
chrome.runtime.onStartup?.addListener(ensureAlarm);
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === ALARM_COLLECT) collectCycle().catch((e) => pushStatus({ lastError: String(e.message || e) }));
});

// manuel tetik (paneldeki "şimdi tara" butonu için)
async function collectNow() {
  await pushStatus({ running: true });
  try {
    await collectCycle();
  } finally {
    await pushStatus({ running: false });
  }
}

// ===========================================================================
// MESAJ KÖPRÜSÜ
// ===========================================================================
// --- benzer ürün arama: başlık tokenları Jaccard benzerliği (yerel havuz + Supabase) -
function titleTokens(title) {
  return new Set(String(title || "").toLocaleLowerCase("tr-TR").replace(/[^a-z0-9çğıöşü\s]/gi, " ").split(/\s+/).filter((w) => w.length >= 3));
}
function titleSimilarity(a, b) {
  const A = titleTokens(a), B = titleTokens(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  return inter / new Set([...A, ...B]).size;
}
// URL → site kodu (content.js'teki siteOf ile aynı liste)
function siteOfHost(host) {
  const h = String(host || "").replace(/^www\./, "");
  if (/trendyol\.com$/.test(h)) return "trendyol";
  if (/hepsiburada\.com$/.test(h)) return "hepsiburada";
  if (/amazon\./.test(h)) return "amazon";
  if (/n11\.com$/.test(h)) return "n11";
  if (/zara\.com$/.test(h)) return "zara";
  if (/myshopify\.com$/.test(h)) return "shopify";
  if (/^(127\.0\.0\.1|localhost)$/.test(h)) return "demo";
  return "other";
}
const siteOfUrl = (url) => { try { return siteOfHost(new URL(url).hostname); } catch { return "other"; } };

// AYNI ÜRÜN, BAŞKA SİTE: havuzdaki benzer başlıklı ürünlerin KENDİ geçmişini döndürür.
// Böylece panel ana grafikte her sitenin çizgisini ayrı ayrı gösterir.
async function crossSites(title, cleanUrl, limit = 4, gtin = null) {
  const tracked = await store.get("tracked", {});
  const ownSite = cleanUrl ? siteOfUrl(cleanUrl) : "other";
  const out = [];
  for (const [url, e] of Object.entries(tracked)) {
    if (url === cleanUrl || !e.title || isSearchUrl(url)) continue;
    const site = siteOfUrl(url) || e.site || "other";
    const sameSite = ownSite !== "other" && site === ownSite;
    // 1) Barkod aynıysa ürün aynıdır — başlık hiç benzemese de eşleşir.
    // 2) Barkod yoksa başlık kelimelerine bak.
    //    Aynı sitedeki başka İLAN (başka satıcı) 0,7 benzerlik ister: renk/beden varyantı
    //    karışmasın. Farklı sitede 0,5 yeter (iki site ürünü farklı adlandırır).
    const sameGtin = !!(gtin && e.gtin && String(gtin) === String(e.gtin));
    const score = sameGtin ? 1 : titleSimilarity(title, e.title);
    if (!sameGtin && score < (sameSite ? 0.7 : 0.5)) continue;
    const hist = mergeHist(await localHistory(url), []);
    if (!hist.length) continue;
    out.push({
      site,
      cleanUrl: url,
      title: e.title,
      currency: e.currency || "TRY",
      lastPrice: e.lastPrice ?? hist[hist.length - 1]?.price ?? null,
      score: Math.round(score * 100) / 100,
      match: sameGtin ? "gtin" : "title",   // arayüz "neden eşleşti" yazabilsin
      sameSite,                              // aynı sitenin başka ilanı mı?
      gtin: e.gtin || null,
      history: hist.slice(-365),
      historyCount: hist.length,
    });
  }
  out.sort((a, b) => b.score - a.score || b.historyCount - a.historyCount);
  return out.slice(0, limit);
}

async function searchSimilar(title, excludeUrl) {
  const items = [];
  const tracked = await store.get("tracked", {});
  for (const [url, e] of Object.entries(tracked)) {
    if (url === excludeUrl || !e.title || isSearchUrl(url)) continue;
    const score = titleSimilarity(title, e.title);
    if (score >= 0.45) {
      const histAll = await localHistory(url);
      const history = histAll.slice(-6).map((h) => ({ date: h.recorded_date || h.date, price: Number(h.price), ts: h.ts ?? null }));
      items.push({ title: e.title, site: e.site || "other", cleanUrl: url, lastPrice: e.lastPrice ?? null, currency: e.currency || "TRY", score: Math.round(score * 100) / 100, kaynak: "yerel havuz", history, historyCount: histAll.length });
    }
  }
  if (CONFIGURED) {
    try {
      const first = [...titleTokens(title)][0];
      if (first) {
        const rows = await rest(`/products?select=id,title,clean_url,site,currency&title=ilike.*${encodeURIComponent(first)}*&limit=20`);
        for (const r of rows || []) {
          if (r.clean_url === excludeUrl || items.some((i) => i.cleanUrl === r.clean_url)) continue;
          const score = titleSimilarity(title, r.title);
          if (score >= 0.45) {
            let history = [];
            try {
              const h = await fetchHistory(r.id, 30);
              history = (h || []).slice(-6).map((x) => ({ date: x.recorded_date || x.date, price: Number(x.price), ts: x.ts ?? (x.created_at ? Date.parse(x.created_at) : null) }));
            } catch {}
            items.push({ title: r.title, site: r.site || "other", cleanUrl: r.clean_url, productId: r.id, lastPrice: history.length ? history[history.length - 1].price : null, currency: r.currency || "TRY", score: Math.round(score * 100) / 100, kaynak: "supabase", history, historyCount: history.length });
          }
        }
      }
    } catch { /* sunucu tarafı opsiyonel; yerel havuz yeter */ }
  }
  items.sort((a, b) => b.score - a.score);
  return items.slice(0, 8);
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const async = (fn) => { fn().then(sendResponse).catch((e) => sendResponse({ ok: false, error: String(e.message || e) })); return true; };

  switch (msg?.type) {
    case "PRICE_TRACKER_TRACK":
      return async(() => trackProduct(msg.payload));
    case "PRICE_TRACKER_HISTORY":
      return async(async () => {
        // cleanUrl verilirse yerel geçmiş + (varsa) sunucudaki aynı ürünün geçmişi birleşir
        if (msg.cleanUrl) {
          let remote = [];
          if (CONFIGURED) {
            try {
              const rows = await rest(`/products?select=id&clean_url=eq.${encodeURIComponent(msg.cleanUrl)}&limit=1`);
              if (rows?.[0]?.id) remote = await fetchHistory(rows[0].id, msg.limit || 365);
            } catch { /* sunucu tarafı opsiyonel; yerel geçmiş yeter */ }
          }
          const merged = mergeHist(await localHistory(msg.cleanUrl), remote);
          const lim = Math.min(Math.max(parseInt(msg.limit || 365, 10) || 365, 1), 3650);
          return { ok: true, history: merged.slice(-lim) };
        }
        const remote = await fetchHistory(msg.productId, msg.limit);
        // productId dalında da yerel noktalar kaybolmasın: clean_url üzerinden yereli de birleştir
        let local = [];
        if (msg.cleanUrl) {
          local = await localHistory(msg.cleanUrl);
        } else {
          try {
            const rows = await rest(`/products?select=clean_url&id=eq.${encodeURIComponent(msg.productId)}&limit=1`);
            if (rows?.[0]?.clean_url) local = await localHistory(rows[0].clean_url);
          } catch { /* yerel tarafı opsiyonel */ }
        }
        const merged2 = mergeHist(local, remote);
        const lim2 = Math.min(Math.max(parseInt(msg.limit || 365, 10) || 365, 1), 3650);
        return { ok: true, history: merged2.slice(-lim2) };
      });
    case "PRICE_TRACKER_REGISTER":           // sayfayı havuza ekle (toplayıcı gezsin)
      return async(async () => { await registerTracked(msg.payload); return { ok: true }; });
    case "PRICE_TRACKER_STATUS":
      return async(async () => ({
        ok: true,
        status: await store.get("collectorStatus", {}),
        pool: Object.keys(await store.get("tracked", {})).length,
        storage: CONFIGURED ? "supabase" : "local",
      }));
    case "PRICE_TRACKER_COLLECT_NOW":
      return async(async () => { await collectNow(); return { ok: true, status: await store.get("collectorStatus", {}) }; });
    case "PRICE_TRACKER_POOL":
      return async(async () => {
        const t = await store.get("tracked", {});
        return { ok: true, items: Object.entries(t).map(([url, e]) => ({ url, ...e })) };
      });
    case "PRICE_TRACKER_SIMILAR":        // aynı ürün başka sitede/havuzda var mı?
      return async(async () => ({ ok: true, items: await searchSimilar(msg.title || "", msg.excludeUrl || null) }));
    case "PRICE_TRACKER_GROUP":          // aynı ürünün BAŞKA SİTELERDEKİ kendi geçmişi
      return async(async () => ({ ok: true, items: await crossSites(msg.title || "", msg.cleanUrl || null, 8, msg.gtin || null) }));
    case "PING":
      sendResponse({ ok: true, configured: !SUPABASE_URL.includes("YOUR-PROJECT-REF") });
      return false;
    default:
      return false;
  }
});

ensureAlarm();
console.log("[PriceTrack] background ready — continuous collector on", {
  periodMin: COLLECT_PERIOD_MIN,
  supabaseConfigured: !SUPABASE_URL.includes("YOUR-PROJECT-REF"),
});
