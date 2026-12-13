// =============================================================================
// content.js — 3 katmanlı evrensel fiyat okuyucu + SPA dinleyici + veri yöneticisi
// Arayüz YOK. Tüm çıktı window.__PRICE_TRACKER_DATA__ ve CustomEvent("PriceTrackerReady")
// NOT (backend ↔ Freebuff): arayüz tasarımı Freebuff'ta; iletişim/sözleşme için bkz. ILETISIM.md
// =============================================================================

(() => {
  "use strict";
  const NS = "[FiyatTakip]";
  const state = {
    lastUrl: location.href,
    product: null,   // son çıkarılan ürün
    stats: null,     // son hesaplanan istatistik
    trust: null,     // güven skoru + sinyaller
    history: [],
    busy: false,
    lastSig: "",     // son yayınlanan ürünün imzası (gereksiz yeniden çalışmayı keser)
  };

  // ===========================================================================
  // YARDIMCILAR
  // ===========================================================================

  // "1.299,90 TL" / "$1,299.90" / "€1.299,90" → 1299.90
  function parsePrice(raw) {
    if (raw == null) return null;
    let s = String(raw).trim();
    if (!s) return null;
    s = s.replace(/[^\d.,]/g, "");           // para birimi sembollerini at
    if (!s) return null;
    const lastComma = s.lastIndexOf(",");
    const lastDot = s.lastIndexOf(".");
    if (lastComma > -1 && lastDot > -1) {
      // hangisi ondalık ayracı? en son görünen kazanır
      if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", ".");
      else s = s.replace(/,/g, "");
    } else if (lastComma > -1) {
      const tail = s.length - lastComma - 1;
      s = tail === 3 && s.replace(/,/g, "").length <= 3 + 3
        ? s.replace(/,/g, "")                // 1,299 → binlik
        : s.replace(",", ".");               // 12,90 → ondalık
    } else if (lastDot > -1) {
      // tek nokta: TR binlik grupları (1.299 / 1.299.900) ondalık sanılmasın
      if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
      else if (s.length - lastDot - 1 === 3 && lastDot <= 3) s = s.replace(".", "");
    }
    const n = Number(s);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  function detectCurrency(text = "") {
    if (/₺|\bTL\b|\bTRY\b/i.test(text)) return "TRY";
    if (/\$|USD\b/i.test(text)) return "USD";
    if (/€|EUR\b/i.test(text)) return "EUR";
    if (/£|GBP\b/i.test(text)) return "GBP";
    return "TRY";
  }

  function txt(el) {
    return (el?.textContent || "").replace(/\s+/g, " ").trim();
  }

  // ===========================================================================
  // KATMAN 1 — JSON-LD (Schema.org Product)
  // ===========================================================================
  function fromJsonLd() {
    const scripts = [...document.querySelectorAll('script[type="application/ld+json"]')];
    // ProductGroup seviyesindeki aggregateRating/review + bağımsız Review dizileri
    // (Trendyol ProductGroup'ta, Hepsiburada ayrı script'te veriyor — canlı teşhis)
    let poolAgg = null;
    const poolReviews = [];
    const collectMeta = (node) => {
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) return node.forEach(collectMeta);
      if (node["@type"] === "Review" && poolReviews.length < 6) {
        const text = String(node.reviewBody || "").slice(0, 300);
        if (text) poolReviews.push({
          author: (typeof node.author === "string" ? node.author : node.author?.name) || "Anonim",
          rating: parseFloat(String(node.reviewRating?.ratingValue ?? "").replace(",", ".")) || null,
          text,
          date: node.datePublished || null,
          source: "json-ld",
        });
      }
      if (!poolAgg && node.aggregateRating) poolAgg = node.aggregateRating;
      Object.values(node).forEach((v) => { if (v && typeof v === "object") collectMeta(v); });
    };
    for (const s of scripts) { try { collectMeta(JSON.parse(s.textContent)); } catch {} }
    for (const s of scripts) {
      let data;
      try { data = JSON.parse(s.textContent); } catch { continue; }
      const candidates = [];
      const walk = (node) => {
        if (!node || typeof node !== "object") return;
        if (Array.isArray(node)) return node.forEach(walk);
        if (node["@type"] === "Product" || (Array.isArray(node["@type"]) && node["@type"].includes("Product"))) {
          candidates.push(node);
        }
        if (node["@graph"]) walk(node["@graph"]);
        Object.values(node).forEach((v) => { if (v && typeof v === "object") walk(v); });
      };
      walk(data);
      for (const p of candidates) {
        const offers = Array.isArray(p.offers) ? p.offers[0] : p.offers;
        const price =
          parsePrice(offers?.price) ??
          parsePrice(offers?.lowPrice) ??
          parsePrice(offers?.highPrice) ??
          parsePrice(p.price);
        if (!p.name || !price) continue;
        const reviews = Array.isArray(p.review) ? p.review.slice(0, 6).map((rv) => ({
          author: (typeof rv.author === "string" ? rv.author : rv.author?.name) || "Anonim",
          rating: parseFloat(String(rv.reviewRating?.ratingValue ?? "").replace(",", ".")) || null,
          text: String(rv.reviewBody || "").slice(0, 300),
          date: rv.datePublished || null,
          source: "json-ld",   // metin sayfanın kendi verisinden geldi, uydurulmadı
        })).filter((rv) => rv.text) : [];
        const agg = p.aggregateRating || {};
        const seller = offers?.seller || p.seller || {};
        return {
          layer: "json-ld",
          title: String(p.name),
          price,
          currency: offers?.priceCurrency || detectCurrency(p.name),
          image: typeof p.image === "string" ? p.image : (Array.isArray(p.image) ? p.image[0] : null),
          externalId: p.sku || p.productID || null,
          // Barkod/GTIN: aynı ürünü başka sitede tanımanın en güvenilir yolu.
          // Başlık eşleşmesi zayıf kalır (iki site ürünü farklı adlandırabilir).
          gtin: String(p.gtin13 || p.gtin14 || p.gtin12 || p.gtin8 || p.gtin || p.mpn || "").replace(/\D/g, "") || null,
          ratingValue: parseFloat(String(agg.ratingValue ?? poolAgg?.ratingValue ?? "").replace(",", ".")) || null,
          reviewCount: parsePrice(agg.reviewCount ?? poolAgg?.reviewCount),
          sellerName: (typeof seller === "string" ? seller : seller?.name) || null,
          reviews: reviews.length ? reviews : poolReviews,
        };
      }
    }
    return null;
  }

  // ===========================================================================
  // KATMAN 2 — OpenGraph / Meta etiketleri
  // ===========================================================================
  function fromMeta() {
    const pick = (...sels) => {
      for (const sel of sels) {
        const el = document.querySelector(sel);
        const v = el?.getAttribute("content") || el?.getAttribute("value");
        if (v) return v;
      }
      return null;
    };
    const priceRaw = pick(
      'meta[property="product:price:amount"]',
      'meta[property="og:price:amount"]',
      'meta[name="twitter:data1"]',
      'meta[property="price:amount"]',
      'meta[itemprop="price"]'
    );
    const price = parsePrice(priceRaw);
    const title = pick('meta[property="og:title"]', 'meta[name="twitter:title"]', "title");
    if (!price || !title) return null;
    return {
      layer: "open-graph",
      title: title.replace(/\s+[|–\-]\s+.*$/, "").trim(), // "Ürün - Site" kalıbını temizle
      price,
      currency: pick('meta[property="product:price:currency"]', 'meta[property="og:price:currency"]') || detectCurrency(priceRaw || ""),
      image: pick('meta[property="og:image"]'),
      externalId: null,
      ratingValue: parseFloat(String(pick('meta[itemprop="ratingValue"]') || "").replace(",", ".")) || null,
      reviewCount: parsePrice(pick('meta[itemprop="reviewCount"]')),
      sellerName: null,
    };
  }

  // ===========================================================================
  // KATMAN 3 — Akıllı DOM sezgisel tarama (Türkiye & global yaygın seçiciler)
  // ===========================================================================
  const PRICE_SELECTORS = [
    // Trendyol
    ".prc-dsc", ".prc-box", '[data-test-id="price-current-price"]',
    // Hepsiburada
    '[data-test-id="price-current-price"]', '[data-test-id="product-price"]', ".price",
    // Amazon
    "#corePrice_feature_div .a-offscreen", ".a-offscreen", ".a-price-whole", "#priceblock_ourprice", "#priceblock_dealprice",
    // N11
    ".newPrice", '[data-test-id="product-price"]',
    // Zara / genik perakende
    ".price-sales", ".money-price__amount",
    // Shopify tabanlı mağazalar
    ".product__price", ".price-item--sale", ".price-item--regular", 'span[data-price]',
    // Evrensel yedekler
    '[itemprop="price"]', '[data-price]', ".current-price", "#price", ".product-price",
  ];

  function fromDom() {
    for (const sel of PRICE_SELECTORS) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const raw = el.getAttribute("content") || el.getAttribute("data-price") || el.textContent;
      const price = parsePrice(raw);
      if (price && price > 0) {
        let title = "";
        for (const tsel of ['#productTitle', '[data-automation-id="product-title"]', 'h1[data-test-id="title"]', 'h1[itemprop="name"]', 'h1']) {
          const tt = document.querySelector(tsel)?.textContent?.trim();
          if (tt) { title = tt; break; }
        }
        title = title || document.title;
        return {
          layer: "dom-heuristic",
          title: title.replace(/\s+[|–\-]\s+.*$/, "").trim() || document.title,
          price,
          currency: detectCurrency(raw || ""),
          image: document.querySelector('meta[property="og:image"]')?.content ||
                 document.querySelector('img[itemprop="image"], .product-image img, #landingImage')?.src ||
                 null,
          externalId: null,
        };
      }
    }
    return null;
  }

  // ===========================================================================
  // GÜVEN SİNYALLERİ — müşteri memnuniyeti + satıcı/ilan dikkat işaretleri
  // Sayfada görünen veriyle çalışır (puan, yorum sayısı, satıcı). Bu bir
  // "kesin sahtecilik" hükmü DEĞİLDİR; şeffaf, ağırlıklı bir dikkat özetidir.
  // ===========================================================================
  // "1.240 satıldı" / "10K+ bought" / "2,5B satıldı" → kümülatif satış sayısı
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

  function parseCount(text) {
    if (!text) return null;
    const cleaned = String(text).replace(/(\d)\.(\d{3})\b/g, "$1$2"); // 1.024 → 1024
    const m = cleaned.replace(/,/g, "").match(/\d+/);
    const n = m ? parseInt(m[0], 10) : NaN;
    return Number.isFinite(n) ? n : null;
  }

  function parseRating(text) {
    if (!text) return null;
    const m = String(text).replace(",", ".").match(/\d+(?:\.\d+)?/);
    const v = m ? parseFloat(m[0]) : NaN;
    return v > 0 && v <= 5 ? Math.round(v * 10) / 10 : null;
  }

  const RATING_SELECTORS = [
    '[itemprop="ratingValue"]', ".reviews-summary-average-rating", '[class*="reviews-summary-average"]',
    ".a-icon-alt", '[class*="rating-score"]',
    '[class*="rvw-score"]', '[data-test-id*="rating"]', '[class*="review-rating"]',
  ];
  const REVIEW_COUNT_SELECTORS = [
    '[itemprop="reviewCount"]', "#acrCustomerReviewText", '[data-testid="review-info-link"]',
    '[class*="reviews-summary-reviews"]', '[class*="review-count"]',
    '[class*="rvw-count"]', '[data-test-id*="review"]',
  ];
  const SELLER_SELECTORS = [
    '[data-test-id*="seller"]', '[data-test-id*="merchant"]', "#sellerProfileTriggerId",
    "#merchant-info a", '[class*="seller-name"]', '[class*="merchant-name"]',
  ];

  const REVIEW_ITEM_SELECTORS = [
    'div[data-hook="review"]',                                   // Amazon
    '[data-testid="review-item"]', '[data-test-id="review-item"]', // Trendyol / Hepsiburada
    '[class*="review-item"]', '[class*="review-card"]', '[class*="comment-item"]',
    '[class*="ReviewCard-module"]', '[class*="review-card-module"]', '[class*="comment-card"]',
  ];
  // Yorum METNİ bu kutulardan okunur. Yoksa kartın içindeki en uzun uygun satır alınır.
  const REVIEW_BODY_SELECTORS = [
    '[data-hook="review-body"]', '[data-testid="review-comment"]', '[data-test-id="review-comment"]',
    '[class*="review-text"]', '[class*="comment-text"]', '[class*="comment-content"]',
    '[class*="review-body"]', '[class*="review-detail"]', '[class*="comment-detail"]',
  ];

  // Yorum gibi GÖRÜNMEYEN metinleri (buton, kargo/iadе bilgisi, "sepete ekle") eleme.
  // Amaç: listede yalnız sayfadaki gerçek müşteri metni görünsün, uydurma/kirli metin girmesin.
  const REVIEW_NOISE = /(sepete ekle|hemen al|favorilere ekle|ücretsiz kargo|kargo bedava|iade koşul|taksit|yorum yaz|yorumları oku|değerlendir|satıcıya sor|benzer ürün|stokta|tükendi|çerez politikası)/i;
  // Yorum kutusunun kenarında duran, yorumun kendisi OLMAYAN kısa etiketler.
  const REVIEW_TAIL = /\s*(devamını oku|devamini oku|tümünü gör|tumunu gor|yorumu beğen|yorumu sikayet et|daha fazla göster|read more|see more)\s*$/i;
  function cleanReviewText(text) {
    return String(text || "").replace(REVIEW_TAIL, "").replace(/\s+/g, " ").trim();
  }
  function looksLikeReview(text, title) {
    const t = cleanReviewText(text);
    if (t.length < 12 || t.length > 600) return false; // 12: "Güzel ürün" gibi kısa gerçek yorumlar da girsin
    if (title && t.toLocaleLowerCase("tr-TR") === String(title).toLocaleLowerCase("tr-TR")) return false;
    if (REVIEW_NOISE.test(t)) return false;
    if (!/[a-zA-ZçğıöşüÇĞİÖŞÜ]{3}/.test(t)) return false; // sadece sayı/yıldız/fiyat
    return true;
  }

  // Sayfada görünen ilk yorumlar (yalnız gösterim amaçlı; veritabanına yazılmaz)
  function enrichReviews(product) {
    if (!product) return product;
    // JSON-LD'de yorum metni varsa o kullanılır: sayfanın kendi verisi, uydurma yok.
    if (product.reviews && product.reviews.length) {
      product.reviews = product.reviews.map((rv) => ({ ...rv, source: rv.source || "json-ld" }));
      return product;
    }
    const items = [];
    const seen = new Set();
    for (const sel of REVIEW_ITEM_SELECTORS) {
      for (const node of document.querySelectorAll(sel)) {
        if (items.length >= 6) break;
        let text = "";
        for (const bsel of REVIEW_BODY_SELECTORS) {
          const b = node.querySelector(bsel);
          if (b) { text = txt(b); if (text) break; }
        }
        if (!text) {
          const cands = [...node.querySelectorAll("p, span, div")]
            .map(txt)
            .filter((t) => looksLikeReview(t, product.title));
          text = cands.sort((a, b) => b.length - a.length)[0] || "";
        }
        text = cleanReviewText(text);
        if (!looksLikeReview(text, product.title)) continue;
        const key = text.slice(0, 60).toLocaleLowerCase("tr-TR");
        if (seen.has(key)) continue; // iç içe kartlarda mükerrer metni atla
        seen.add(key);
        const author = txt(node.querySelector('[class*="author"], [class*="user-name"], .a-profile-name')) || "Anonim";
        const ratingEl = node.querySelector('[itemprop="ratingValue"]');
        const rating = parseRating(ratingEl?.getAttribute?.("content") || txt(node.querySelector('[class*="rating"], .a-icon-alt, [class*="star"]')));
        const dateEl = node.querySelector("time, [datetime], [class*='date']");
        items.push({
          author,
          rating,
          text: text.slice(0, 600),
          date: dateEl?.getAttribute?.("datetime") || (dateEl ? txt(dateEl) : null),
          source: "page",          // ekrandaki gerçek yorum kartından okundu
        });
      }
      if (items.length) break;
    }
    product.reviews = items;
    return product;
  }

  // Hangi katman kazanırsa kazansın, eksik güven verisini DOM'dan tamamla
  function enrichTrust(product) {
    if (!product) return product;
    if (product.ratingValue == null) {
      for (const sel of RATING_SELECTORS) {
        const el = document.querySelector(sel);
        const v = parseRating(el?.getAttribute?.("content") || txt(el));
        if (v) { product.ratingValue = v; break; }
      }
    }
    if (product.reviewCount == null) {
      for (const sel of REVIEW_COUNT_SELECTORS) {
        const v = parseCount(txt(document.querySelector(sel)));
        if (v != null) { product.reviewCount = v; break; }
      }
    }
    if (!product.sellerName) {
      for (const sel of SELLER_SELECTORS) {
        const t = txt(document.querySelector(sel));
        if (t && t.length >= 2 && t.length < 80) { product.sellerName = t; break; }
      }
    }
    if (!product.sellerName) {
      const m = document.body?.innerText?.match(/(?:Satıcı|Seller|Mağaza)\s*:\s*([^\n]{2,60})/i);
      if (m) product.sellerName = m[1].trim();
    }
    if (product.salesCount == null) {
      for (const sel of ['[data-test-id*="sold"]', '[class*="sold-count"]', '[class*="sales-count"]']) {
        const v = parseSalesCount(txt(document.querySelector(sel)));
        if (v != null) { product.salesCount = v; break; }
      }
    }
    if (product.salesCount == null) {
      product.salesCount = parseSalesCount((document.body?.innerText || "").slice(0, 60000));
    }
    enrichReviews(product);
    product.trust = {
      ratingValue: product.ratingValue ?? null,
      reviewCount: product.reviewCount ?? null,
      sellerName: product.sellerName || null,
      salesCount: product.salesCount ?? null,
    };
    return product;
  }

  // Şeffaf ağırlıklı güven skoru (0-100) + tek tek sinyaller. Puanlar yorumda sabit.
  function computeTrust(product, stats) {
    const signals = [];
    let score = 0;
    const add = (key, label, seviye, puan, aciklama) => {
      score += puan;
      signals.push({ key, label, seviye, puan, aciklama });
    };

    const r = product?.ratingValue;
    if (r != null) {
      if (r >= 4.2) add("rating", "Ürün puanı yüksek", "iyi", 25, `★ ${r} / 5`);
      else if (r >= 3.8) add("rating", "Ürün puanı iyi", "iyi", 18, `★ ${r} / 5`);
      else if (r >= 3.0) add("rating", "Ürün puanı orta", "uyari", 8, `★ ${r} / 5`);
      else add("rating", "Ürün puanı düşük", "kotu", 0, `★ ${r} / 5`);
    } else add("rating", "Ürün puanı bulunamadı", "bilgi", 0, "Sayfada puan görünmüyor");

    const rc = product?.reviewCount;
    if (rc != null) {
      const p = rc >= 500 ? 20 : rc >= 100 ? 15 : rc >= 20 ? 10 : rc >= 1 ? 5 : 0;
      add("reviews", "Yorum hacmi", p >= 10 ? "iyi" : p > 0 ? "bilgi" : "uyari", p,
        `${rc.toLocaleString("tr-TR")} yorum/değerlendirme`);
    } else add("reviews", "Yorum verisi yok", "bilgi", 0, "Yorum sayısı sayfada görünmüyor");

    if (product?.sellerName) add("seller", "Satıcı bilgisi var", "iyi", 15, product.sellerName);
    else add("seller", "Satıcı bilgisi görünmüyor", "bilgi", 0, "Sayfada satıcı adı bulunamadı");

    if (product?.image) add("image", "Ürün görseli var", "iyi", 10, "");
    else add("image", "Ürün görseli yok", "uyari", 0, "Görsel eksikliği dikkat işaretidir");

    const sc = stats?.sampleCount || 0;
    if (sc >= 30) add("history", "Fiyat geçmişi birikmiş", "iyi", 10, `${sc} günlük kayıt`);
    else if (sc >= 7) add("history", "Fiyat geçmişi oluşuyor", "bilgi", 7, `${sc} günlük kayıt`);
    else if (sc >= 3) add("history", "Fiyat geçmişi kısa", "bilgi", 4, `${sc} günlük kayıt`);
    // 1-2 kayıtta "geçmiş yok" demek yanlıştı: kayıt var, grafik yeni başlıyor.
    else if (sc >= 1) add("history", "Fiyat geçmişi yeni başladı", "bilgi", 2, `${sc} kayıt — her gün büyür`);
    else add("history", "Fiyat geçmişi yok", "bilgi", 0, "Bu üründe henüz geçmiş birikmedi");

    if (stats?.isFakeDiscount)
      add("fakeDiscount", "Sahte indirim deseni", "kotu", -25, "Fiyat önce şişirilip sonra 'indirim' yapılmış olabilir");

    if (stats?.averagePrice && product?.price > 0 && product.price < stats.averagePrice * 0.6 && sc >= 7)
      add("tooCheap", "Ortalamaya göre aşırı ucuz", "uyari", -15,
        `Ortalama ${Math.round(stats.averagePrice)} iken ${product.price} — varyant/fiyat hatası ihtimaline karşı kontrol et`);

    score = Math.max(0, Math.min(100, score));
    const seviye = score >= 75 ? "yüksek" : score >= 45 ? "orta" : score >= 25 ? "düşük" : "çok düşük";
    return { score, seviye, signals };
  }

  // ===========================================================================
  // AKILLI URL TEMİZLEYİCİ + BENZERSİZ ÜRÜN KİMLİĞİ
  // ===========================================================================
  const STRIP_PARAMS = [
    /^utm_/i, /^hsa_/i, /^pk_/i, /^mtm_/i,
    "gclid", "gbraid", "wbraid", "fbclid", "msclkid", "twclid", "ttclid",
    "srsltid", "srsl", "ref", "referrer", "ref_", "referrer_",
    "boutiqueId", "merchantId", "campaignId", "campaign", "adId", "adgroupid",
    "yclid", "igshid", "mc_cid", "mc_eid", "mkt_tok",
    "variant", "variantId", "sku", "spm", "scm", "cmpid", "ncid",
    // Amazon arama-tıklama parametreleri: her tıklamada dib/qid değişir → aynı ürün havuzda yineleniyordu
    "dib", "dib_tag", "qid", "sr", "th", "keywords", "crid", "sprefix",
    // N11 varyant parametreleri: magaza/renk her listede değişir → aynı ürün yineleniyordu
    "magaza", "renk",
  ];

  function canonicalUrl() {
    const u = new URL(location.href);
    u.hash = "";
    // Amazon: yol içindeki /ref=sr_... segmenti de her tıklamada farklı anahtar üretiyordu
    if (/amazon\./.test(u.hostname)) u.pathname = u.pathname.replace(/\/ref=[^/]*/g, "");
    [...u.searchParams.keys()].forEach((k) => {
      if (STRIP_PARAMS.some((p) => (p instanceof RegExp ? p.test(k) : p.toLowerCase() === k.toLowerCase()))) {
        u.searchParams.delete(k);
      }
    });
    return u.toString();
  }

  // Site-özel ürün kimliği kalıpları
  function extractExternalId(urlStr) {
    const u = new URL(urlStr);
    const h = u.hostname.replace(/^www\./, "");
    let m;
    if (/trendyol\.com$/.test(h) && (m = u.pathname.match(/-p-(\d+)/))) return `ty-${m[1]}`;
    if (/hepsiburada\.com$/.test(h) && (m = u.pathname.match(/-p-(\d+)/))) return `hb-${m[1]}`;
    if (/amazon\./.test(h) && (m = u.pathname.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/))) return `amz-${m[1]}`;
    if (/n11\.com$/.test(h) && (m = u.pathname.match(/-p-([a-z0-9]+)/i))) return `n11-${m[1]}`;
    if (/n11\.com$/.test(h) && (m = u.pathname.match(/-(\d{6,})\/?$/))) return `n11-${m[1]}`; // /urun/...-104205004 biçimi
    // btoa yalnız ASCII kabul eder: "ü" gibi karakter URL'de kalırsa hata verir
    if (/\/products?\//.test(u.pathname)) return `sh-${btoa(encodeURIComponent(u.pathname)).replace(/=+$/, "").slice(0, 24)}`;
    return null;
  }

  function siteOf(host) {
    const h = host.replace(/^www\./, "");
    if (/^(127\.0\.0\.1|localhost)$/.test(h)) return "demo"; // demo/yerel test sitesi "other" görünmesin
    if (/trendyol\.com$/.test(h)) return "trendyol";
    if (/hepsiburada\.com$/.test(h)) return "hepsiburada";
    if (/amazon\./.test(h)) return "amazon";
    if (/n11\.com$/.test(h)) return "n11";
    if (/zara\.com$/.test(h)) return "zara";
    if (/myshopify\.com$/.test(h)) return "shopify";
    return "other";
  }

  // ===========================================================================
  // C. SAHTE İNDİRİM DEDİKTÖRÜ VE İSTATİSTİK ALGORİTMASI
  // ===========================================================================
  function computeStats(history, currentPrice) {
    const series = [...history]
      .map((h) => ({ date: h.recorded_date || h.date || new Date().toISOString().slice(0, 10), price: Number(h.price), sales: h.sales != null && Number.isFinite(Number(h.sales)) ? Number(h.sales) : null }))
      .filter((x) => Number.isFinite(x.price))
      .sort((a, b) => a.date.localeCompare(b.date));

    if (!series.length) {
      return {
        lowestPrice: currentPrice,
        highestPrice: currentPrice,
        averagePrice: currentPrice,
        isFakeDiscount: false,
        isRealDeal: false,
        history: currentPrice ? [{ date: new Date().toISOString().slice(0, 10), price: currentPrice }] : [],
        sampleCount: 0,
        salesSeries: [],
        peakDay: null,
        totalSold: null,
        avgDailySales7: null,
        changePercent: 0,
      };
    }

    const prices = series.map((p) => p.price);
    const lowestPrice = Math.min(...prices);
    const highestPrice = Math.max(...prices);
    const averagePrice = Math.round((prices.reduce((a, b) => a + b, 0) / prices.length) * 100) / 100;
    const latest = prices[prices.length - 1];
    const prev = prices.length > 1 ? prices[prices.length - 2] : latest;
    const changePercent = prev ? Math.round(((latest - prev) / prev) * 10000) / 100 : 0;

    const daysAgo = (dateStr) => (Date.now() - new Date(dateStr + "T00:00:00").getTime()) / 86_400_000;
    const last14 = series.filter((p) => daysAgo(p.date) <= 14);
    const last90 = series.filter((p) => daysAgo(p.date) <= 90);

    // SAHTE İNDİRİM — sıraya bakmak zorunda: ÖNCE zam, SONRA "indirim".
    // Eski sürüm sadece max-min farkına bakıyordu. Bu yüzden sabit 1000 TL'den
    // 700 TL'ye düşen gerçek fırsatı da "sahte indirim" sanıyordu (test yakaladı).
    let isFakeDiscount = false;
    if (last14.length >= 3) {
      let peakIdx = 0;
      for (let i = 1; i < last14.length; i++) {
        if (last14[i].price > last14[peakIdx].price) peakIdx = i;
      }
      const peak = last14[peakIdx].price;
      const beforePeak = last14.slice(0, peakIdx);                        // zirveden ÖNCEKİ günler
      const baseline = beforePeak.length ? Math.min(...beforePeak.map((p) => p.price)) : null;

      if (baseline > 0) {
        const roseEnough = (peak - baseline) / baseline > 0.15;          // 1) %15'ten fazla zam
        const discounted = latest < peak * 0.97;                         // 2) şimdi zirvenin altında "indirim"
        const backToNormal = latest >= baseline * 0.99;                   // 3) indirim eski normal fiyata dönüş
        isFakeDiscount = roseEnough && discounted && backToNormal;
      }
    }

    // GERÇEK FIRSAT: mevcut fiyat son 90 günün en düşük seviyesinde (±%0.5 tolerans)
    const floor90 = last90.length ? Math.min(...last90.map((p) => p.price)) : lowestPrice;
    const isRealDeal = latest <= floor90 * 1.005 && series.length >= 3 && latest < highestPrice;

    // satış sayısı serisi: kümülatif sayaçtan günlük delta (aynı gün noktaları da böler)
    const salesPts = series.filter((p) => p.sales != null);
    const salesSeries = [];
    for (let i = 1; i < salesPts.length; i++) {
      const days = Math.max(1, Math.round((new Date(salesPts[i].date) - new Date(salesPts[i - 1].date)) / 864e5) || 1);
      const delta = Math.max(0, salesPts[i].sales - salesPts[i - 1].sales);
      salesSeries.push({ date: salesPts[i].date, sold: Math.round((delta / days) * 10) / 10 });
    }
    const peakDay = salesSeries.length ? salesSeries.reduce((a, b) => (b.sold > a.sold ? b : a), salesSeries[0]) : null;
    const totalSold = salesPts.length ? salesPts[salesPts.length - 1].sales : null;
    const last7 = salesSeries.slice(-7);
    const avgDailySales7 = last7.length ? Math.round((last7.reduce((a, b) => a + b.sold, 0) / last7.length) * 10) / 10 : null;

    return {
      lowestPrice,
      highestPrice,
      averagePrice,
      isFakeDiscount,
      isRealDeal,
      history: series,
      sampleCount: series.length,
      salesSeries,
      peakDay,
      totalSold,
      avgDailySales7,
      changePercent,
    };
  }

  // ===========================================================================
  // ANA MOTOR: çıkar → gönder → istatistiği kur → yayınla
  // ===========================================================================
  function extractProduct() {
    // Arama/listeleme sayfaları ürün DEĞİLDİR: ilk kartın fiyatı havuzu kirletir
    // (canlı kanıt: n11 arama URL'si tracked ürüne dönüşmüştü). Ürün yolları bu değil.
    const firstSeg = location.pathname.split("/").filter(Boolean)[0] || "";
    if (["sr", "ara", "arama", "s", "search"].includes(firstSeg)) return null;
    const found = fromJsonLd() || fromMeta() || fromDom();
    if (!found) return null;
    const url = location.href;
    const product = {
      ...found,
      cleanUrl: canonicalUrl(),
      externalId: found.externalId || extractExternalId(url),
      site: siteOf(location.hostname),
      sourceUrl: url,
      scrapedAt: new Date().toISOString(),
    };
    enrichTrust(product);
    return product;
  }

  function publish(extra = {}) {
    const data = {
      ok: true,
      product: state.product,
      stats: state.stats,
      trust: state.trust,
      history: state.history,
      meta: {
        url: location.href,
        cleanUrl: state.product?.cleanUrl || null,
        extractedAt: new Date().toISOString(),
        source: state.product?.layer || null,
        supabaseReady: false,
        ...extra,
      },
    };
    window.__PRICE_TRACKER_DATA__ = data;
    window.dispatchEvent(new CustomEvent("PriceTrackerReady", { detail: data }));
    console.groupCollapsed(`${NS} veri hazır → window.__PRICE_TRACKER_DATA__`);
    console.log("ürün:", data.product);
    console.log("istatistik:", data.stats);
    console.groupEnd();
    return data;
  }

  async function run() {
    if (state.busy) return;
    state.busy = true;
    try {
      const product = extractProduct();
      if (!product) {
        console.debug(`${NS} sayfada ürün/fiyat bulunamadı (katman 1-3 tükendi)`);
        state.product = null;
        state.stats = null;
        state.trust = null;
        publish({ note: "no-product-detected" });
        return;
      }
      state.product = product;
      state.lastSig = sigOf(product);

      // background'a gönder → Supabase upsert + geçmiş geri çek
      // ayrıca ürünü SÜREKLİ TOPLAYICI havuzuna kaydet (sekme kapansa da gezilecek)
      let history = [];
      let supabaseReady = false;
      try {
        const res = await chrome.runtime.sendMessage({
          type: "PRICE_TRACKER_TRACK",
          payload: product,
        });
        if (res?.ok) {
          history = res.history || [];
          // yerel geçmiş de geçerli veri: supabaseReady sadece sunucu yazdıysa true
          supabaseReady = res.storage === "supabase";
        } else {
          console.warn(`${NS} supabase hatası (yerel geçmişle devam):`, res?.error);
        }
        chrome.runtime.sendMessage({ type: "PRICE_TRACKER_REGISTER", payload: product }).catch(() => {});
      } catch (e) {
        console.warn(`${NS} background yok (reload gerekli olabilir):`, e?.message);
      }

      state.history = history;
      state.stats = computeStats(history, product.price);
      state.trust = computeTrust(product, state.stats);
      publish({ supabaseReady });
    } finally {
      state.busy = false;
    }
  }

  // ===========================================================================
  // SPA DESTEĞİ — Trendyol/Amazon React/Vue: URL değişir, sayfa yenilenmez
  // ===========================================================================
  function urlChanged() {
    if (location.href === state.lastUrl) return;
    state.lastUrl = location.href;
    console.debug(`${NS} SPA URL değişimi → motor yeniden çalışıyor`, location.href);
    run();
  }

  // pushState / replaceState yakala
  const _push = history.pushState.bind(history);
  const _replace = history.replaceState.bind(history);
  history.pushState = (...a) => { _push(...a); urlChanged(); };
  history.replaceState = (...a) => { _replace(...a); urlChanged(); };
  window.addEventListener("popstate", urlChanged);
  window.addEventListener("hashchange", urlChanged);

  // DOM sürüklenmesi (ürün kartı değişimi)
  // Eski hali her DOM değişiminde run() çağırıyordu: hareketli sayfada saniyede
  // bir background'a mesaj + Supabase denemesi demekti. Artık yalnız fiyat/başlık
  // gerçekten değişirse çalışır.
  const sigOf = (p) => (p ? `${p.layer}|${p.price}|${p.title}` : "");
  let moTimer;
  const mo = new MutationObserver(() => {
    clearTimeout(moTimer);
    moTimer = setTimeout(() => {
      if (location.href !== state.lastUrl) return urlChanged();
      if (state.busy) return;
      const found = fromJsonLd() || fromMeta() || fromDom();
      const sig = sigOf(found);
      if (sig && sig !== state.lastSig) { run(); return; }
      // Geç yüklenen yorumlar: fiyat imzası aynı kalsa da yorum belirince yayınla
      if (state.product && !(state.product.reviews && state.product.reviews.length)) {
        enrichReviews(state.product);
        if (state.product.reviews && state.product.reviews.length) {
          enrichTrust(state.product); // geç gelen puan/satıcı da skora yansısın
          state.trust = computeTrust(state.product, state.stats);
          publish();
        }
      }
    }, 900);
  });
  mo.observe(document.documentElement, { childList: true, subtree: true });

  // ilk çalışma
  if (document.readyState === "complete" || document.readyState === "interactive") run();
  else window.addEventListener("DOMContentLoaded", run, { once: true });
  // gecikmeli ikinci deneme (geç yüklenen JSON-LD / fiyat için)
  setTimeout(run, 2500);

  // arayüz köprüsü: popup/dashboard bu mesajları dinler
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "PRICE_TRACKER_GET_DATA") {
      sendResponse({ data: window.__PRICE_TRACKER_DATA__ || null });
      return false;
    }
    if (msg?.type === "PRICE_TRACKER_REFRESH") {
      run().then(() => sendResponse({ ok: true }));
      return true; // async
    }
    return false;
  });

  // arayüzün köprüsü: kendi sorguların için hazır API
  window.__PRICE_TRACKER__ = {
    get data() { return window.__PRICE_TRACKER_DATA__; },
    refresh: run,
    computeStats,
    computeTrust,
    similar: (title, excludeUrl) => chrome.runtime.sendMessage({ type: "PRICE_TRACKER_SIMILAR", title, excludeUrl }),
  };

  console.log(`${NS} content script enjekte edildi`, location.href);
})();
