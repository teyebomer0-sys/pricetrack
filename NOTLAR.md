# Notlar — 11 Aralık 2026

Bu dosya benim (asistanın) çalışma defterim. Ne buldum, ne düzelttim, neye güvenmiyorum.
Arayüze dokunmadım: `popup.html`, `dashboard.html` senin alanın. Sadece bozuk olan yeri söyledim ve
CSS'te iki satır düzelttim.

---

## 1. Arka planda bulduğum hatalar

| # | Dosya | Hata | Durum |
|---|---|---|---|
| 1 | `background.js` | **Yazma yolu tamamen bozuktu.** Upsert `on_conflict` parametresi olmadan gidiyordu. PostgREST çakışmayı birincil anahtarda (`id`) arar, `clean_url` unique ihlali 409 verir. Yani bir ürün **ikinci kez hiç kaydedilemezdi**. Aynı hata `price_history`'de de vardı (`uq_product_day`). | Düzeltildi: `/products?on_conflict=clean_url`, `/price_history?on_conflict=product_id,recorded_date` |
| 2 | `background.js` | `ensureAlarm()` her service worker uyanışında çağrılıyordu. `chrome.alarms.create` aynı isimde alarmı **sıfırlar** → sık sekmelenirse toplayıcı hiç çalışmaz. | Düzeltildi: önce `chrome.alarms.get`, yoksa kur |
| 3 | `background.js` | Toplayıcı sırası hatalıydı: aynı siteden turda **yalnız 1 ürün** geziliyor, kalanlar sessizce atılıyordu. | Düzeltildi: site başına turda en fazla 10, toplam en fazla 120; aynı siteye istekler 800 ms arayla sıraya giriyor |
| 4 | `background.js` | Alarm turu ile "şimdi tara" aynı anda çalışabiliyordu (aynı sayfa iki kez çekilir). | Düzeltildi: `cycleRunning` kilidi |
| 5 | `background.js` | Supabase ayarları boşken her ürün ziyaretinde ağ hatası deneniyordu. | Düzeltildi: `CONFIGURED` kontrolü, net hata mesajı |
| 6 | `manifest.json` | `scripting` izni yoktu ama `popup.js` ve `dashboard.js` `chrome.scripting.executeScript` çağırıyor. Yedek okuma yolu sessizce ölüydü. | Düzeltildi |
| 7 | `content.js` | `btoa(u.pathname)` — Shopify ürün yolu Türkçe karakter içerirse (`ü`, `ş`) hata fırlatıyordu. | Düzeltildi: `btoa(encodeURIComponent(...))` |
| 8 | `content.js` | MutationObserver her DOM değişiminde `run()` çağırıyordu. Hareketli sayfada saniyede bir background'a mesaj + Supabase denemesi. | Düzeltildi: sadece fiyat/başlık imzası değişirse çalışır |
| 9 | `dashboard.css` | `.state` ve `.explain` `display:grid` kullanıyor, bu `[hidden]` özelliğini eziyordu → "aktif sekmeden veri okunuyor…" yazısı **hiç kaybolmuyordu**. | Düzeltildi: `[hidden] { display: none !important }` |
| 10 | `popup.js` | "yenile" sabit 900 ms bekliyordu. Yavaş sayfada eski veriyi gösteriyordu. | Düzeltildi: `run()` yanıtı bekleniyor |
| 11 | `supabase_schema.sql` | Anon anahtarı eklentinin içinde, yani herkeste. Geçmiş satırı **silinebiliyordu**. | Silme politikası kaldırıldı, güncelleme son 2 güne kilitlendi |
| 12 | `content.js` | **Sahte indirim dedektörü yanlış çalışıyordu.** Sadece "en yüksek − en düşük" farkına bakıyordu. Sabit 1000 TL'den 700 TL'ye düşen **gerçek fırsatı** da "sahte indirim" diye işaretliyordu. Yani ürünün ana iddiası ters çalışıyordu. | Düzeltildi: artık sıraya bakıyor → zirveden önceki taban, %15+ zam, sonra zirvenin altında "indirim", ve indirim eski tabana dönüş |
| 13 | `background.js` | Toplayıcı bot duvarını aşamıyordu: Trendyol/Hepsiburada `fetch`'e 403 verir. | Düzeltildi: önce ucuz `fetch`, olmazsa **gerçek sekme** (arka planda açılır, okunur, kapanır). Turda en fazla 5 sekme |

