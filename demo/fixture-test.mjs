// [[Fixture E2E — gerçek site seçici kalıplarıyla DOM katmanı + SPA testi]]
// Fixture sunucusu 127.0.0.1:18100; Chrome --host-resolver-rules ile
// trendyol.com/hepsiburada.com/amazon.example.com(HSTS'siz)/n11.com/myshopify.com/example.com
// 127.0.0.1'e çözülür. Böylece siteOf/externalId hostname eşleşmeleri gerçekçi test edilir.
import http from "node:http";
import path from "node:path";
import os from "node:os";

const PORT = 18100;
const EXT_PATH = path.join(os.tmpdir(), "pt-ext");

const page = (inner, headExtra = "") => `<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8"><title>Fixture Ürün</title>${headExtra}</head><body>${inner}</body></html>`;

const ROUTES = {
  "/sr": page(`
    <h1>Arama Sonuçları</h1><div class="prc-dsc">999,00 TL</div>`),
  "/test-ayakkabi-p-999999": page(`
    <h1>Test Ayakkabı Koşu V2</h1><div class="prc-dsc">1.599,90 TL</div>`),
  "/test-urun-p-123456789": page(`
    <h1>Test Ayakkabı Koşu</h1><div class="prc-dsc">1.749,90 TL</div>`),
  "/test-urun-p-987654321": page(`
    <h1>Klavye Mekanik RGB</h1><div data-test-id="price-current-price">2.499,99 TL</div>`),
  "/dp/B08N5WRWNW": page(`
    <h1>Amazon Kulaklık X</h1>
    <div id="corePrice_feature_div"><span class="a-offscreen">1.199,90 ₺</span></div>
    <span class="a-price-whole">1.199</span>`),
  "/dp/B07FZ646G6": page(`
    <h1>Amazon Mouse</h1>
    <span class="a-price-whole">849</span>
    <span class="a-icon-alt">4,8 üzerinden 5 yıldız</span>
    <span id="acrCustomerReviewText">1.024 değerlendirme</span>`),
  "/test-p-555abc": page(`
    <h1>N11 Tişört</h1><div class="newPrice">₺749,90</div>`),
  "/products/kulaklik-pro": page(`
    <h1>Shopify Kulaklık</h1><span class="price-item--sale">$59.99</span>`),
  "/format-p-777": page(`
    <h1>Binlik Formatı</h1><span class="price-item--sale">1.299</span>`),
  "/meta-urun": page(`<h1>Meta Ürün (görünmez fiyat)</h1>`, `
    <meta property="og:title" content="Meta Ürün — Mağaza" />
    <meta property="product:price:amount" content="4599.50" />
    <meta property="product:price:currency" content="TRY" />`),
  "/jsonld-urun": page(`
    <h1>JSONLD Ürün</h1><div class="prc-dsc">555,00 TL</div>`, `
    <script type="application/ld+json">
    {"@context":"https://schema.org","@type":"Product","name":"JSONLD Ürün","sku":"TEST-1",
     "offers":{"@type":"Offer","price":"999.90","priceCurrency":"TRY"}}
    </script>`),
  "/dp/YORUM123": page(`
    <h1>Amazon Yorumlu Ürün</h1>
    <span class="a-price-whole">899</span>
    <div data-hook="review"><span class="a-profile-name">Ali V.</span><span class="a-icon-alt">5,0 üzerinden 5 yıldız</span><span data-hook="review-body">Çok rahat ve şarjı uzun gidiyor, kesinlikle tavsiye ederim.</span></div>
    <div data-hook="review"><span class="a-profile-name">Zeynep A.</span><span class="a-icon-alt">4,0 üzerinden 5 yıldız</span><span data-hook="review-body">Ses kalitesi iyi ama kafa bandı biraz sıkıyor, yine de memnunum.</span></div>`),
  "/ty-yorum-p-4242": page(`
    <h1>TY Yorumlu Ürün</h1><div class="prc-dsc">899,00 TL</div>
    <div class="reviews-summary-reviews-summary"><span class="reviews-summary-average-rating">4.3</span><a data-testid="review-info-link">593 Değerlendirme</a></div>`, `
    <script type="application/ld+json">
    {"@context":"https://schema.org","@type":"ProductGroup","name":"TY Yorumlu Ürün",
     "aggregateRating":{"@type":"AggregateRating","ratingValue":"4.3","reviewCount":"593"},
     "review":[{"@type":"Review","author":{"@type":"Person","name":"Can P."},"reviewRating":{"@type":"Rating","ratingValue":"5"},"reviewBody":"Bu fiyata bu kulaklık harika, sesi çok temiz."}],
     "hasVariant":[{"@type":"Product","name":"TY Yorumlu Ürün","offers":{"@type":"Offer","price":"899.00","priceCurrency":"TRY"}}]}
    </script>`),
  "/hb-yorum-p-777": page(`
    <h1>HB Yorumlu Ürün</h1><div data-test-id="price-current-price">7.999,00 TL</div>`, `
    <script type="application/ld+json">
    {"@context":"https://schema.org","@type":"Product","name":"HB Yorumlu Ürün","sku":"HB-777",
     "aggregateRating":{"@type":"AggregateRating","ratingValue":"4.4","reviewCount":"44459"},
     "offers":{"@type":"Offer","price":"7999.00","priceCurrency":"TRY","seller":{"@type":"Organization","name":"Anker"}}}
    </script>
    <script type="application/ld+json">
    [{"@type":"Review","author":"Deniz K***","datePublished":"2025-12-20","reviewBody":"Ses kalitesi beklediğimden çok daha iyi çıktı, herkese tavsiye ederim."},{"@type":"Review","author":"Ece T***","datePublished":"2026-01-05","reviewBody":"Şarjı çok uzun gidiyor, memnun kaldım."}]
    </script>`),
  "/gec-yorum-p-555": page(`
    <h1>Geç Yüklenen Yorumlu Ürün</h1><div class="prc-dsc">500,00 TL</div>
    <div id="late-zone"></div>
    <script>
      setTimeout(() => {
        document.getElementById('late-zone').innerHTML =
          '<div data-hook="review"><span class="a-profile-name">Gececi K.</span>' +
          '<span class="a-icon-alt">4,5 üzerinden 5 yıldız</span>' +
          '<span data-hook="review-body">Geç yüklenen yorum: ses kalitesi çok iyi, pil uzun gidiyor.</span></div>' +
          '<span id="acrCustomerReviewText">42 değerlendirme</span>';
      }, 1800);
    </script>`),
  "/patlama-p-777": page(`
    <h1>Patlama Ayakkabısı</h1><div class="prc-dsc" id="fiyat">1.299,00 TL</div>
    <div id="satis">1.000 satıldı</div>
    <script>
      const adimlar = [["1.249,00 TL", "1.150 satıldı"], ["1.199,00 TL", "1.900 satıldı"], ["1.149,00 TL", "1.950 satıldı"]];
      let i = 0;
      setInterval(() => {
        if (i >= adimlar.length) return;
        document.getElementById('fiyat').textContent = adimlar[i][0];
        document.getElementById('satis').textContent = adimlar[i][1];
        i++;
      }, 2500);
    </script>`),
  "/guven-p-3131": page(`
    <h1>Güven Ürünü</h1>`, `
    <script type="application/ld+json">
    {"@context":"https://schema.org","@type":"Product","name":"Güven Ürünü","sku":"GUVEN-1",
     "image":"https://placehold.co/200x200/111/35b99a?text=G",
     "aggregateRating":{"@type":"AggregateRating","ratingValue":"4,8","reviewCount":"1.024"},
     "review":[{"@type":"Review","author":{"@type":"Person","name":"Deniz Y."},"reviewRating":{"@type":"Rating","ratingValue":"5"},"reviewBody":"Ses kalitesi harika, fiyatına göre çok başarılı bir ürün."},{"@type":"Review","author":{"@type":"Person","name":"Ece T."},"reviewRating":{"@type":"Rating","ratingValue":"4"},"reviewBody":"Hızlı kargo geldi, ürün sorunsuz çalışıyor."}],
     "offers":{"@type":"Offer","price":"649.90","priceCurrency":"TRY",
       "seller":{"@type":"Organization","name":"Güven Mağaza"}}}
    </script>`),
  "/spa-p-111111": page(`
    <h1 id="t">SPA Ürün</h1><div class="prc-dsc">1.000,00 TL</div>
    <button id="go">ürünü değiştir</button>
    <script>
      document.getElementById('go').addEventListener('click', () => {
        history.pushState({}, '', '/spa-p-222222');
        document.querySelector('.prc-dsc').textContent = '899,90 TL';
        document.getElementById('t').textContent = 'SPA Ürün v2';
      });
    </script>`),
};
ROUTES["/spa-p-222222"] = ROUTES["/spa-p-111111"];

