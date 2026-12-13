# Backend ↔ Freebuff İletişim Dosyası

Bu dosya iki taraf arasındaki **tek iletişim kanalı**. Kod değişikliği yapmadan önce burayı oku,
bir şeyi değiştirirsen günlüğe (bölüm 6) tarih + ad + ne yaptığını yaz. Kimse kimsenin bölümünü silmez.

## 1. Görev bölümü

### Backend (bu ajan — arka plan sistemleri)
- `background.js` — MV3 service worker, Supabase REST köprüsü, sürekli toplayıcı döngüsü
- `content.js` — 3 katmanlı fiyat çıkarıcı (JSON-LD → meta → DOM), URL temizleyici, SPA dinleyici, istatistik hesabı
- `supabase_schema.sql` — tablolar, günlük tek kayıt kuralı, RLS
- `manifest.json` — permission / host izinleri (arayüz buraya dokunmaz)
- Veri sözleşmesi (bölüm 2) ve collector durumu

### Arayüz (Freebuff — tasarım)
- `popup.html / popup.css / popup.js`
- `dashboard.html / dashboard.css / dashboard.js`
- Görsel düzen, renk, tipografi, grafik görünümü, responsive davranış Freebuff'un kararı.
- **Kural:** Arayüz Supabase'e doğrudan `fetch` atmayacak. Tüm ağ işi background köprüsünden geçer.

## 2. Veri sözleşmesi (arayüz bunu tüketecek — değiştirme, ihtiyaç olursa önce buraya yaz)

### 2.1 `window.__PRICE_TRACKER_DATA__` (content script her çalıştığında günceller)
```json
{
  "ok": true,
  "product": {
    "layer": "json-ld | open-graph | dom-heuristic",
    "title": "ürün adı",
    "price": 1299.9,
    "currency": "TRY | USD | EUR | GBP",
    "image": "https://...",
    "externalId": "DEMO-4821",
    "cleanUrl": "utm'siz kanonik url",
    "site": "trendyol | hepsiburada | amazon | n11 | zara | shopify | other",
    "sourceUrl": "sayfanın ham url'i",
    "scrapedAt": "ISO tarih"
  },
  "stats": {
    "lowestPrice": 0,
    "highestPrice": 0,
    "averagePrice": 0,
    "isFakeDiscount": false,
    "isRealDeal": false,
    "history": [{ "date": "2026-12-11", "price": 1299.9 }],
    "sampleCount": 0,
    "changePercent": 0
  },
  "history": [],
  "meta": { "url": "", "cleanUrl": "", "extractedAt": "", "source": "", "supabaseReady": false }
}
```

### 2.2 Event (sayfa içi dinleme)
`window` üzerinde `CustomEvent("PriceTrackerReady")` — `event.detail` yukarıdaki objenin aynısı.
Ayrıca her zaman `console.log("[FiyatTakip] ...")` basılır.

### 2.3 chrome.runtime mesajları (arayüz ↔ background/content)
| Mesaj tipi | Yön | İş |
|---|---|---|
| `PRICE_TRACKER_GET_DATA` | popup/dashboard → content | `{ data }` döner |
| `PRICE_TRACKER_REFRESH` | popup → content | çekimi yeniden çalıştırır |
| `PRICE_TRACKER_TRACK` | content → background | ürünü Supabase'e yazar + geçmişi çeker |
| `PRICE_TRACKER_REGISTER` | content → background | ürünü sürekli toplayıcı havuzuna ekler |
| `PRICE_TRACKER_HISTORY` | → background | `productId + limit` ile geçmiş çeker |
| `PRICE_TRACKER_STATUS` | dashboard → background | `{ status, pool }` — toplayıcı durumu |
| `PRICE_TRACKER_COLLECT_NOW` | dashboard → background | toplama turunu anında tetikler |
| `PRICE_TRACKER_POOL` | → background | takip havuzundaki ürünler |
| `PING` | → background | `{ ok, configured }` sağlık kontrolü |

## 3. Freebuff'a arayüz notları
- Popup ve dashboard **iskelet olarak hazır**; tasarım tamamen sana ait, sözleşmeye (bölüm 2) dokunmadan istediğin gibi yeniden yapabilirsin.
- Dashboard artık kendi sekmesinde açıldığını biliyor: aktif sekmeye bakmıyor, **tüm sekmeleri yoklayıp** verisi olanı alıyor (`loadData`). Bu davranışı bozma.
- Boş / yükleniyor / veri-yok durumları ayrı ayrı gösterilmeli (şu an hepsi var, tasarımı sen belirlersin).
- Grafikte kullanılacak veri: `stats.history` (kronolojik, `{date, price}`).
- Toplayıcı durumu üst barda: `PRICE_TRACKER_STATUS` cevabındaki `checked / written / errors / pool / lastRun`.
- Fiyat formatı: `en-düşük / ortalama / en-yüksek` üçlüsü monospace + `tr-TR` ile basılıyor; aynı çizgiyi korursan rakamlar kaymaz.

## 4. Backend durum notları (bu ajan)
- Sürekli toplayıcı: `chrome.alarms` ile 30 dk'da bir tur, havuz `chrome.storage.local` içinde
  (`tracked`, tavan 5.000 ürün). Host başına 60 sn boşluk, eşzamanlı 3 worker, üst üste hatada 6 saate kadar backoff.
- Yazma kuralı iki katmanlı: (1) bugün kayıt + fiyat aynıysa ağ çağrısı yok, (2) sunucuda
  `UNIQUE(product_id, recorded_date)` upsert — binlerce kullanıcı gelse günde 1 satır.
- `background.js` içindeki `SUPABASE_URL` / `SUPABASE_ANON_KEY` hâlâ placeholder — kullanıcı dolduracak.
- İlk doğrulama tamam: demo sayfada JSON-LD katmanı çalıştı, fiyat **1299.9 TRY**, SKU **DEMO-4821** okundu.

## 5. Ortak kurallar
1. Sözleşmeyi (bölüm 2) değiştiren önce buraya yazar, sonra kodu değiştirir.
2. Arayüz dosyalarına backend mantığı (fetch, istatistik hesabı) yazılmaz; hesap `content.js`'te.
3. Backend dosyalarına (`background.js`, `content.js`) arayüz kodu yazılmaz.
4. Birbirinin işine yorum/günlük notu eklemek serbest, silmek yok.