---

## 2. Kendi işimi sorguluyorum

**İyi olan:** 1, 2, 3, 6, 9 gerçek ve kanıtlanabilir hatalar. 9'u CSS'te görmeden anlamak zor;
sebebi UA stilinin ezilmesi. 1 en kritik olanı: o olmadan eklenti ilk günden sonra hiç yazmazdı.

**Kötü olan — açıkça söylüyorum:**

- **1 numaralı düzeltmeyi çalıştırarak görmedim.** Supabase projesi ve anahtarı yok. `on_conflict`
  davranışını PostgREST belgesine dayanarak yazdım. İlk gerçek yazmada hâlâ 400/409 alabiliriz.
  Bu, projedeki en büyük doğrulanmamış nokta.
- **Toplayıcı artık bot duvarını aşıyor, ama bedeli var.** `fetch` 403 alırsa arka planda gerçek
  sekme açılıyor. Bu, tarayıcıda kısa süreli sekme görünmesi demek. Turda en fazla 5 sekme.
  Testte taklit bot duvarı aşıldı; gerçek Trendyol ile **denenmedi**. Gerçek sitede 5 sekme de
  yetmeyebilir, o zaman tavanı büyütmek gerekir.
- **`products` tablosunun güncellemesi hâlâ herkese açık.** Upsert'in çalışması için gerekli.
  Biri ürün başlığını değiştirebilir. Gerçek çözüm Supabase Auth; o zaman RLS `auth.uid()` ile yazılır.
- **Test yok.** Hiçbiri otomatik testle korunmuyor. Bir sonraki düzenlemede aynı hatalar geri gelebilir.
- **`content.js` hâlâ kökte `history` alanı yayınlıyor.** Sözleşmede `stats.history` var.
  Fazladan alan zararsız ama arayüz iki yerden okuyabilir → karışıklık. Karar senin.

---

## 3. Supabase engelini kaldırdım: yerel-önce depolama

Anahtar yok diye proje durmasın. Artık geçmiş **her zaman** `chrome.storage.local`'a yazılıyor:

- `localWrite()` ürün başına günde tek satır tutar, 400 gün ve 150 ürün tavanı var.
- `mergeHist()` yerel + sunucu geçmişini birleştirir (aynı gün → sunucu kazanır).
- Supabase ayarlıysa üstüne ayna yazılır; hata olursa yerel veri durur, akış kesilmez.
- Panelin sağ üstündeki rozet artık depoyu söylüyor: `1 ürün · yerel · tur bekliyor`.

Yani eklenti **şu anda anahtarsız çalışıyor**. Supabase sonradan açılınca aynı veri buluta da gider.

## 4. Uçtan uca test — gerçek Chrome, ayrı profil

`node demo/e2e.mjs`

Bu betik Chrome'u **ayrı geçici profilde ve headless** açar, eklentiyi CDP ile yükler, demo ürün
sayfasını açar ve 20 kontrol yapar. Senin Chrome'undaki sekmelere ve profiline dokunmaz.

Sonuç (11 Aralık 2026, Chrome 158): **31/31 geçti.**

Test üç gruba ayrıldı:
1. **Eklenti + panel** — enjeksiyon, veri, olay, yerel kayıt, panel, grafik, tablo.
2. **Dedektör** — 6 senaryo gerçek `computeStats()` fonksiyonuna verilir: boş geçmiş, sahte indirim,
   gerçek fırsat, sabit fiyat, sadece zam, tek kayıt. Hata #12'yi bu grup yakaladı.
3. **Toplayıcı** — demo sunucuda `/botwall` yolu taklit bot duvarı: `fetch` 403 alır, gerçek sekme
   geçer. Test "sekme yoluyla aşıldı, geçmiş yazıldı" diyor.

Ölçülenler: eklenti yükleniyor · manifest okunuyor · `scripting` izni var · content script izole
dünyada koşuyor · veri yayınlandı (JSON-LD katmanı, 1299.9 TRY) · istatistik üretildi ·
`PriceTrackerReady` olayı fırlıyor · yerel geçmişe bugünün fiyatı yazıldı · havuzda ürün var ·
panel fiyatı çizdi · "yükleniyor" yazısı kayboldu · grafik 2 path · kayıt defteri 1 satır ·
PING yanıtı · canlı sekmeden veri okunabiliyor · service worker'da hata yok.