const server = http.createServer((req, res) => {
  const pathName = new URL(req.url, "http://x").pathname;
  const html = ROUTES[pathName];
  if (!html) { res.writeHead(404); res.end("yok"); return; }
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(html);
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));

// --- CDP bağlantısı ------------------------------------------------------------------
const ver = await (await fetch("http://127.0.0.1:9222/json/version")).json();
const bws = new WebSocket(ver.webSocketDebuggerUrl);
const bpend = new Map();
let bid = 0;
bws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && bpend.has(m.id)) { bpend.get(m.id)(m); bpend.delete(m.id); }
};
const bsend = (method, params = {}, sessionId) =>
  new Promise((res, ext) => {
    const i = ++bid;
    bpend.set(i, (m) => (m.error ? ext(new Error(method + " → " + m.error.message)) : res(m)));
    bws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
await new Promise((r) => (bws.onopen = r));

const loaded = await bsend("Extensions.loadUnpacked", { path: EXT_PATH });
console.log("eklenti:", loaded.result?.id, "manifest hataları:", (loaded.result?.manifestErrors || []).length);

async function openTab(url, waitMs = 3500) {
  const t = await bsend("Target.createTarget", { url: "about:blank" });
  const targetId = t.result.targetId;
  const att = await bsend("Target.attachToTarget", { targetId, flatten: true });
  const sessionId = att.result.sessionId;
  const ctxs = [];
  const onMsg = (e) => {
    const m = JSON.parse(e.data);
    if (m.sessionId !== sessionId) return;
    if (m.method === "Runtime.executionContextCreated") ctxs.push(m.params.context);
  };
  bws.addEventListener("message", onMsg);
  const ssend = (method, params = {}) => bsend(method, params, sessionId);
  await ssend("Runtime.enable");
  await ssend("Page.enable");
  ctxs.length = 0;
  await ssend("Page.navigate", { url });
  await new Promise((r) => setTimeout(r, waitMs));
  return { targetId, sessionId, ctxs, ssend, cleanup: () => bws.removeEventListener("message", onMsg) };
}

async function readData(tab, tries = 16) {
  const expr = "window.__PRICE_TRACKER_DATA__ ? JSON.parse(JSON.stringify(window.__PRICE_TRACKER_DATA__)) : null";
  for (let i = 0; i < tries; i++) {
    for (const c of tab.ctxs) {
      const x = await tab.ssend("Runtime.evaluate", { expression: expr, contextId: c.id, returnByValue: true, awaitPromise: true }).catch(() => null);
      const v = x?.result?.result?.value;
      if (v && v.product) return v;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return null;
}

const results = [];
function check(caseName, label, cond, detail = "") {
  results.push({ case: caseName, label, pass: !!cond, detail });
  console.log(`${cond ? "PASS" : "FAIL"} [${caseName}] ${label}${detail ? " → " + detail : ""}`);
}

async function runCase(name, url, expect) {
  const tab = await openTab(url);
  const data = await readData(tab);
  if (!data) { check(name, "veri üretildi", false, "20 denemede veri yok"); tab.cleanup(); await bsend("Target.closeTarget", { targetId: tab.targetId }).catch(() => {}); return null; }
  const p = data.product;
  if (expect.price !== undefined) check(name, "fiyat", p.price === expect.price, `${p.price} (beklenen ${expect.price})`);
  if (expect.site) check(name, "site", p.site === expect.site, p.site);
  if (expect.externalId) check(name, "externalId", p.externalId === expect.externalId, String(p.externalId));
  if (expect.layer) check(name, "katman", p.layer === expect.layer, p.layer);
  if (expect.currency) check(name, "para birimi", p.currency === expect.currency, p.currency);
  if (expect.ratingValue !== undefined) check(name, "puan", p.ratingValue === expect.ratingValue, String(p.ratingValue));
  if (expect.reviewCount !== undefined) check(name, "yorum sayısı", p.reviewCount === expect.reviewCount, String(p.reviewCount));
  if (expect.sellerName) check(name, "satıcı", (p.sellerName || "").includes(expect.sellerName), String(p.sellerName));
  if (expect.trustScoreMin !== undefined) check(name, "güven skoru", (data.trust?.score ?? -1) >= expect.trustScoreMin, `skor=${data.trust?.score}`);
  if (expect.reviewsMin !== undefined) check(name, "gösterilen yorum adedi", (p.reviews?.length ?? 0) >= expect.reviewsMin, `adet=${p.reviews?.length}`);
  if (expect.reviewTextIncludes) check(name, "yorum metni", (p.reviews?.[0]?.text || "").includes(expect.reviewTextIncludes), (p.reviews?.[0]?.text || "").slice(0, 40));
  if (expect.reviewAuthor0) check(name, "yorum yazarı", p.reviews?.[0]?.author === expect.reviewAuthor0, String(p.reviews?.[0]?.author));
  if (expect.cleanIncludes) check(name, "cleanUrl içerir", (p.cleanUrl || "").includes(expect.cleanIncludes), p.cleanUrl);
  for (const bad of expect.cleanExcludes || []) check(name, `cleanUrl'de yok: ${bad}`, !(p.cleanUrl || "").includes(bad), p.cleanUrl);
  tab.cleanup();
  await bsend("Target.closeTarget", { targetId: tab.targetId }).catch(() => {});
  return { tab, data };
}

const B = (host, path) => `http://${host}:${PORT}${path}`;

await runCase("trendyol", B("www.trendyol.com", "/test-urun-p-123456789?boutiqueId=555&utm_source=google&merchantId=99&gclid=abc123"),
  { price: 1749.9, site: "trendyol", externalId: "ty-123456789", layer: "dom-heuristic", cleanExcludes: ["boutiqueId", "utm_source", "merchantId", "gclid"] });

await runCase("trendyol-v2", B("www.trendyol.com", "/test-ayakkabi-p-999999"),
  { price: 1599.9, site: "trendyol", externalId: "ty-999999" });

await runCase("hepsiburada", B("www.hepsiburada.com", "/test-urun-p-987654321?merchantId=44&utm_medium=cpc"),
  { price: 2499.99, site: "hepsiburada", externalId: "hb-987654321", cleanExcludes: ["merchantId", "utm_medium"] });

await runCase("amazon-offscreen", B("amazon.example.com", "/dp/B08N5WRWNW?ref=sr_1_1"),
  { price: 1199.9, site: "amazon", externalId: "amz-B08N5WRWNW", cleanExcludes: ["ref="] });

await runCase("amazon-whole", B("amazon.example.com", "/dp/B07FZ646G6"),
  { price: 849, site: "amazon", externalId: "amz-B07FZ646G6", ratingValue: 4.8, reviewCount: 1024 });

await runCase("n11", B("www.n11.com", "/test-p-555abc?kampanya=1"),
  { price: 749.9, site: "n11", externalId: "n11-555abc" });

await runCase("shopify", B("test.myshopify.com", "/products/kulaklik-pro?variant=123"),
  { price: 59.99, site: "shopify", currency: "USD", cleanExcludes: ["variant"] });

await runCase("format-tek-nokta-binlik", B("example.com", "/format-p-777"),
  { price: 1299 });

await runCase("meta-katman", B("example.com", "/meta-urun?ref=x"),
  { price: 4599.5, layer: "open-graph", cleanExcludes: ["ref="] });

await runCase("jsonld-katman", B("example.com", "/jsonld-urun"),
  { price: 999.9, layer: "json-ld", externalId: "TEST-1" });

await runCase("guven-sinyalleri", B("www.trendyol.com", "/guven-p-3131"),
  { price: 649.9, layer: "json-ld", ratingValue: 4.8, reviewCount: 1024, sellerName: "Güven Mağaza", trustScoreMin: 55, reviewsMin: 2, reviewTextIncludes: "Ses kalitesi" });

await runCase("amazon-yorumlar", B("amazon.example.com", "/dp/YORUM123"),
  { price: 899, site: "amazon", reviewsMin: 2, reviewAuthor0: "Ali V.", reviewTextIncludes: "Çok rahat" });

await runCase("trendyol-yorumlar", B("www.trendyol.com", "/ty-yorum-p-4242"),
  { price: 899, layer: "json-ld", ratingValue: 4.3, reviewCount: 593, reviewsMin: 1, reviewTextIncludes: "harika" });

await runCase("hb-yorumlar", B("www.hepsiburada.com", "/hb-yorum-p-777"),
  { price: 7999, layer: "json-ld", ratingValue: 4.4, reviewCount: 44459, sellerName: "Anker", reviewsMin: 2, reviewAuthor0: "Deniz K***" });

// SPA: pushState + fiyat değişimi
{
  const tab = await openTab(B("www.trendyol.com", "/spa-p-111111"));
  const first = await readData(tab);
  check("spa", "ilk fiyat", first?.product?.price === 1000, String(first?.product?.price));
  check("spa", "ilk externalId", first?.product?.externalId === "ty-111111", String(first?.product?.externalId));
  // main world'de butona bas
  const defCtx = tab.ctxs.find((c) => c.auxData?.isDefault);
  await tab.ssend("Runtime.evaluate", { expression: "document.getElementById('go').click()", contextId: defCtx.id, returnByValue: true });
  await new Promise((r) => setTimeout(r, 2500));
  const second = await readData(tab, 10);
  check("spa", "sonrası fiyat 899.9", second?.product?.price === 899.9, String(second?.product?.price));
  check("spa", "sonrası externalId ty-222222", second?.product?.externalId === "ty-222222", String(second?.product?.externalId));
  tab.cleanup();
  await bsend("Target.closeTarget", { targetId: tab.targetId }).catch(() => {});
}

// Birim: computeStats dedektör senaryoları + computeTrust skoru (izole dünyada)
{
  const tab = await openTab(B("example.com", "/jsonld-urun"));
  await readData(tab);
  const iso = tab.ctxs.find((c) => !c.auxData?.isDefault) || tab.ctxs[tab.ctxs.length - 1];
  const unitExpr = `(() => {
    const api = window.__PRICE_TRACKER__;
    const day = (ago) => new Date(Date.now() - ago * 864e5).toISOString().slice(0, 10);
    const mk = (ago, price) => ({ recorded_date: day(ago), price });
    const fakeHist = [mk(13,1000),mk(12,1000),mk(11,1000),mk(10,1000),mk(9,1200),mk(8,1200),mk(0,1020)];
    const dealHist = [];
    for (let i = 39; i >= 1; i--) dealHist.push(mk(i, 1000));
    dealHist.push(mk(0, 800));
    const fake = api.computeStats(fakeHist, 1020);
    const deal = api.computeStats(dealHist, 800);
    const single = api.computeStats([mk(0, 500)], 500);
    const salesBase = [1000, 1010, 1020, 1030, 1040, 1050, 1060, 1070, 1820, 1830];
    const salesHist = salesBase.map((s2, i) => ({ recorded_date: day(9 - i), price: 500, sales: s2 }));
    const salesStats = api.computeStats(salesHist, 500);
    const trust = api.computeTrust(
      { ratingValue: 4.8, reviewCount: 1024, sellerName: "X", image: "i", price: 100 },
      { sampleCount: 40, isFakeDiscount: false, averagePrice: 110 });
    return JSON.stringify({
      fake: fake.isFakeDiscount, deal: deal.isRealDeal, dealFake: deal.isFakeDiscount,
      singleCount: single.sampleCount, trustScore: trust.score, trustSignals: trust.signals.length,
      salesPeak: salesStats.peakDay?.sold ?? null, salesTotal: salesStats.totalSold ?? null, salesLen: salesStats.salesSeries.length,
    });
  })()`;
  const x = await tab.ssend("Runtime.evaluate", { expression: unitExpr, contextId: iso.id, returnByValue: true });
  const u = JSON.parse(x.result?.result?.value || "{}");
  check("unit-stats", "sahte indirim deseni yakalandı", u.fake === true, JSON.stringify(u));
  check("unit-stats", "gerçek fırsat bulundu", u.deal === true, "");
  check("unit-stats", "sabitten düşüş sahte sayılmadı", u.dealFake === false, "");
  check("unit-stats", "tek kayıt çökmeden işlendi", u.singleCount === 1, "");
  check("unit-stats", "güven skoru tam veride >=75", (u.trustScore ?? -1) >= 75, `skor=${u.trustScore}`);
  check("unit-stats", "satış serisi patlama gününü buldu", u.salesPeak === 750, JSON.stringify(u));
  check("unit-stats", "toplam satış son noktadan (1830)", u.salesTotal === 1830 && u.salesLen === 9, "");
  tab.cleanup();
  await bsend("Target.closeTarget", { targetId: tab.targetId }).catch(() => {});
}

// Benzer ürün: havuzdaki V2 varyantı SIMILAR ile bulunmalı
{
  await new Promise((r) => setTimeout(r, 1200));
  const tab = await openTab(B("www.trendyol.com", "/test-urun-p-123456789"));
  await readData(tab);
  const iso = tab.ctxs.find((c) => !c.auxData?.isDefault) || tab.ctxs[tab.ctxs.length - 1];
  const x = await tab.ssend("Runtime.evaluate", {
    expression: `window.__PRICE_TRACKER__.similar("Test Ayakkabı Koşu", "http://www.trendyol.com:${PORT}/test-urun-p-123456789")`,
    contextId: iso.id, returnByValue: true, awaitPromise: true,
  }).catch(() => null);
  const sim = x?.result?.result?.value;
  check("benzer-urun", "SIMILAR yanıt verdi", !!sim?.ok, JSON.stringify(sim?.error || ""));
  check("benzer-urun", "V2 varyantı havuzda bulundu", (sim?.items || []).some((i) => (i.cleanUrl || "").includes("999999")), JSON.stringify((sim?.items || []).map((i) => i.cleanUrl)));
  const foundItem = (sim?.items || []).find((i) => (i.cleanUrl || "").includes("999999"));
  check("benzer-urun", "eşleşmenin fiyat geçmişi var", (foundItem?.history?.length ?? 0) >= 1, JSON.stringify(foundItem?.history));
  check("benzer-urun", "geçmiş noktaları zaman damgalı", foundItem?.history?.[0]?.ts != null, JSON.stringify(foundItem?.history?.[0]));
  tab.cleanup();
  await bsend("Target.closeTarget", { targetId: tab.targetId }).catch(() => {});
}

// Arama sayfası koruması: /sr sayfası ürün diye tracked OLMAZ
{
  const tab = await openTab(B("www.trendyol.com", "/sr?q=kulaklik"));
  let raw = null;
  for (let i = 0; i < 14 && !raw; i++) {
    for (const c of tab.ctxs) {
      const x = await tab.ssend("Runtime.evaluate", { expression: "window.__PRICE_TRACKER_DATA__ ? JSON.parse(JSON.stringify(window.__PRICE_TRACKER_DATA__)) : null", contextId: c.id, returnByValue: true, awaitPromise: true }).catch(() => null);
      const v = x?.result?.result?.value;
      if (v) { raw = v; break; }
    }
    if (!raw) await new Promise((r) => setTimeout(r, 500));
  }
  check("arama-sayfasi", "ürün çıkarılmadı (product null)", raw?.product === null, JSON.stringify(raw?.meta || raw));
  tab.cleanup();
  await bsend("Target.closeTarget", { targetId: tab.targetId }).catch(() => {});
}

// Geç yüklenen yorumlar: ilk yayında yok, sonradan gelince puan da skora yansımalı
{
  const tab = await openTab(B("www.trendyol.com", "/gec-yorum-p-555"));
  let late = null;
  for (let i = 0; i < 22 && !late; i++) {
    for (const c of tab.ctxs) {
      const x = await tab.ssend("Runtime.evaluate", { expression: "window.__PRICE_TRACKER_DATA__ ? JSON.parse(JSON.stringify(window.__PRICE_TRACKER_DATA__)) : null", contextId: c.id, returnByValue: true, awaitPromise: true }).catch(() => null);
      const v = x?.result?.result?.value;
      if (v && v.product && v.product.reviews?.length) { late = v; break; }
    }
    if (!late) await new Promise((r) => setTimeout(r, 600));
  }
  check("gec-yorumlar", "geç yüklenen yorum çıktı", (late?.product?.reviews?.length ?? 0) >= 1, JSON.stringify(late?.product?.reviews?.[0] || null));
  check("gec-yorumlar", "geç gelen puan ürüne işlendi", late?.product?.ratingValue === 4.5, String(late?.product?.ratingValue));
  check("gec-yorumlar", "geç gelen puan skora yansıdı", (late?.trust?.score ?? -1) >= 30, `skor=${late?.trust?.score}`);
  tab.cleanup();
  await bsend("Target.closeTarget", { targetId: tab.targetId }).catch(() => {});
}

// Satış patlaması: kümülatif sayaç + fiyat birlikte ilerliyor, seri ve zirve gün çıkmalı
{
  const tab = await openTab(B("www.trendyol.com", "/patlama-p-777"));
  let pat = null;
  for (let i = 0; i < 30 && !pat; i++) {
    for (const c of tab.ctxs) {
      const x = await tab.ssend("Runtime.evaluate", { expression: "window.__PRICE_TRACKER_DATA__ ? JSON.parse(JSON.stringify(window.__PRICE_TRACKER_DATA__)) : null", contextId: c.id, returnByValue: true, awaitPromise: true }).catch(() => null);
      const v = x?.result?.result?.value;
      if (v && v.product && v.product.salesCount === 1950 && (v.stats?.salesSeries?.length ?? 0) >= 3) { pat = v; break; }
    }
    if (!pat) await new Promise((r) => setTimeout(r, 700));
  }
  check("satis-patlamasi", "son satış sayısı 1950", pat?.product?.salesCount === 1950, String(pat?.product?.salesCount));
  check("satis-patlamasi", "günlük seri oluştu (3 delta)", pat?.stats?.salesSeries?.length === 3, JSON.stringify(pat?.stats?.salesSeries));
  check("satis-patlamasi", "patlama günü 750/gün yakalandı", pat?.stats?.peakDay?.sold === 750, JSON.stringify(pat?.stats?.peakDay));
  check("satis-patlamasi", "toplam satış 1950", pat?.stats?.totalSold === 1950, "");
  tab.cleanup();
  await bsend("Target.closeTarget", { targetId: tab.targetId }).catch(() => {});
}

const failed = results.filter((r) => !r.pass);
console.log(`\n=== SONUÇ: ${results.length - failed.length}/${results.length} PASS${failed.length ? `, ${failed.length} FAIL` : ""} ===`);
server.close();
bws.close();
process.exit(failed.length ? 1 : 0);