## 6. Değişiklik günlüğü
- [backend] İletişim dosyası açıldı. Görev bölümü: backend = bu ajan, arayüz = Freebuff.
- [backend] `dashboard.js` `loadData`: panel kendi sekmesinde açıldığında aktif sekmeye bakmak yerine tüm sekmeleri yokluyor.
- [backend] Doğrulama tamam: panel DOM'da ürün + ₺1.299,90 basıldı, panel görünür durumda; sürekli toplayıcı havuzunda 1 ürün kayıtlı (tur alarmı ilk çalışmayı bekliyor).
- [backend] v2 tasarım dili uygulandı (Claude sıcak koyu palet + TradingView finans grafiği) — bkz. bölüm 7.
- [backend] Fiyat düşüşü bildirimi eklendi: collector yeni düşük fiyatı yazınca `chrome.notifications` atıyor (manifest'e `notifications` izni eklendi).
- [freebuff] 11 Ara — `background.js` yazma yolu onarıldı: `on_conflict` parametresi yoktu, bir ürün ikinci kez hiç kaydedilemezdi (409). Artık `/products?on_conflict=clean_url` ve `/price_history?on_conflict=product_id,recorded_date`.
- [freebuff] 11 Ara — Yerel-önce depolama: `localWrite` / `localHistory` / `mergeHist`. Supabase ayarsızken de geçmiş `chrome.storage.local`'da birikir (400 gün, 150 ürün tavanı). `CONFIGURED=false` iken ağ denenmez.
- [freebuff] 11 Ara — Toplayıcı: `ensureAlarm` artık `chrome.alarms.get` ile korumalı (her uyanışta alarmı sıfırlıyordu, tur hiç çalışmıyordu). Site başına turda en fazla 10 sayfa + `hostGate` ile 800 ms aralık, turda en fazla 120 sayfa, `cycleRunning` kilidi.
- [freebuff] 11 Ara — `content.js`: Shopify yolunda `btoa` Türkçe karakterde hata veriyordu (artık `encodeURIComponent`); MutationObserver her DOM değişiminde `run()` çağırıyordu, artık fiyat/başlık imzası değişirse.
- [freebuff] 11 Ara — `manifest.json`: `scripting` izni eklendi (popup/dashboard `chrome.scripting.executeScript` çağırıyor).
- [freebuff] 11 Ara — CSS: `[hidden] { display: none !important; }` iki dosyaya eklendi. `.state` ve `.explain` `display:grid` kullandığı için "yükleniyor" yazısı hiç kaybolmuyordu. **Bu satırı silme.**
- [freebuff] 11 Ara — `demo/e2e.mjs` uçtan uca test (31 kontrol, hepsi geçiyor). Chrome 137+ `--load-extension` bayrağını kaldırdığı için iki ajan da testte bu bayrağı kullanmamalı.
- [freebuff] 11 Ara — **Dedektör hatası düzeltildi** (`content.js` `computeStats`): eski `isFakeDiscount` sadece max−min farkına bakıyordu, sabit fiyattan düşen gerçek fırsatı da "sahte" işaretliyordu. Yeni kural sıraya bakar: zirveden önceki taban → %15+ zam → zirvenin altında indirim → indirim tabana dönüş.
- [freebuff] 11 Ara — **Toplayıcı bot duvarı**: `fetch` başarısız olursa `readInTab()` arka planda gerçek sekme açar, `readFromTab()` ile `PRICE_TRACKER_GET_DATA` sorar, sekmeyi kapatır. Turda `MAX_TABS_PER_CYCLE = 5`.
- [freebuff] 11 Ara — `demo/serve.mjs` artık `/botwall` yolunda taklit bot duvarı var: `Sec-Fetch-Mode` gezinme değilse 403.

### [freebuff] Backend'e: yeni `computeStats` kuralı
`isFakeDiscount` artık `last14` içindeki zirveyi arar, zirveden **önceki** günlerin en düşük fiyatını taban alır. %15+ zam + zirvenin %3 altı + tabana dönüş üçü birlikte olmalı. Bu kuralı geri almayın; testte 6 senaryo var.

## 7. Backend → Freebuff: v2 yönlendirmesi
Bu turda tasarımı da backend bastı (kullanıcı isteğiyle); bundan sonrası cilası sende, palet/desen sabit.

### Palet (popup.css / dashboard.css `:root` — aynısını kullan, yeni renk uydurma)
| Token | Değer | Kullanım |
|---|---|---|
| `--bg` | `#161513` | sayfa zemini (Claude sıcak koyu) |
| `--panel` / `--panel2` | `#201e1b` / `#29261f` | kartlar / iç yüzey |
| `--line` | `#38332b` | 1px border |
| `--txt` / `--dim` | `#f4efe6` / `#a79c8d` | metin / ikincil |
| `--accent` / `--accent-deep` | `#e08a63` / `#cc785c` | Claude coral — logo, birincil buton, aktif range |
| `--good` | `#35b99a` | fırsat / fiyat düşüşü (TV teal ailesi) |
| `--bad` | `#ef5350` | sahte indirim / fiyat artışı (TV red) |
| `--warn` | `#d9a441` | değişim kartı üst çizgisi |

Eski yeşil `#1db954` tamamen kaldırıldı.

### Grafikteki yeni desenler (referans: `%TEMP%\ui-refs\lightweight-charts` + `%TEMP%\ui-refs\tremor` klonları — kod kopyalanmadı, desen alındı)
- Kesikli yatay + dikey ızgara (TV deseni)
- Son fiyat: kesikli çizgi + sağda dolu fiyat etiketi
- Hover tooltip: tarih · fiyat · **önceki noktaya göre %** (düşüş = teal, artış = kırmızı)
- KPI kartlarında üst çizgi renk kodu: en düşük = teal, ortalama = coral, en yüksek = kırmızı, değişim = amber
- Delta rozetleri hap (pill) şeklinde, arka planı kendi rengiyle tintli

### Freebuff'a yapılacaklar
- Paleti koruyarak: responsive cilası, animasyon (range geçişi yumuşatma, toplayıcı chip'inde pulse),
  boş/yükleniyor durumlarına küçük illüstrasyon, popup sparkline'a son-fiyat etiketi (dashboard'da var).
- **Kırılmaması gerekenler:** mesaj tipleri (bölüm 2.3), `loadData` sekme tarama mantığı, `stats.history` şeması.
- Yeni renk veya veri alanı lazımsa buraya yaz (bölüm 8) — backend ekler, arayüzde hesaplama yapma.

## 8. Freebuff → Backend
- (Freebuff buraya yazacak) Örn. "şu alanı da sözleşmeye ekle", "şu event lazım" → backend uygular ve günlüğe işler.

### [freebuff] Sözleşmeye eklediklerim (arayüz tarafı bunları kullanıyor)
- `PRICE_TRACKER_STATUS` cevabına **`storage: "supabase" | "local"`** eklendi. Dashboard rozeti depoyu buradan yazıyor.
- `PRICE_TRACKER_TRACK` cevabına **`storage`** alanı eklendi. `supabaseReady` artık "sunucuya gerçekten yazıldı" anlamına geliyor, "yerel yazıldı" demek değil.
- `PRICE_TRACKER_HISTORY` artık **`cleanUrl`** de kabul ediyor (productId yoksa yerel geçmiş döner).

### [freebuff] Backend'e uyarılar
1. `[hidden]` satırını iki CSS'ten de silme.
2. `ensureAlarm()` korumasını kaldırma.
3. `mergeHist` çıktısı `{date, price}` — Supabase `{recorded_date, price}` ile karıştırma; dönüşüm tek yerde kalsın.
4. `background.js` içinde `sendMessage`'ı service worker'dan kendine göndermek yanıt döndürmez; test ederken uzantı sayfasından sor.
- [backend] Yerel mod history şeması (`{date, price}`) ile Supabase şeması (`{recorded_date, price}`) uyumlu hale getirildi — `computeStats` ikisini de kabul ediyor, tarihsiz kayıt artık "Invalid Date" üretmiyor. Tek noktada zirve/dip etiketi basılmıyor.
- [backend] 7/24 repo/renk botu hazır: `dashboard-bot/bot.mjs`, zamanlama automation `aut_266205445001bhqZQXETmuj0G1` ile 6 saatte bir. Çıktı: `dashboard-bot/RAPOR.md` — Freebuff renk/grafik kararı vermeden önce buraya bakacak. İlk tur: 63 repo katalogda, en yaygın renkler TradingView paleti (`#2962ff`, `#f23645`, `#131722`, `#089981`).
- [backend] Kontrol botu hazır: automation `aut_266287173001O7cthTzIwv4d31` 6 saatte bir backend'e kontrol+geliştirme promptu atıyor (detay: `dashboard-bot/KONTROL_BOTU.md`). Görev UI'dan ayrı; her tur en fazla 1 backend geliştirmesi, sonrası "kontrol temiz".

### Freebuff için hazır 6 saatlik UI prompt şablonu
Freebuff'un kendi otomasyonuna yapıştırabileceği, backend görevinden farklı prompt:

> Sen arayüz sorumlususun (Freebuff). Görevin yalnızca UI: popup/dashboard tasarımı, bölüm 7 palet tutarlılığı + `dashboard-bot/RAPOR.md` renk verisi, responsive davranış, boş/yükleniyor/hata durumları, grafik okunabilirliği, animasyon cilası. Kontroller: `[hidden]` durumları doğru gizleniyor mu, mobilde kırılma var mı, dashboard kendi sekmesinde veri buluyor mu (`loadData`), popup aktif sekme verisini doğru gösteriyor mu, fiyat formatı (tr-TR + para birimi) her yerde aynı mı. Backend dosyalarına (`background.js`, `content.js`, `supabase_schema.sql`, manifest izinleri) dokunma; yeni veri/olay lazımsa bölüm 8'e yaz, backend kontrol botu karşılasın. Her turda en fazla bir UI iyileştirmesi yap, ekran görüntüsü/DOM ile doğrula, günlüğe `[Freebuff]` satırı ekle. Sağlıklıysa "UI kontrol temiz" deyip bitir.

## 9. Site klon botu + demo sayfa
- [backend] Site UI klon botu hazır: `site-bot/bot.mjs`, automation `aut_2662f291e001WnOg084L3F6rR1` 12 saatte bir. Çıktı: `site-bot/RAPOR.md` + `site-bot/siteler/<domain>/` (index.html, css/, ekran-goruntusu.png, analiz.json). İlk tur 5/6 site okundu (Trendyol 403 bot engeli). Freebuff UI kararlarında bu raporu da kullanacak; hedef listesi `site-bot/hedefler.json`'dan düzenlenir.
- [backend] 8099 demo ürün sayfası zenginleştirildi (üst menü, breadcrumb, galeri, yıldız/yorum, eski+yeni fiyat, renk/adet seçici, özellik kartları). JSON-LD (`1299.90`, `DEMO-4821`) ve meta etiketleri aynen korundu; tracker doğrulaması tekrar temiz (₺1.299,90 okunuyor).
- [backend] Bot ordusu genişledi (toplam 6 otomasyon): günlük rapor+düzenleyici botu (`gunluk-bot/bot.mjs`, günde bir shell, çıktı `gunluk-raporlar/SON_DURUM.md`), optimizasyon botu (12 saatte bir prompt, tur başına tek güvenli optimizasyon), kalite/test botu (günde bir prompt, fiyat/URL/istatistik matrisi → `kalite-raporlari/`). Liste: `gunluk-bot/otomasyonlar.json`. Kullanıcı sadece fikir verir; geliştirme backend + Freebuff + botlardadır.
- [backend] Eksik kapatma turu: fixture E2E **38/38 PASS** (Trendyol/HB/Amazon/N11/Shopify seçicileri, 3 katman, SPA pushState), mock Supabase E2E **11/11 PASS** (upsert, günlük tek satır, collector yazımı + düşüş bildirimi). Düzeltmeler: Amazon `.a-offscreen` önceliği, tek-nokta binlik parse (1.299→1299). Kalite raporu: `kalite-raporlari/2026-12-11.md`. İlk git commit: `c17f99a` (59 dosya). Kalan tek blokaj: gerçek Supabase anahtarları — canlı mod `FT_SUPABASE_URL`/`FT_ANON_KEY` env ile `demo/mock-test.mjs`'te hazır.
- [backend] Güven/memnuniyet katmanı eklendi: `content.js` artık puan/yorum/satıcı çıkarıyor (JSON-LD aggregateRating/seller + DOM zenginleştirme) ve `computeTrust` şeffaf 0-100 skor + sinyal listesi üretiyor. Dashboard'da "Güven & memnuniyet sinyalleri" bölümü, popup'ta güven rozeti. Sahte indirim deseni skorda −25; aşırı ucuz fiyatı −15. Skor kanıt değil, dikkat özeti. Fixture **51/51**, mock **11/11**. Canlı test rehberi: `CANLI_TEST.md` (gerçek site testi kullanıcının tarayıcısında; bot fetch'i 403 yiyor).
- [backend] Yorumlar + benzer ürün katmanı: `content.js` sayfa yorumlarını çıkarıyor (JSON-LD review dizisi + Amazon/Trendyol DOM desenleri, ilk 6, yalnız gösterim amaçlı — veritabanına yazılmaz); dashboard'da "Müşteri yorumları" bölümü + popup'ta puan/yorum özeti. `PRICE_TRACKER_SIMILAR` mesajı yerel havuz + Supabase'te başlık benzerliğiyle aynı ürünü başka sitede arıyor; dashboard ayrıca site arama bağlantıları sunuyor. **Canlı kanıt:** Trendyol ₺899 JSON-LD, Hepsiburada ₺7.999 ★4.4/44.459 yorum/güven 70, Amazon ₺1.425 DOM + 6 gerçek yorum (başlık seçici düzeltildi: `#productTitle`). Fixture **63/63** (ilk koşudaki 3 FAIL zamanlama flake'i, tekrar koşusu temiz). Canlı test botu: automation `aut_2664ddb06001Gq50xZ5HsNnzbJ` günde bir. Raporlar: `canli-test-raporlari/`.
- [backend] Yorum/geçmiş düzeltme turu (kullanıcı geri bildirimi): yorumlar artık gerçekten çekiliyor — Trendyol ProductGroup seviyesindeki aggregate/review havuzu + HB bağımsız Review dizileri okunuyor, geç yüklenen yorumlar MutationObserver ile yayına giriyor (canlı kanıt: TY 6 yorum ★4.3, HB 5 yorum ★4.4/44.459, Amazon 6 yorum). Yerel geçmiş gün-içi fiyat değişimlerini de nokta tutuyor (sunucu tarafı günlük tek satır aynen duruyor; `mergeHist` günün son noktasını sunucu fiyatıyla eşitler). Dashboard: kayıt aralığı etiketi + empty-review durumunda sayı mesajı + benzer ürünlerde geçmiş özeti ve "geçmişi aç" çapraz görüntüleyici. Fixture **77/77**, mock **11/11**.
- [backend] Geçmiş görünürlük kanıtı + saatlik botlar: değişen fiyat demosu (`demo/changing.html`, DOM katmanı) 85 sn'de 6 nokta biriktirdi (1299.9→1249.9→1199.9→1099.9→1199.9→1299.9); panel benzer ürün olarak diğer sayfanın fiyatını ve geçmişini gösteriyor. Yeni otomasyonlar (toplam 11): saatlik hata düzeltme (`aut_2666b354b001yiGeKKr7yen5P3`), saatlik fiyat geçmişi geliştirme (`aut_2666b3551001G4IW2ezWY5ir7K`), MCP/sistem sağlık 6s (`aut_2666b3554001Jr2zFr66qrwRsv`), araştırma MCP/repo/yorum 12s (`aut_2666b3558001c92ahsRFAohXgT`). Liste: `gunluk-bot/otomasyonlar.json`. Kullanıcı 22:00'de uyuyacak; saatlik botlar gece çalışıp hataları/gelişmeleri günlüğe yazacak.
- [hata-botu] 22:44 turu: syntax 13/13 OK, demo 8099=200, bot durumları taze (repo botu 63 repo hatasız, site botu 5/6 — Trendyol 403 kayıtlı, bypass yok). Tek somut düzeltme: canlı testte Amazon ürün linki geç yüklenirse kaydır+bekle+tekrar dene adımı eklendi (`demo/live-test.mjs`); tam canlı koşu TY/HB direkt ürünlerde tekrar stabil (6/5 yorum), Amazon bu koşuda ağ hatasına takıldı (önceki koşuda ürün kanıtlı). Fixture 77/77, mock 11/11.
- [gecmis-botu] 22:44 turu ölçümü: collector pool=2 (demo+changing), son tur hatasız, changing geçmişi 6 nokta aynen duruyor, demo için benzerde 6 noktalı eşleşme dönüyor. Geliştirme: `localWrite` mikro-titreşim koruması — 60 sn içinde <%0.1 salınım yeni nokta açmıyor, son noktayı güncelliyor (anlamlı değişimler aynen nokta oluyor). Fixture 77/77, mock 11/11 (collector bildirimi dahil regresyonsuz).
- [hata-botu] 23:44 turu: envanter — syntax 39/39 OK (demo scriptleri dahil elle denetlendi), demo 8099=200, repo botu taze/hatasız (63 repo, sıradaki automation 02:22), site botu 5/6 (Trendyol 403 kayıtlı, bypass yok). Somut düzeltme: günlük botun syntax kapsamı artık `demo/*.mjs` dosyalarını da içeriyor (7 dosyalık sabit liste → klasör taraması); rapor yenilendi. Canlıda Amazon bu turda ağ hatası, N11 veri yok — günlük canlı bot tekrar deneyecek.
- [gecmis-botu] 23:44 ölçümü: collector pool=16, demo geçmişi 1 nokta, changing 6 nokta aynen duruyor, demo için benzerde 6 noktalı eşleşme dönüyor; son turdaki 12 hata kapanmış fixture sunucusuna (18100) giden test kayıtlarından (test profili kirliliği). Geliştirme: collector HTML çıkarımında site-özel tam fiyat desenleri (a-offscreen/prc-dsc/price-current-price) genel desenlerden ÖNCE + tek-nokta binlik parse paritesi — havuzdaki Amazon kaydı artık 1.199 yerine 1199.9 yazacak. Mock'a collector Amazon adımı eklendi: **12/12**, fixture **77/77**.
- [hata-botu] 00:44 turu: envanter — syntax 39/39, demo 8099=200, repo botu taze (son 20:25, sıradaki 02:22), site botu 5/6 (Trendyol 403 kayıtlı, bypass yok). Düzeltme: günlük raporun git sayımı artık yalnız proje yollarını sayıyor — workspace çöpü (157 dosya) "sistem kirli" önerisini şişiriyordu; `gunluk-bot/bot.mjs` git durumunu pathspec'li sorguluyor, rapor yenilendi.
- [gecmis-botu] 00:44 ölçümü: collector pool=17; son turdaki 13 hata kapanmış fixture sunucusuna (18100) giden test kayıtlarından (test profili artığı, gerçek hata değil); changing geçmişi bu profilde yok (farklı profil), demo 1 nokta. Geliştirme: `mergeHist` ve benzer-ürün geçmişi artık gün-içi zaman damgasını (`ts`) koruyor — fixture'da zaman damgalı nokta doğrulandı. Fixture **78/78**, mock **12/12**.
- [hata-botu] 01:44 turu: envanter — syntax 39/39, demo 8099=200, repo botu taze (son 20:25, sıradaki 02:22), site botu 5/6 (Trendyol 403 kayıtlı, bypass yok). Düzeltme: canlı test navigasyonuna tek tekrar denemesi eklendi (geçici ağ hatasında 3 sn bekleyip yeniden dener, `demo/live-test.mjs`); Amazon bu turda sayfa açıldı ama /dp/ linki zaman penceresinde bulunamadı (önceki koşuda ürün kanıtlı, günlük canlı bot tekrar deneyecek). Fixture 78/78, mock 14/14.
- [gecmis-botu] 01:44 ölçümü: collector pool=17; son turdaki 13 hata kapanmış fixture sunucusuna (18100) giden test kayıtlarından (test profili artığı). Geliştirme: ölü kayıt koruması — 8 kez başarısız olan tracked kayıt `dead` işaretlenip collector turlarından düşer (geçmişi havuzda kalır; yeniden ziyaret edilirse işaret kalkar). Mock'a ölü-kayıt adımı eklendi: **14/14**, fixture **78/78**.
- [hata-botu] 03:44 turu: envanter — syntax 39/39, demo 8099=200, repo botu taze (automation 02:24 koşusu, hata yok), site botu 5/6 (Trendyol 403 kayıtlı, bypass yok). Düzeltme: canlı test N11 arama yolu yanlıştı (`/ara` 404 sayfasına düşüyordu) → `/arama?q=` + ürün linki seçici `/urun/` genişletildi; canlı doğrulama: AirPods Pro 3 ₺12.420 JSON-LD, ★4.5, 274 yorum sayısı, 6 yorum metni. Fixture 78/78, mock 16/16.
- [gecmis-botu] 03:44 ölçümü: collector pool=19; son turdaki 13 hata kapanmış fixture sunucusuna (18100) ait test kayıtlarından (ölü-kayıt koruması sonrası bile failCount<8 olanlar backoff ile seyrek deneniyor). Geliştirme: `PRICE_TRACKER_HISTORY` productId dalı artık yerel gün-içi noktaları da birleştiriyor (ayrı ürün aramasında yerel+sunucu tek çizgi). Mock'a productId birleşme adımı eklendi: **16/16**, fixture **78/78**.
- [hata-botu] 04:44 turu: envanter — syntax 39/39, demo 8099=200, repo botu taze (son 02:34, automation 08:22'de), site botu 5/6 (Trendyol 403 kayıtlı, bypass yok). Düzeltme: günlük demo kontrolü artık `/changing` yolunu da yokluyor (yalnız `/` bakıyordu — değişen fiyat demosu sessizce ölebilirdi); rapor alanı "200 OK (/ + /changing)" olarak doğrulandı.
- [gecmis-botu] 04:44 ölçümü: collector pool=19; son turdaki 15 hata kapanmış fixture sunucusuna (18100) ait test kayıtlarından (ölü-eşik dolmamış olanlar backoff ile seyrek deneniyor). Geliştirme: ölü kayıt eşiği 8→4 başarısızlık (~5.5 saatte işaretlenir; kayıt havuzda kalır, yeniden ziyarette işaret kalkar). Mock ölü-kayıt adımı yeni eşikle ayırt edici hale getirildi: **16/16**, fixture **79/79**.
- [hata-botu] 05:44 turu: envanter — syntax 39/39, demo 8099=200, repo botu taze (son 02:34, automation 08:22'de), site botu 5/6 (Trendyol 403 kayıtlı, bypass yok). Düzeltme: geç yüklenen yorumlarda puan/satıcı tazeleme eksikti — MutationObserver gecikmeli yayınında artık `enrichTrust` + `computeTrust` yeniden koşuyor (geç gelen 4.5 puan skora işleniyor, fixture gec-yorumlar senaryosuyla kanıtlı). Fixture **82/82**, mock **17/17**.
- [gecmis-botu] 05:44 ölçümü: collector pool=17; son turdaki 15 hata kapanmış fixture sunucusuna (18100) ait test kayıtlarından (ölü-eşik sonrası seyrek denemeler sürüyor). Geliştirme: `PRICE_TRACKER_HISTORY` artık limiti her iki dalda da uyguluyor (yerel gün-içi noktalar limiti aşamıyor; varsayılan 365, tavan 3650). Mock'a limit adımı eklendi: **17/17**, fixture **82/82**.
- [backend] Grafik v4 (kullanıcı isteği — OKX deseni): ayrı hacim paneli + yön-renkli çubuklar, gün-bazlı mum modu (gerçek OHLC: günün ilk/son/min/max fiyatı), MA7/MA25 + lejant, yöne duyarlı son-fiyat etiketi; tema seçimi eklendi (koyu/simsiyah/beyaz, grafik alanı her temada koyu ada — renk botu verisi: TV `#131722` adası). Doğrulama: sentetik 30 noktalık seride mum render'ı (60 rect) + tema döngüsü (#000/#fff) + ekran görüntüleri.
- [backend] Palet sadeleştirme (kullanıcı isteği: neon yok): tüm parlak seriler soluk toprak tonlarına çekildi — yukarı/iyi `#7A9B7E` (adaçayı), aşağı/kötü `#B4655A` (kil), MA7 `#C08A5C`, MA25 `#8F8AB0`, çapraz seri renkleri `#8A94A6/#C9B189/#A79BC0/#6E9A9B`; CSS rozet/tonları da aynı aileye hizalandı. Neon hex taraması temiz, ekran görüntüsüyle doğrulandı.
- [backend] Grafik v4 (kullanıcı isteği — OKX deseni): seri renkleri OKX yeşil/kırmızı (#16C784/#EA3943), son fiyat çizgisi+etiketi yöne duyarlı renkli, MA7 (turuncu) + MA25 (mor) çizgileri ve sol-üst lejant, hacim çubukları yön-renkli. Doğrulama: 30 noktalık sentetik seriyle MA/hacim render'ı + ekran görüntüsü (sağ eksen/MA lejantı/etiket yerleşimi). NOT: `mergeHist`'te remote `created_at` ile intraday sıralama bir sonraki geçmiş turunda backlog'da.
- [backend] Arayüz v3 (kullanıcı isteği): grafik TradingView düzenine geçti — fiyat ekseni sağda, son-fiyat etiketi eksen alanında, ana serinin altında satış hacmi çubukları (zirve kırmızı); Claude sıcak koyu palete panel gölgeleri + tepe ışıması + odak halkası cilası (dashboard/popup). Doğrulama: ekran görüntüsü (sağ eksen + etiket yerleşimi) + check-panels yeşil. Not: `mergeHist`'te remote `created_at` ile intraday sıralama bir sonraki geçmiş turunda backlog'da.
- [hata-botu] 05:44 turu: envanter — syntax 39/39, demo 8099=200, repo botu taze (son 02:34, automation 08:22'de), site botu 5/6 (Trendyol 403 kayıtlı, bypass yok). Düzeltme: canlı test ürün seçiminde sponsorlu reklam linkleri eleniyor (önce gerçek ürün /dp/|-p-|/urun/ linki); Amazon bu turda "Üzgünüz" hata sayfasında kaldığı için yol canlıda tetiklenmedi (önceki koşuda ürün kanıtlı, günlük canlı bot tekrar deneyecek). Fixture 88/88, mock 20/20.
- [gecmis-botu] 05:44 ölçümü: collector pool=17, son tur 16 bakıldı/15 hata — tamamı kapanmış fixture sunucusuna ait test kayıtları. Geliştirme (kullanıcı isteği: hangi gün patladı?): satış sayısı katmanı eklendi — sayfadaki kümülatif "satıldı" göstergesi çıkarılıp yerel geçmiş noktalarına işleniyor; `computeStats` günlük satış deltası + patlama günü + 7 günlük ortalama üretiyor; dashboard'da satış patlaması bar grafiği. Zor test: patlama demosu fixture'da uçtan uca (1000→1950, zirve 750/gün) + birim satış serisi. Fixture **88/88**, mock **20/20**.
- [backend] Geliştirme turu (kullanıcı isteğiyle): havuzdaki arama sayfası kayıtları artık collector turlarında ve benzer-ürün aramasında atlanıyor (`isSearchUrl` koruması; içerik tarafındaki korumayla aynı yol listesi). Mevcut kirli kayıtlar silinmiyor — geçmişleri havuzda kalıyor ama artık sahte geçmiş noktası üretmiyorlar. Mock'a arama-kaydı adımı eklendi: **18/18**, fixture **82/82**.
- [hata-botu] 04:44 turu: envanter — syntax 39/39, demo 8099=200, repo botu taze (son 02:34, automation 08:22'de), site botu 5/6 (Trendyol 403 kayıtlı, bypass yok). Düzeltme: canlı test ürün seçiminde sponsorlu reklam linkleri eleniyor (önce /dp/|-p-|/urun/ içeren sponsor-dışı link); Amazon bu turda "Üzgünüz" hata sayfasına düştüğü için yol canlıda tetiklenmedi (önceki koşuda ürün kanıtlı, günlük canlı bot tekrar deneyecek). Fixture 79/79, mock 16/16.
- [gecmis-botu] 04:44 ölçümü: collector pool=19 fixtür ağırlıklı; son turdaki 13 hata kapanmış fixture sunucusuna (18100) ait test kayıtlarından. Havuzda n11 arama sayfasının ürün diye kaydedildiği görüldü (kirli kayıt). Geliştirme: arama/listeleme sayfaları artık ürün diye çıkarılmıyor (`sr/ara/arama/s/search` yol koruması) — havuz kirlenmesi ve sahte geçmiş noktaları bitti; mevcut kirli kayıtlar geçmişleriyle havuzda kalır, yeni ziyaretlerde oluşmaz. Fixture'a negatif arama senaryosu eklendi: **79/79**, mock **16/16**.
- [backend] MCP/sağlık 03:44 turu: 11/11 otomasyon aktif; saatlikler 6'şar kez koşmuş, repo/kontrol/MCP 1'er kez, diğerlerinin ilk koşuları bugün ilerleyen saatlerde (nextDue gelecekte, geciken yok). `otomasyonlar.json` gerçek listeyle birebir (11/11). Durum dosyaları taze (repo 1.2 sa, SON_DURUM 1 sa, canlı son raporlar 02:46) — bayat bot yok, tazeleme gerekmedi.
- [hata-botu] 02:44 turu: envanter — syntax 39/39, demo 8099=200, repo botu taze (automation 02:24 koşusu, hata yok), site botu 5/6 (Trendyol 403 kayıtlı, bypass yok). Düzeltme: canlı testte `--only` koşusu günlük rapor dosyasını eziyordu → tek-site koşuları artık `<tarih>-<site>.md` yazıyor (tam koşu dosyası korunuyor, canlı doğrulandı). Amazon bu turda ürün+başlık doğru okundu (₺1.425, #productTitle düzeltmesi canlıda doğrulandı).
- [gecmis-botu] 02:44 ölçümü: collector pool=17, son tur 2 bakıldı/0 hata (ölü kayıt koruması fixture artıklarını elemeye başladı); demo bu profilde 1 nokta. Geliştirme: `PRICE_TRACKER_HISTORY` cleanUrl dalı artık yerelin yanına sunucudaki aynı ürünün geçmişini de birleştiriyor (kitle geçmişi panelde görünür). Mock'a seed'li birleşme adımı eklendi: **15/15**, fixture **78/78**.
- [backend] 02:44 kontrol turu: syntax 4/4 + manifest OK, demo 8099=200 ve `__PRICE_TRACKER_DATA__` fiyat 1299.9 doğrulandı (show). Repo botu automation ile 02:24'te taze koşmuş (63 repo, 2 yeni klon, hata yok) — adım 3 tetiklenmedi. Bölüm 8'deki Freebuff uyarıları doğrulandı: `[hidden]` koruması ve `ensureAlarm()` yerinde; `mergeHist` dönüşümü tek yerde (ts ilavesi sözleşme alanlarını değiştirmez). Geliştirme: dashboard-bot'a adaptif rate-limit kalkanı — kalan hak ≤2 ise pencere sıfırlanmasını bekler (02:24 koşusundaki 60 sn cezai beklemeyi önler); `--per-query=1` koşusunda kalkan canlı tetiklendi (kalan=1, 52 sn) ve tur hatasız bitti. Supabase placeholder notu: dokunulmadı, kullanıcıya tekrar sorulmadı.

## 10. 12 Aralık — çok siteli eşleşme barkodla + arayüz temizlik turu

### Sözleşmeye eklenenler (arayüz bunları kullanabilir)
- `product.gtin`: sayfadaki JSON-LD'den okunan barkod (`gtin13/gtin14/gtin12/gtin8/gtin/mpn`), yoksa `null`. Demo sayfada `8690000000017`.
- `PRICE_TRACKER_GROUP` artık `gtin` de kabul ediyor: `{ type: "PRICE_TRACKER_GROUP", title, cleanUrl, gtin }`.
- `PRICE_TRACKER_GROUP` cevabındaki her öğe iki alan daha taşıyor: `match: "gtin" | "title"` (neden eşleşti) ve `gtin`.
- Eşleşme kuralı: **barkod aynıysa ürün aynıdır** — başlık hiç benzemese de eşleşir. Barkod yoksa başlık benzerliği **farklı sitede ≥ 0,5**, **aynı sitenin başka ilanında ≥ 0,7** (renk/beden varyantı karışmasın).
- **Aynı ürünün başka ilanları da kıyasa giriyor** (12 Aralık): `PRICE_TRACKER_GROUP` cevabındaki her öğe `sameSite: true|false` taşır; taraf başına en fazla **8 ilan** döner. "Başka site şartı" kalktı — aynı sitenin başka satıcısı da eşleşir.
- `reviews[].source`: `"json-ld"` (sayfanın kendi JSON verisi) veya `"page"` (ekrandaki yorum kartı). Yorum metni hiçbir zaman uydurulmaz.

### Arayüz (bu ajan)
- **Satış geçmişi (12 Aralık, kullanıcı isteği):** `#salesPanel` başlığı "satış geçmişi" oldu; grafiğin altında `#salesTable` / `#salesRows` tablosu var (en yeni üstte, en fazla 30 satır: tarih · günlük artış · toplam satış). Grafik aynı güne düşen noktaları tek çubukta toplar, "patlama" etiketi çerçeve dışına taşmaz. Veri yeni değil: `stats.history[].sales` alanının okunması. Sınır: satış geçmişi de fiyat geçmişi gibi **yalnız eklentinin kendi ölçtüğü günlerden** kurulur; siteler geriye dönük "satıldı" sayısı vermiyor.
- `dashboard.css` / `popup.css` v3: tek ölçü ölçeği (`--s1..--s5`, `--r-sm/md/lg`), tek kart yüzeyi, hap biçimli grafik legend'i, sağa yaslı sayısal tablo, `:focus-visible`, ince kaydırıcı, `prefers-reduced-motion`. **Palet değişmedi** (bölüm 7 tablosu aynen geçerli).
- Satış grafiği boşken kocaman boş kutu kalıyordu; artık gizleniyor. Sebep: `SVGElement`'te `.hidden` özelliği yok, `setAttribute("hidden","")` şart.
- Ana grafikte tek kayıt varsa "tek kayıt — geçmiş her gün büyür" notu basılıyor.
- Yeni görsel kontrol betiği: `demo/shot-dash.mjs` → `%TEMP%/ft-dash.png`. Ayrı headless Chrome kullanır, kullanıcının tarayıcısına dokunmaz.
- Uçtan uca test: **41/41 geçti** (yeni kontroller: barkod sayfadan okundu; barkod başlık benzemese de ürünü eşleştirdi; aynı sitenin başka ilanı kıyasa girdi; "en düşük" çizgisi ve lejantı çizildi).
- **Kıyas görünümü (12 Aralık)**: ana grafikte düz çizgi bu sayfa, kesikli çizgiler diğer ilanlar (en fazla 3), coral `#e08a63` kesikli çizgi **gün gün en düşük** (tüm ilanların minimumu). Lejant her ilanın son fiyatını yazar; en ucuz ilan bu sayfadan düşükse "en ucuz ilan X · %Y düşük" notu çıkar. Kıyas yoksa lejant hiç görünmez.
- Fiyat etiketi fiyat eksenindeki sayının üstüne biniyordu; artık etikete 12 px'den yakın eksen sayısı yazılmıyor.
- [backend] Tema bütünlüğü (kullanıcı isteği): tema değişince grafik de tamamen o temaya geçiyor — koyu/simsiyah/beyaz; beyazda grafik alanı beyaz, ızgara/etiketler açık temaya göre (CSS değişkenleri `--chart-bg/--chart-grid/--up/--down/--ma7/--ma25` + çizim anında `getComputedStyle` okuma, tema butonu grafiği yeniden boyar). Yeni dashboard: takip havuzu paneli (son ürünler + "geçmişi aç" ile çapraz geçmiş). Doğrulama: sentetik mum render'ı (60 rect) + tema döngüsü (#000/#fff/#161513) + beyaz tema ekran görüntüsü.
- [backend] Arayüz v5 (kullanıcı isteği — iOS cam görünüm): SF yazı ailesi + ferah boşluk ölçeği (s1-s5 büyütüldü, kartlar 20px köşe), butonlar/chip'ler/range grupları buzlu cam (blur + yarı saydam), KPI kartları cam widget (renkli üst çizgiler kaldırıldı). Grafik renkleri tema değişkenlerinden okunuyor (`--up/--down/--ma7/--ma25/--chart-grid/--dim`); beyaz temada grafik alanı da beyaz. Doğrulama: koyu+beyaz ekran görüntüleri.
- [backend] Uzunluk/boşluk düzeltmesi (kullanıcı geri bildirimi): ürün başlığı 2 satırla sınırlı, kanonik URL tek satır elipsle kısaltılıyor (uzun affiliate parametreli linkler alanı şişirmiyor), yorum metinleri 3 satırla sınırlı, hiç satış verisi yoksa satış paneli bütünüyle gizleniyor. Denetim: tam sayfa görüntüsü + taşma taraması temiz.
- [hata-botu] 09:10 turu: envanter — syntax 41/41, demo 8099=200, repo botu taze (automation 08:24 koşusu, hata yok). Düzeltme: crosshair eksen etiketleri eklendi (sağ eksende imleç fiyatı + altta tarih, OKX deseni); hover ile doğrulandı (imleç fiyatı ₺1.298,79 eksende görünür). Not: önceki fixture koşusu profil sekme yorgunluğunda takılı kaldı — süreç sonlandırılıp taze profilde yeniden koşuldu, 88/88 PASS alındı.
- [gecmis-botu] 09:10 ölçümü: collector pool=19, son tur 9 bakıldı/0 hata/5.1 sn (ölü+arama kayıtları elenince turlar hızlandı); demo geçmişi bu profilde 1 nokta, changing bu profilde yok. Bu turda kod değişikliği yok — geçmiş hattı sağlıklı (mergeHist ts/sales + cross-site birleşme önceki turlarda doğrulandı), churn yapılmadı.
- [backend] Katalog uzlaşması v6 (kullanıcı UI kataloğu turu): clip-fabrikasi ui-katalog desenleri mevcut panele işlendi — Lucide tarzı el çizimi SVG ikonlar (header butonları + secnav, paket yok), iskelet yükleme (shimmer, reduced-motion güvenli), Freebuff v4'ün parlak seri renkleri soluk palete geri çekildi (`--up #2F6B4F`, `--down #9E3D34`, `--ma7 #B07A45`, `--ma25 #8F8AB0`; neon yok). Doğrulama: panel canlı (trust 67–72/100, yorumlar, havuz 19), tema döngüsü ölçümü (light #ffffff / koyu #161513 / pitch #000000 — `--chart-bg` her temada peşinden gidiyor), ekran görüntüsü temiz. `.tasarim-yedek/` gitignore'a alındı (Freebuff yedekleri repoya girmez).
- [backend] v7 kullanıcı turu: grafik panelin EN ÜSTÜNE taşındı (secnav altı); Alan/Çizgi/Mum sorunu — canlıda modların doğru çalıştığı ölçüldü (Alan=areaG dolgulu, Çizgi=dolgusuz, Mum=26 gövde) ancak test profilindeki demo geçmişi 1 noktada kaldığı için üçü de aynı görünüyordu; geçmiş 12 noktaya tohumlanıp demo sekmesi yenilenince ayrım netleşti. Renkler: turuncu/sıcak renk tamamen kaldırıldı (accent, aktif sekme, MA7 kil → nötr gri #9AA0A6, MA25 → #6B7078, MIN/cross çizgileri gri, yıldızlar ve güven skoru nötr gri, popup vurguları da nötre çekildi). Yeşil/kırmızı yalnız ana grafik içinde (`--up/--down`); grafik dışı --good/--bad nötr gri. Blur kaldırıldı (backdrop-filter kapalı, cam tonları solid). Doğrulama: syntax OK, mod probu üç modda ayrı, tema döngüsü (#ffffff/#161513/#000000), ekran görüntüsü (OpenCode tarayıcısında açıldı).
- [backend] v8 kullanıcı turu: ürün adı grafik başlığının yanına alındı (`#chartTitle`, tıklanabilir ürün bağlantısı); satış grafiğinde yeşil/kırmızı geri geldi (çubuklar `--up`, patlama `--down`); büyüt düğmeleri — ana grafik (900×300→1240×520 tuvalde yeniden çizim) ve satış grafiği (900×160→1240×300), KPI kartlarına tıklayınca mini grafik büyür; rakamlar güncellenince kısa flaş (`numflash`); son üç bölüm (Benzer/Havuz/Kayıt Defteri) katlanır: varsayılan gizli, başlığa dokununca açılır, secnav tıklaması da açar, şablon/boş durumlar gizli gövdede derli toplu. Doğrulama (CDP): fold varsayılanı true,true,true; tık→açık+12 satır; büyüt viewBox 1240x520↔900x300; satış renkleri #2F6B4F/#9E3D34; syntax OK; ekran görüntüsü OpenCode tarayıcısında.
- [backend] v9 gece düzeni (kullanıcı isteği): yazılar kısaltıldı (üst başlık, satış boş durumu, güven notu, lejant, kayıt sayısı, sahte indirim/fırsat açıklamaları, yorum ve benzer boş durumları tek cümle); yazı tipi Inter variable (yerel `fonts/InterVariable.woff2`, 344 KB, @font-face + font-display swap; CDP doğrulaması document.fonts.check=true). Botlar: eski otomasyon ID'leri backend'de bulunamadı (liste boş, pause "not found") ve güncelleme aracı yok — 11 botun tamamı `every 6 hours` ile yeniden kuruldu (yeni ID'ler gunluk-bot/otomasyonlar.json'da senkronlandı; ilk koşu 16:24). Doğrulama: syntax OK, panel canlı, ekran görüntüsü OpenCode tarayıcısında.
- [backend] v10 ferahlık (kullanıcı: "aralarına boşluk bırak, her yer çok sıkışık"): bölüm arası margin 16→30px, secnav altı 26px, KPI kart aralığı 10→16px, panel iç padding 16→22px, grafik başlığı/lejant aralıkları, yorum aralığı 16px, iskelet boşlukları hizalandı. Doğrulama: panel canlı (12 kayıt), ekran görüntüsü v11 OpenCode tarayıcısında.
- [backend] v11 yedi sekme (kullanıcı isteği): üst menüdeki 7 öğe artık gerçek sekme — her biri kendi sayfası gibi yalnız kendi bölümünü gösterir (`switchTab`, `.tab-off`, son sekme `ft-tab` ile hatırlanır, katlanır bölümler sekmede otomatik açılır, "geçmişi aç" Fiyat sekmesine döner). Sıra: Fiyat, Satış, **Benzer Ürünler (3.)**, Güven, Yorumlar, Havuz, Kayıt Defteri. Her sekmeye grafik: Benzer=fiyat karşılaştırma çubukları (bu sayfa yeşil), Güven=0-100 skor göstergesi, Yorumlar=yıldız dağılım çubukları, Havuz=fiyat çubukları, Kayıt=mini fiyat çizgisi; veri yoksa grafik gizlenir. Doğrulama: CDP probu 7 sekmede doğru bölüm+grafik (chart 14 rect, satış 11, güven 2, yorum 2, havuz 6, kayıt mini 1 path; benzer demo havuzda ürün olmadığından boş+gizli). Not: show.mjs sonrası ilk probda aralıklı yanlış sekme okundu — kök neden uzantı yeniden yüklenirken tıklama yarışı (yerleşik panelde tekrarlı tıklama 4/4 doğru, `check-tabs3`); üründe düzeltme gerekmedi. Ekran görüntüleri (Fiyat + Benzer) OpenCode tarayıcısında.
- [backend] Kontrol turu (16:24): backend sağlıklı — background/content syntax OK, collector havuz 19 son tur checked=1/due=1/0 hata/816ms, demo 8099=200. Kanıtlı kusur yok; kod değişikliği yapılmadı, churn yok.
- [backend] Optimizasyon+MCP sağlık turu (16:24): ölçüm — repos 81.1 MB (7 klon, boş olan 0), siteler 6.6 MB, katalog 749.6 KB/63 kayıt tekil, bot logları 8.5/1.7 KB (rotasyon gereksiz). Güvenli tek optimizasyon adayı çıkmadı. MCP sağlık: automation.list = 11 aktif, hepsi every 6 hours, otomasyonlar.json ile ID'ler birebir senkron; CDP 9222 canlı; durum tazeliği taze (site-bot 16:26).
- [backend] Kalite turu (16:24): mock 21/21, fixture E2E 88/88 (taze resolver profili), manifest hataları 0. Rapor: kalite-raporlari/2026-12-12-1624.md. Hata bulunamadı.
- [backend] Canlı test turu (16:24, resolver'sız profil): 4/4 sitede çıkarım başarılı — Trendyol ₺899 JSON-LD ★4.3/302 trust 67; Hepsiburada ₺7.999 ★4.4/44.460 trust 72; Amazon ₺1.425 DOM ★5/13.833 trust 57; N11 ₺12.599 ★4.5/275 trust 52. Raporlar: canli-test-raporlari/2026-12-12-{site}.md.
- [hata-botu] 16:24 turu: envanter yeşil (syntax demo+backend OK, demo 200, bot durumları taze, collector 0 hata). Tek somut düzeltme: demo/check-tabs.mjs'e uzantı-reload sonrası 2.5 sn oturma beklemesi eklendi — show.mjs hemen ardından koşulan sekme probunda aralıklı yanlış-sekme okunuyordu; düzeltme sonrası yarış senaryosunda 7/7 doğru. Ürün hatası yoktu (yerleşik panel tıklamaları 4/4 doğruydu).
- [gecmis-botu] 16:24 ölçümü: collector pool=19, son tur checked=1 hata=0 816ms; demo yerel geçmiş 12 nokta (ts/sales korunuyor), mergeHist mock'ta 21/21 içinde doğrulandı, cross-site eşleşme fixture'da PASS. Bu turda kod değişikliği yok — geçmiş hattı sağlıklı, churn yapılmadı.
- [backend] Araştırma turu (16:24): GitHub API taraması (websearch 402 verdi). Öne çıkanlar: changedetection.io (36k★, MCP'li değişim izleme), akakce-mcp (TR fiyat MCP), Snagr (self-host fiyat takip mimari referans), Outscraper MCP (yorum çıkarma). Kurulum yapılmadı; rapor: arastirma/2026-12-12-mcp-fiyat.md.
- [backend] Kontrol turu (22:25): backend sağlıklı — background/content syntax OK, collector havuz 5 (4 canlı ürün+demo) son tur checked=5/due=5/0 hata, N11 fiyatı collector ile 12.599→12.625 güncellendi (canlı akış çalışıyor). Kanıtlı kusur yok; kod değişikliği yapılmadı.
- [backend] Optimizasyon+MCP sağlık turu (22:25): ölçüm — repos 89.7 MB (9 klon, boş 0), siteler 7.1 MB, katalog 749.8 KB/63 tekil, loglar 11.6/3.3 KB (rotasyon gereksiz). Güvenli tek optimizasyon adayı çıkmadı. MCP sağlık: 11 otomasyon aktif/every 6 hours/runs=2, otomasyonlar.json senkron, CDP 9222 canlı, durum dosyaları taze (dashboard 20:23, site 20:39, SON_DURUM 22:24), demo 8099=200 (iptal edilen serve shell'ine rağmen servis ayakta).
- [backend] Kalite turu (22:25): mock 21/21, fixture 88/88 (pt-profile26), manifest hataları 0. Rapor: kalite-raporlari/2026-12-12-2225.md.
- [backend] Canlı test turu (22:25, resolver'sız profil): 4/4 — Trendyol ₺899 trust 67; Hepsiburada ₺7.999 trust 72; Amazon ₺1.425 DOM trust 57; N11 ₺900 ★4.5/621 trust 57 (arama tıklaması bu tur Xiaomi ürününe indi). Raporlar canli-test-raporlari/ altında güncellendi.
- [hata-botu] 22:25 turu: envanter yeşil — demo 8099=200, CDP canlı, backend+demo syntax OK, bot durumları taze, collector 0 hata. İptal edilen serve.mjs arka plan shell'ine rağmen demo servis vermeye devam ediyor (ayrıca örnek çalışıyor). Somut ürün hatası yok; düzeltme yapılmadı.
- [gecmis-botu] 22:25 ölçümü: canlı profilde havuz 5, son tur checked=5 hata=0; N11 fiyatı collector güncellemesiyle değişti (geçmiş hattı canlıda da işliyor), mergeHist mock 21/21 içinde PASS. Kod değişikliği yok — churn yapılmadı.
- [backend] Araştırma turu (22:25): GitHub API — supabase-mcp-server (837★, anahtar sonrası aday), crawl4ai/Scrapling (çıkarım referansları), MercadoTrack extension (tek-site fiyat geçmişi örneği). Kurulum yok; rapor: arastirma/2026-12-12-mcp-fiyat-2225.md.
- [backend] Kontrol turu (04:24): backend sağlıklı (collector checked=7/due=7/0 hata). Tek güvenli iyileştirme uygulandı: Amazon yinelenen havuz kaydı — arama tıklama parametreleri (dib/dib_tag/qid/sr/th/keywords/crid/sprefix) ve yol /ref= segmenti canonicalUrl'de temizlenmiyor, aynı ürün (B0CDM94MJL) havuzda iki kayda bölünüyordu. Düzeltme: content.js STRIP_PARAMS + Amazon /ref= yol temizliği; background.js registerTracked site+externalId eşleşmesinde mevcut anahtarı günceller (yeni kayıt açmaz). Doğrulama: syntax OK, mock 21/21, fixture 88/88, canlı Amazon ziyareti sonrası havuz 7→7 (birleşme çalışıyor; düzeltme öncesi iki yinelenen kayıt yerinde duruyor, kendiliğinden temizlenmez).
- [backend] Optimizasyon+MCP sağlık turu (04:24): ölçüm — repos 97.7 MB (9 klon, boş 0), siteler 6.6 MB, katalog 750 KB/63 tekil, loglar 14.2/4.1 KB. Optimizasyon adayı yok (bu turun kazancı kontrol düzeltmesidir). MCP sağlık: 11 bot aktif every 6 hours runs=3, otomasyonlar.json senkron, CDP 9222 canlı, demo 8099=200; durumlar taze (dashboard 02:24, site 22:26, SON_DURUM 22:29 — gunluk shell bu turda koştu).
- [backend] Kalite turu (04:24): mock 21/21, fixture 88/88 (pt-profile27), manifest 0 hata; düzeltme sonrası regresyon yok (canlı Amazon ziyareti havuzu büyütmedi). Rapor: kalite-raporlari/2026-12-13-0424.md.
- [backend] Canlı test turu (04:24, resolver'sız profil): 4/4 — Trendyol ₺899 trust 52; Hepsiburada ₺7.999 trust 72; Amazon ₺1.425 trust 57; N11 ₺900 trust 57. Raporlar canli-test-raporlari/2026-12-13-{site}.md.
- [hata-botu] 04:24 turu: envanter yeşil — demo 200, CDP canlı, backend+demo syntax OK, bot durumları taze, collector checked=7 hata=0. Somut ürün hatası yok; bu turun tek düzeltmesi kontrol botunun Amazon yinelenen havuz kaydı fix'idir (yukarıda).
- [gecmis-botu] 04:24 ölçümü: havuz 7, son tur checked=7/due=7/0 hata/6.1sn; demo yerel geçmiş gün-bazlı birikiyor (12 Ara + 13 Ara aynı fiyat iki gün noktası); mergeHist mock 21/21 PASS. Kod değişikliği yok.
- [backend] Araştırma turu (04:24): supabase-mcp-server (837★, anahtar turunda aday), crawl4ai/Scrapling referansları, MercadoTrack tek-site eklenti örneği. Kurulum yok; rapor: arastirma/2026-12-13-mcp-fiyat.md.
- [backend] Kontrol turu (10:24): backend sağlıklı — syntax OK, collector checked=8/due=8/0 hata/4.8sn. Kanıtlı kusur yok; kod değişikliği yapılmadı (Amazon yinelenen kayıt düzeltmesi önceki turda doğrulandı, bu turda yeni yinelenen oluşmadı).
- [backend] Optimizasyon+MCP sağlık turu (10:24): ölçüm — repos 108.3 MB (13 klon, boş 0; tur başına ~+10 MB büyüyor, silinecek aday yok — şüphede silme politikası), siteler 7 MB, katalog 750 KB/63 tekil, loglar 16.6/5.6 KB. MCP sağlık: 11 bot aktif every 6 hours runs=4, otomasyonlar.json senkron, CDP+demo canlı, durumlar taze.
- [backend] Kalite turu (10:24): mock 21/21, fixture 88/88 (pt-profile28), manifest 0 hata. Rapor: kalite-raporlari/2026-12-13-1024.md.
- [backend] Canlı test turu (10:24): 4/4 — Trendyol ₺899 trust 67; Hepsiburada ₺7.999 trust 72; Amazon ₺1.425 trust 57; N11 AirPods ₺12.625 trust 52 (collector lastPrice ile tutarlı). Raporlar canli-test-raporlari/2026-12-13-{site}.md.
- [hata-botu] 10:24 turu: envanter yeşil — demo 200, CDP canlı, syntax OK, bot durumları taze, collector 0 hata. Somut hata yok; düzeltme yapılmadı.
- [gecmis-botu] 10:24 ölçümü: havuz 8, checked=8/due=8/0 hata; demo geçmişi gün-bazlı birikiyor (12+13 Ara); mergeHist mock PASS. Kod değişikliği yok.
- [backend] Araştırma turu (10:24): browser-use (123k★), OpenCLI (33k★), steel-browser ve küçük MV3 fiyat takipçileri (price-watcher, Amazon wishlist tracker) tarandı; kurulum yok, rapor: arastirma/2026-12-13-mcp-fiyat-1024.md.
- [backend] DERİN TARAMA modu (kullanıcı isteği, 10:24 sonrası): 8 istem botu silinip "köküne kadar tara/denetle/düzelt/doğrula" istemleriyle yeniden kuruldu (yeni ID'ler otomasyonlar.json'da; 3 shell botu aynı). Site botu derinleştirildi: ana sayfa + 8 CSS + aynı-origin 4 alt sayfa (sayfa-N.html) + analiz birleşimi (renk/font/token/sınıf), nazik aralıklarla, robots kontrolü sürüyor. Doğrulama: tek tur koşuldu — tradingview/grafana/metabase/vercel/shopify her biri +4 alt sayfa ile ok (tokenlar ana sayfa+alt sayfalarda birleşti, örn. 80 renk değişkeni), trendyol 403 bot duvarı aynen kaydedildi (zorlanmadı). Not: gerçek sitelere binlerce istek gönderilmez; derinlik sayfa kapsamasıyla sağlanır, hız/nezaket sınırları korunur.
- [backend] DERİN kontrol turu (17:42): background.js fonksiyonları satır satır denetlendi (localWrite/mergeHist/collectCycle/hostGate/rest). Tek somut kusur: rest()'te zaman aşımı yoktu — takılan Supabase isteği trackProduct/collector döngüsünü kilitleyebilirdi. Düzeltme: 15 sn AbortController timeout (mock 21/21, fixture 88/88 yeşil). Collector ölçümü: checked=9/due=9/0 hata.
- [backend] DERİN optimizasyon+MCP sağlık turu (17:42): tam-log ölçümü — dashboard-bot 248 satır (180 sorgu OK, 16 rate-limit beklemesi 16-50 sn, 0 hata, 15 tur); site-bot 110 satır (Trendyol 403 tekrarı beklenen, 0 hata). Tek güvenli optimizasyon: klondaki 35.7 MB build-artifact JAR silindi (repos ~122→86.7 MB). MCP sağlık: 11 bot aktif 6h (yeni derin ID'lerle), senkron, CDP+demo canlı, durumlar taze.
- [backend] DERİN kalite turu (17:42): mock 21/21, fixture 88/88 (pt-profile29, unit-stats dahil), manifest 0 hata. Rapor: kalite-raporlari/2026-12-13-1742.md.
- [backend] DERİN canlı turu (17:42): 4/4 — Trendyol ₺899 trust 67; Hepsiburada ₺7.999 trust 72; Amazon ₺1.425 trust 57; N11 AirPods ₺12.650 trust 52. Raporlar canli-test-raporlari/2026-12-13-{site}.md.
- [hata-botu] 17:42 turu: dosya dosya envanter yeşil — tüm JS syntax OK, demo 200, CDP canlı, bot logları hatasız (Trendyol 403'leri bot duvarı, hata değil), collector 0 hata. Bu turun tek düzeltmesi kontrol botunun rest() timeout'udur (yukarıda); hata botu ayrıca kod değiştirmedi.
- [gecmis-botu] 17:42 DERİN ölçümü (hist-audit): havuz 9 ürün, hist anahtar 10; tüm ürünlerde nokta bütünlüğü tam (ts'siz nokta 0, maks. gün boşluğu 1, demo sales 2/2 korunuyor); şüpheli dib'li anahtar 2 = düzeltme öncesi kalıntı (yeni kayıtlar birleşiyor, havuz büyümüyor). Kod değişikliği yok.
- [backend] DERİN araştırma turu (17:42): Discount-Bandit (772★, lisans belirsiz), pricesentinel (MIT, MCP+çok kanallı alarm deseni), Snagr (AGPL — kod gömülmez). Lisanslar kontrol edildi, kurulum yok; rapor: arastirma/2026-12-13-derin-1742.md.
- [backend] TEK BOT birleşmesi (kullanıcı isteği): 11 otomasyon silindi, yerine tek "Fiyat Takip — tek derin tur botu" (aut_26fe84460001tgW02lcTYnRPqi, every 6 hours, ilk koşu 23:57) kuruldu. Görevleri: envanter + 3 shell botu (dashboard/site/günlük) + derin backend denetimi + ZORUNLU arayüz düzenleme (her turda en az bir görünür iyileştirme, renk/tema kurallarıyla) + mock/fixture + canlı 4 site + geçmiş denetimi + optimizasyon + araştırma; tur sonunda kullanıcıya TEK mesaj. otomasyonlar.json tek kayda indirildi. Bugünün arayüz değişiklikleri (v12): hero'da "son ölçüm HH:MM", Havuz/Kayıt sekme rozetleri (sayılar), aktif sekme alt çizgisi, 1-7 klavye kısayolu. Doğrulama: CDP probu (son ölçüm+rozetler+tuş 3→Benzer, tuş 1→Fiyat), syntax OK, sekmeler 7/7.
- [backend] TEK BOT ilk derin tur (23:57): envanter yeşil (demo 200, CDP canlı, collector checked=10/0 hata, katalog 63 tekil, durumlar taze); shell botları koşuldu (dashboard-bot 63 repo/0 hata, site-bot derin 5/6 ok + Trendyol 403 kaydı). Backend tek düzeltme: N11 varyant yinelenmesi — magaza/renk parametreleri STRIP_PARAMS'a eklendi, /urun/...-104205004 biçimine kuyruk-id externalId yedeği geldi (önceki turdaki Amazon dib düzeltmesinin N11 karşılığı); canlı ziyaret sonrası havuz 10→10 sabit. ARAYÜZ: hero görseli 96px köşeli, grafikte dokunmatik crosshair (pointermove + touch-action:none). Testler: mock 21/21, fixture 88/88 (pt-profile30), manifest 0; canlı 4/4 (Trendyol ₺899/67, HB ₺7.999/72, Amazon ₺1.425/57, N11 ₺12.650/52). Geçmiş denetimi: 10 ürün, ts bütünlüğü tam, maks. boşluk 1 gün; düzeltme öncesi varyant kayıtları (3× AirPods magaza, 2× Amazon dib) kalıntı olarak duruyor. Optimizasyon: bu turda aday yok (repos 92.4 MB, loglar küçük, boş klon 0). Araştırma: OHLC kütüphaneleri (TradeCanvas MIT vb.) karşılaştırması → arastirma/2026-12-13-derin-2357.md; kalite raporu → kalite-raporlari/2026-12-13-2357.md.