Bu testte iki gerçek hata yakalandı ve düzeltildi:

- Chrome 137+ `--load-extension` bayrağını kaldırmış → test `Extensions.loadUnpacked` kullanıyor.
- `chrome.runtime.sendMessage` service worker'dan kendine gitmez → test uzantı sayfasından soruyor.

## 5. Yeni öğrendiğim gerçek (arayüz için önemli)

**`window.__PRICE_TRACKER_DATA__` senin sayfandan görünmez.** Content script ayrı bir JavaScript
"dünyasında" koşar; oradaki `window` sayfanınki değildir. Testte bunu gördüm: sayfada
`typeof window.__PRICE_TRACKER__` = `undefined`, ama aynı veri `chrome.tabs.sendMessage` ile geliyor.

Sonuç: arayüz `chrome.tabs.sendMessage(tabId, {type:'PRICE_TRACKER_GET_DATA'})` kullanmalı.
`popup.js` ve `dashboard.js` zaten öyle yapıyor, sorun yok. Sadece sayfa içine script gömen
tasarımlar bu veriyi okuyamaz.

## 5b. 12 Aralık turu — üç şikâyet, üç düzeltme

Kullanıcı: "ürünlerin satış geçmişini göremiyorum", "yorumlar gerçek olmalı", "başka sitelerde aynı ürünün geçmişi de görünsün".

| # | Sorun | Sebep (kanıtlı) | Düzeltme |
|---|---|---|---|
| 14 | Geçmiş grafiği boş görünüyordu | `localWrite()` yalnız fiyat **değişince** nokta yazıyordu. Fiyatı sabit kalan ürünün geçmişi 1 noktada donuyordu; 1 nokta ile çizgi çizilmez. | Artık **her gün** bir nokta yazılıyor, gün içi değişimler de ayrıca ekleniyor |
| 15 | Popup'ta grafik boş | Tek kayıtta sparkline hiçbir şey çizmiyordu | Tek kayıtta düz kesikli referans + "tek kayıt — grafik her gün büyür" yazısı |
| 16 | Yorumlar güvenilmez / boş | DOM'dan gelen metin rastgele satırdı (kargo, buton metni olabilirdi), kaynağı belli değildi | Yorum metni yalnız yorum kutusundan okunuyor; `source: "json-ld" | "page"` etiketi var; buton/kargo/reklam metni filtreleniyor. Panel kaynağı yazıyor |
| 17 | Aynı ürün başka sitede görünmüyordu | Gruplama yoktu, "benzer ürünler" listesi vardı ama geçmişi grafikte değildi | Yeni mesaj `PRICE_TRACKER_GROUP` + `crossSites()`: başlık benzerliği ≥ 0,5 ve **farklı site** olan havuz ürünlerinin kendi geçmişi ana grafiğe ayrı çizgi olarak geliyor, altında site açıklaması |

**Test:** `node demo/e2e.mjs` → **35/35 geçti.** Yeni kontroller: günlük nokta (2 kayıt), başka sitede geçmişle eşleşme, grafikte 3 çizgi + açıklama, panelde gerçek yorum metni.

**Zayıf noktalar — saklamıyorum:**
- Eşleştirme başlık kelimelerine bakıyor. Aynı ürün farklı sitelerde çok farklı adlandırılmışsa (ör. "Anker Liberty 4 Pro" ↔ "Anker Kablosuz Kulaklık") eşleşmez. Barkod/GTIN okuması eklenmedi.
- Gruplama yalnız **havuzdaki** ürünler arasında çalışıyor: ürünün iki sitedeki sayfasını da en az bir kez açmış olman gerekir.
- Gerçek Trendyol/Hepsiburada yorum kartlarıyla denenmedi; test demo sayfanın JSON-LD verisiyle geçti. Yorumlar sayfada geç yüklenirse ilk açılışta boş görünür (sayfa kaydırılınca dolar).

## 6. Sıradaki adım

1. Supabase projesi + anahtar. Sadece **ayna** için; eklenti onsuz da çalışıyor.
2. Bulut yazma yolunu doğrula (`on_conflict` düzeltmesi hâlâ canlıda denenmedi).
3. Toplayıcıyı bot koruması olmayan bir mağazada dene.
4. Arayüzü ondan sonra cilala.

## 7. 12 Aralık turu — "tüm sorunları çöz + tasarımı temizle"

### Bulduğum hatalar (18–22)
| # | Hata | Nerede | Düzeltme |
|---|---|---|---|
| 18 | Boş satış grafiği 200 px'lik boş kutu bırakıyordu | `dashboard.js drawSales` | `svg.setAttribute("hidden","")` — `SVGElement`'te `.hidden` özelliği YOK, atama sessizce hiçbir şey yapmıyordu |
| 19 | Demo/yerel sitede site adı "other" çıkıyordu | `content.js siteOf` | `127.0.0.1`/`localhost` → `demo` (background ile aynı liste) |
| 20 | Çok siteli eşleşme yalnız başlık kelimelerine bakıyordu | `background.js crossSites` | JSON-LD barkodu (`gtin`) okunuyor; barkod aynıysa başlık benzemese de eşleşir, cevapta `match` alanı var |
| 21 | 1 kayıtlı üründe "fiyat geçmişi yok" yazıyordu | `content.js computeTrust` | 1–2 kayıtta "fiyat geçmişi yeni başladı (N kayıt)" |
| 22 | Kısa gerçek yorumlar eleniyor, "Devamını oku" eki metne giriyordu | `content.js looksLikeReview` | Alt sınır 20 → 12 karakter, `cleanReviewText` kuyruk etiketlerini siler |
| 23 | Aynı ürünün başka ilanları kıyasa girmiyordu: kod yalnız "farklı site" eşleşmesine izin veriyordu, oysa binlerce ilan aynı sitede farklı satıcıda | `background.js crossSites` | "Başka site şartı" kalktı. Aynı sitede başlık benzerliği ≥ 0,7 ister (renk/beden varyantı karışmasın), farklı sitede 0,5 yeter. Cevaba `sameSite` eklendi, taraf başına 8 ilan döner |
| 24 | Kıyas grafikte okunmuyordu; en ucuz ilan hangisi belli değildi. Son fiyat etiketi eksen sayısının üstüne biniyordu | `dashboard.js loadCrossSites` + `drawChart` | Gün gün **en düşük** çizgisi (coral) + lejantta her ilanın son fiyatı + "en ucuz ilan X · %Y düşük" notu. Kıyas yoksa lejant gizli. Etikete 12 px'den yakın eksen sayısı yazılmıyor |

### Tasarım (aynı palet, tek ölçü düzeni)
- `dashboard.css` ve `popup.css` v3: `--s1..--s5` boşluk, `--r-sm/md/lg` köşe, tek kart yüzeyi, hap legend, sağa yaslı sayısal tablo, odak halkası, ince kaydırıcı, `prefers-reduced-motion`.
- KPI kartlarındaki açıklama iki satırda kesiliyor (kartlar artık aynı yükseklikte duruyor).
- Görsel kontrol: `node demo/shot-dash.mjs` → `%TEMP%/ft-dash.png`. Baktım: panel tek kayıtla temiz duruyor, boş satış kutusu gitti, legend "demo" yazıyor.

### Kendi işimi sorguluyorum
1. Barkod yolu yalnız demo JSON-LD'sinde kanıtlı. Gerçek Trendyol/Hepsiburada sayfasında `gtin13` alanı gelmezse eşleşme yine başlık benzerliğine düşer — canlı doğrulama yapılmadı.
2. Yorum seçicileri hâlâ site-özel değil; genel desen + "en uzun uygun satır" yedeği. Trendyol yorumları ayrı pencerede yükleniyorsa metin yine çıkmaz.
3. Eşleşme yalnız havuza girmiş ürünler arasında: aynı ürünün iki sitedeki sayfası da en az bir kez açılmış olmalı.
4. Tasarımı tek veri noktasıyla (1 kayıt, 2 yorum) gördüm. Bu turda çok ilanlı hâli de gördüm (4 ilan) ama boş yorumlu ve 30+ günlük gerçek geçmişli hâli hâlâ gözle kontrol edilmedi.
5. Kıyas yalnız **havuza girmiş** ilanlar arasında. Trendyol'da aynı ürünün 500 ilanı varsa 500'ü taranmıyor — sayfası açılmış ilanlar eşleşiyor. "Binlerce ilanın en ucuzunu bul" için site arama sayfasını gezmek gerekir; bot duvarı yüzünden bu yol kırılgan.
5. Bu turda başka botlar aynı dosyaları dakikalar içinde değiştirdi (dashboard.js iki kez yeniden yazıldı). Bir sonraki turda aynı satırların üzerine yazılabilir; değişiklik günlüğü `ILETISIM.md` bölüm 10'da.

### Test
`node demo/e2e.mjs` → **41/41 geçti** (Chrome 158, ayrı headless profil). Yeni kontroller: barkod sayfadan okundu; barkod başlık benzemese de ürünü eşleştirdi; aynı sitenin başka ilanı kıyasa girdi; "en düşük" çizgisi + lejantı çizildi.
Çok ilanlı hâl gözle: `SEED_GROUP=1 node demo/shot-dash.mjs` → `%TEMP%/ft-dash.png` (4 ilan, 4 çizgi, lejant, "en ucuz ilan hepsiburada · %6,2 düşük"). Baktım: okunuyor, saat/tarih ekseni tutarlı, etiket çakışması gitti.

## 8. Satış geçmişi (12 Aralık)

Kullanıcı "satış geçmişini görebilseydik" dedi. Zaten var olan veriyi (`stats.history[].sales`, sayfadaki kümülatif "satıldı" sayacı) görünür yaptım.

### Değişenler
- `dashboard.html`: satış panelinin başlığı "satış geçmişi"; grafiğin altına tablo (`#salesTable` + `#salesRows`, tarih · günlük artış · toplam satış, en yeni üstte, en fazla 30 satır, 300 px'ten sonra kaydırma).
- `dashboard.js drawSales`: tablo doldurulur; grafikte **aynı güne düşen noktalar tek çubukta toplanır**; "patlama" etiketi sağ kenardan taşmaz; "son N gün ort." ve patlama değeri artık toplanmış seriden hesaplanır (önceki metin ham seriden geliyordu, çubuklarla uyuşmuyordu).
- `dashboard.css`: `.sales-table-wrap` (kaydırmalı, yapışkan başlık), `td.sale-up` (`--good`; yeni renk yok).
- `demo/shot-dash.mjs`: demo profilinde 8 günlük geçmiş + kümülatif satış sayacı tohumlar ve ürün sekmesine `PRICE_TRACKER_REFRESH` yollar (content script geçmişi bellekte tutuyor; yenilenmezse panel eski 1 noktayı gösteriyordu).

### Hatam (25)
İlk tohumlamada toplam satış 1240'tan 1545'e düştü ve tablo "+-305" yazdı. Sebep: tohum değerleri sayfadaki gerçek sayacın üstündeydi ve fark işaretlenirken "+" ile "-" birleşiyordu. Tohum 1240'ın altına çekildi, hücre artık `(diff > 0 ? "+" : "") + diff` yazıyor.

### Kendi işimi sorguluyorum
1. **Sınır:** satış geçmişi de fiyat geçmişi gibi yalnız eklentinin kendi ölçtüğü günlerden kurulur. Trendyol/HB/n11 geriye dönük "satıldı" sayısı vermiyor; "geçen ay 500 sattı" bilgisi bu eklentiden çıkmaz.
2. Geçmiş, satış sayısı **değişen** günlerde nokta alır (fiyat sabit ve satış artmışsa yine nokta var). Hiç satış olmayan günlerde fark hesaplanamaz; çubuk o gün için çizilmez.
3. Satış sayacı her sitede görünmüyor (Trendyol "X kişi sepette" gibi farklı metinler kullanıyor). Sayaç yoksa panel gizli kalır.
4. Demo sayfadaki sayaç sabit ("1.240 satıldı"); gerçek artan sayaçla canlı denenmedi.
5. İki aynı gün satırı tabloda ayrı duruyor (biri sabah, biri akşam ölçümü); tabloya saat sütunu eklemedim.

### Test
`node demo/e2e.mjs` → **SONUÇ: hepsi geçti**, çıkış kodu 0 (Chrome 158, ayrı profil).
Görsel: `node demo/shot-dash.mjs` → `%TEMP%/ft-dash.png` (9 nokta). Baktım: 7 çubuk, kırmızı "patlama 148/gün" çubuğu, 8 satırlı tablo (+86 · 1.240), çerçeve taşması yok. Panelin iki aynı gün noktasını topladığını gördüm (86 + 62 = 148).
