# Development Log

Multi-bot coordination logbook from the development period. Historical entries remain in Turkish as originally written; new entries are appended in English.

---

# Backend â†” Freebuff Ä°letiÅŸim DosyasÄ±

Bu dosya iki taraf arasÄ±ndaki **tek iletiÅŸim kanalÄ±**. Kod deÄŸiÅŸikliÄŸi yapmadan Ã¶nce burayÄ± oku,
bir ÅŸeyi deÄŸiÅŸtirirsen gÃ¼nlÃ¼ÄŸe (bÃ¶lÃ¼m 6) tarih + ad + ne yaptÄ±ÄŸÄ±nÄ± yaz. Kimse kimsenin bÃ¶lÃ¼mÃ¼nÃ¼ silmez.

## 1. GÃ¶rev bÃ¶lÃ¼mÃ¼

### Backend (bu ajan â€” arka plan sistemleri)
- `background.js` â€” MV3 service worker, Supabase REST kÃ¶prÃ¼sÃ¼, sÃ¼rekli toplayÄ±cÄ± dÃ¶ngÃ¼sÃ¼
- `content.js` â€” 3 katmanlÄ± fiyat Ã§Ä±karÄ±cÄ± (JSON-LD â†’ meta â†’ DOM), URL temizleyici, SPA dinleyici, istatistik hesabÄ±
- `supabase_schema.sql` â€” tablolar, gÃ¼nlÃ¼k tek kayÄ±t kuralÄ±, RLS
- `manifest.json` â€” permission / host izinleri (arayÃ¼z buraya dokunmaz)
- Veri sÃ¶zleÅŸmesi (bÃ¶lÃ¼m 2) ve collector durumu

### ArayÃ¼z (Freebuff â€” tasarÄ±m)
- `popup.html / popup.css / popup.js`
- `dashboard.html / dashboard.css / dashboard.js`
- GÃ¶rsel dÃ¼zen, renk, tipografi, grafik gÃ¶rÃ¼nÃ¼mÃ¼, responsive davranÄ±ÅŸ Freebuff'un kararÄ±.
- **Kural:** ArayÃ¼z Supabase'e doÄŸrudan `fetch` atmayacak. TÃ¼m aÄŸ iÅŸi background kÃ¶prÃ¼sÃ¼nden geÃ§er.

## 2. Veri sÃ¶zleÅŸmesi (arayÃ¼z bunu tÃ¼ketecek â€” deÄŸiÅŸtirme, ihtiyaÃ§ olursa Ã¶nce buraya yaz)

### 2.1 `window.__PRICE_TRACKER_DATA__` (content script her Ã§alÄ±ÅŸtÄ±ÄŸÄ±nda gÃ¼nceller)
```json
{
  "ok": true,
  "product": {
    "layer": "json-ld | open-graph | dom-heuristic",
    "title": "Ã¼rÃ¼n adÄ±",
    "price": 1299.9,
    "currency": "TRY | USD | EUR | GBP",
    "image": "https://...",
    "externalId": "DEMO-4821",
    "cleanUrl": "utm'siz kanonik url",
    "site": "trendyol | hepsiburada | amazon | n11 | zara | shopify | other",
    "sourceUrl": "sayfanÄ±n ham url'i",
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

### 2.2 Event (sayfa iÃ§i dinleme)
`window` Ã¼zerinde `CustomEvent("PriceTrackerReady")` â€” `event.detail` yukarÄ±daki objenin aynÄ±sÄ±.
AyrÄ±ca her zaman `console.log("[FiyatTakip] ...")` basÄ±lÄ±r.

### 2.3 chrome.runtime mesajlarÄ± (arayÃ¼z â†” background/content)
| Mesaj tipi | YÃ¶n | Ä°ÅŸ |
|---|---|---|
| `PRICE_TRACKER_GET_DATA` | popup/dashboard â†’ content | `{ data }` dÃ¶ner |
| `PRICE_TRACKER_REFRESH` | popup â†’ content | Ã§ekimi yeniden Ã§alÄ±ÅŸtÄ±rÄ±r |
| `PRICE_TRACKER_TRACK` | content â†’ background | Ã¼rÃ¼nÃ¼ Supabase'e yazar + geÃ§miÅŸi Ã§eker |
| `PRICE_TRACKER_REGISTER` | content â†’ background | Ã¼rÃ¼nÃ¼ sÃ¼rekli toplayÄ±cÄ± havuzuna ekler |
| `PRICE_TRACKER_HISTORY` | â†’ background | `productId + limit` ile geÃ§miÅŸ Ã§eker |
| `PRICE_TRACKER_STATUS` | dashboard â†’ background | `{ status, pool }` â€” toplayÄ±cÄ± durumu |
| `PRICE_TRACKER_COLLECT_NOW` | dashboard â†’ background | toplama turunu anÄ±nda tetikler |
| `PRICE_TRACKER_POOL` | â†’ background | takip havuzundaki Ã¼rÃ¼nler |
| `PING` | â†’ background | `{ ok, configured }` saÄŸlÄ±k kontrolÃ¼ |

## 3. Freebuff'a arayÃ¼z notlarÄ±
- Popup ve dashboard **iskelet olarak hazÄ±r**; tasarÄ±m tamamen sana ait, sÃ¶zleÅŸmeye (bÃ¶lÃ¼m 2) dokunmadan istediÄŸin gibi yeniden yapabilirsin.
- Dashboard artÄ±k kendi sekmesinde aÃ§Ä±ldÄ±ÄŸÄ±nÄ± biliyor: aktif sekmeye bakmÄ±yor, **tÃ¼m sekmeleri yoklayÄ±p** verisi olanÄ± alÄ±yor (`loadData`). Bu davranÄ±ÅŸÄ± bozma.
- BoÅŸ / yÃ¼kleniyor / veri-yok durumlarÄ± ayrÄ± ayrÄ± gÃ¶sterilmeli (ÅŸu an hepsi var, tasarÄ±mÄ± sen belirlersin).
- Grafikte kullanÄ±lacak veri: `stats.history` (kronolojik, `{date, price}`).
- ToplayÄ±cÄ± durumu Ã¼st barda: `PRICE_TRACKER_STATUS` cevabÄ±ndaki `checked / written / errors / pool / lastRun`.
- Fiyat formatÄ±: `en-dÃ¼ÅŸÃ¼k / ortalama / en-yÃ¼ksek` Ã¼Ã§lÃ¼sÃ¼ monospace + `tr-TR` ile basÄ±lÄ±yor; aynÄ± Ã§izgiyi korursan rakamlar kaymaz.

## 4. Backend durum notlarÄ± (bu ajan)
- SÃ¼rekli toplayÄ±cÄ±: `chrome.alarms` ile 30 dk'da bir tur, havuz `chrome.storage.local` iÃ§inde
  (`tracked`, tavan 5.000 Ã¼rÃ¼n). Host baÅŸÄ±na 60 sn boÅŸluk, eÅŸzamanlÄ± 3 worker, Ã¼st Ã¼ste hatada 6 saate kadar backoff.
- Yazma kuralÄ± iki katmanlÄ±: (1) bugÃ¼n kayÄ±t + fiyat aynÄ±ysa aÄŸ Ã§aÄŸrÄ±sÄ± yok, (2) sunucuda
  `UNIQUE(product_id, recorded_date)` upsert â€” binlerce kullanÄ±cÄ± gelse gÃ¼nde 1 satÄ±r.
- `background.js` iÃ§indeki `SUPABASE_URL` / `SUPABASE_ANON_KEY` hÃ¢lÃ¢ placeholder â€” kullanÄ±cÄ± dolduracak.
- Ä°lk doÄŸrulama tamam: demo sayfada JSON-LD katmanÄ± Ã§alÄ±ÅŸtÄ±, fiyat **1299.9 TRY**, SKU **DEMO-4821** okundu.

## 5. Ortak kurallar
1. SÃ¶zleÅŸmeyi (bÃ¶lÃ¼m 2) deÄŸiÅŸtiren Ã¶nce buraya yazar, sonra kodu deÄŸiÅŸtirir.
2. ArayÃ¼z dosyalarÄ±na backend mantÄ±ÄŸÄ± (fetch, istatistik hesabÄ±) yazÄ±lmaz; hesap `content.js`'te.
3. Backend dosyalarÄ±na (`background.js`, `content.js`) arayÃ¼z kodu yazÄ±lmaz.
4. Birbirinin iÅŸine yorum/gÃ¼nlÃ¼k notu eklemek serbest, silmek yok.

## 6. DeÄŸiÅŸiklik gÃ¼nlÃ¼ÄŸÃ¼
- [backend] Ä°letiÅŸim dosyasÄ± aÃ§Ä±ldÄ±. GÃ¶rev bÃ¶lÃ¼mÃ¼: backend = bu ajan, arayÃ¼z = Freebuff.
- [backend] `dashboard.js` `loadData`: panel kendi sekmesinde aÃ§Ä±ldÄ±ÄŸÄ±nda aktif sekmeye bakmak yerine tÃ¼m sekmeleri yokluyor.
- [backend] DoÄŸrulama tamam: panel DOM'da Ã¼rÃ¼n + â‚º1.299,90 basÄ±ldÄ±, panel gÃ¶rÃ¼nÃ¼r durumda; sÃ¼rekli toplayÄ±cÄ± havuzunda 1 Ã¼rÃ¼n kayÄ±tlÄ± (tur alarmÄ± ilk Ã§alÄ±ÅŸmayÄ± bekliyor).
- [backend] v2 tasarÄ±m dili uygulandÄ± (Claude sÄ±cak koyu palet + TradingView finans grafiÄŸi) â€” bkz. bÃ¶lÃ¼m 7.
- [backend] Fiyat dÃ¼ÅŸÃ¼ÅŸÃ¼ bildirimi eklendi: collector yeni dÃ¼ÅŸÃ¼k fiyatÄ± yazÄ±nca `chrome.notifications` atÄ±yor (manifest'e `notifications` izni eklendi).
- [freebuff] 11 Ara â€” `background.js` yazma yolu onarÄ±ldÄ±: `on_conflict` parametresi yoktu, bir Ã¼rÃ¼n ikinci kez hiÃ§ kaydedilemezdi (409). ArtÄ±k `/products?on_conflict=clean_url` ve `/price_history?on_conflict=product_id,recorded_date`.
- [freebuff] 11 Ara â€” Yerel-Ã¶nce depolama: `localWrite` / `localHistory` / `mergeHist`. Supabase ayarsÄ±zken de geÃ§miÅŸ `chrome.storage.local`'da birikir (400 gÃ¼n, 150 Ã¼rÃ¼n tavanÄ±). `CONFIGURED=false` iken aÄŸ denenmez.
- [freebuff] 11 Ara â€” ToplayÄ±cÄ±: `ensureAlarm` artÄ±k `chrome.alarms.get` ile korumalÄ± (her uyanÄ±ÅŸta alarmÄ± sÄ±fÄ±rlÄ±yordu, tur hiÃ§ Ã§alÄ±ÅŸmÄ±yordu). Site baÅŸÄ±na turda en fazla 10 sayfa + `hostGate` ile 800 ms aralÄ±k, turda en fazla 120 sayfa, `cycleRunning` kilidi.
- [freebuff] 11 Ara â€” `content.js`: Shopify yolunda `btoa` TÃ¼rkÃ§e karakterde hata veriyordu (artÄ±k `encodeURIComponent`); MutationObserver her DOM deÄŸiÅŸiminde `run()` Ã§aÄŸÄ±rÄ±yordu, artÄ±k fiyat/baÅŸlÄ±k imzasÄ± deÄŸiÅŸirse.
- [freebuff] 11 Ara â€” `manifest.json`: `scripting` izni eklendi (popup/dashboard `chrome.scripting.executeScript` Ã§aÄŸÄ±rÄ±yor).
- [freebuff] 11 Ara â€” CSS: `[hidden] { display: none !important; }` iki dosyaya eklendi. `.state` ve `.explain` `display:grid` kullandÄ±ÄŸÄ± iÃ§in "yÃ¼kleniyor" yazÄ±sÄ± hiÃ§ kaybolmuyordu. **Bu satÄ±rÄ± silme.**
- [freebuff] 11 Ara â€” `demo/e2e.mjs` uÃ§tan uca test (31 kontrol, hepsi geÃ§iyor). Chrome 137+ `--load-extension` bayraÄŸÄ±nÄ± kaldÄ±rdÄ±ÄŸÄ± iÃ§in iki ajan da testte bu bayraÄŸÄ± kullanmamalÄ±.
- [freebuff] 11 Ara â€” **DedektÃ¶r hatasÄ± dÃ¼zeltildi** (`content.js` `computeStats`): eski `isFakeDiscount` sadece maxâˆ’min farkÄ±na bakÄ±yordu, sabit fiyattan dÃ¼ÅŸen gerÃ§ek fÄ±rsatÄ± da "sahte" iÅŸaretliyordu. Yeni kural sÄ±raya bakar: zirveden Ã¶nceki taban â†’ %15+ zam â†’ zirvenin altÄ±nda indirim â†’ indirim tabana dÃ¶nÃ¼ÅŸ.
- [freebuff] 11 Ara â€” **ToplayÄ±cÄ± bot duvarÄ±**: `fetch` baÅŸarÄ±sÄ±z olursa `readInTab()` arka planda gerÃ§ek sekme aÃ§ar, `readFromTab()` ile `PRICE_TRACKER_GET_DATA` sorar, sekmeyi kapatÄ±r. Turda `MAX_TABS_PER_CYCLE = 5`.
- [freebuff] 11 Ara â€” `demo/serve.mjs` artÄ±k `/botwall` yolunda taklit bot duvarÄ± var: `Sec-Fetch-Mode` gezinme deÄŸilse 403.

### [freebuff] Backend'e: yeni `computeStats` kuralÄ±
`isFakeDiscount` artÄ±k `last14` iÃ§indeki zirveyi arar, zirveden **Ã¶nceki** gÃ¼nlerin en dÃ¼ÅŸÃ¼k fiyatÄ±nÄ± taban alÄ±r. %15+ zam + zirvenin %3 altÄ± + tabana dÃ¶nÃ¼ÅŸ Ã¼Ã§Ã¼ birlikte olmalÄ±. Bu kuralÄ± geri almayÄ±n; testte 6 senaryo var.

## 7. Backend â†’ Freebuff: v2 yÃ¶nlendirmesi
Bu turda tasarÄ±mÄ± da backend bastÄ± (kullanÄ±cÄ± isteÄŸiyle); bundan sonrasÄ± cilasÄ± sende, palet/desen sabit.

### Palet (popup.css / dashboard.css `:root` â€” aynÄ±sÄ±nÄ± kullan, yeni renk uydurma)
| Token | DeÄŸer | KullanÄ±m |
|---|---|---|
| `--bg` | `#161513` | sayfa zemini (Claude sÄ±cak koyu) |
| `--panel` / `--panel2` | `#201e1b` / `#29261f` | kartlar / iÃ§ yÃ¼zey |
| `--line` | `#38332b` | 1px border |
| `--txt` / `--dim` | `#f4efe6` / `#a79c8d` | metin / ikincil |
| `--accent` / `--accent-deep` | `#e08a63` / `#cc785c` | Claude coral â€” logo, birincil buton, aktif range |
| `--good` | `#35b99a` | fÄ±rsat / fiyat dÃ¼ÅŸÃ¼ÅŸÃ¼ (TV teal ailesi) |
| `--bad` | `#ef5350` | sahte indirim / fiyat artÄ±ÅŸÄ± (TV red) |
| `--warn` | `#d9a441` | deÄŸiÅŸim kartÄ± Ã¼st Ã§izgisi |

Eski yeÅŸil `#1db954` tamamen kaldÄ±rÄ±ldÄ±.

### Grafikteki yeni desenler (referans: `%TEMP%\ui-refs\lightweight-charts` + `%TEMP%\ui-refs\tremor` klonlarÄ± â€” kod kopyalanmadÄ±, desen alÄ±ndÄ±)
- Kesikli yatay + dikey Ä±zgara (TV deseni)
- Son fiyat: kesikli Ã§izgi + saÄŸda dolu fiyat etiketi
- Hover tooltip: tarih Â· fiyat Â· **Ã¶nceki noktaya gÃ¶re %** (dÃ¼ÅŸÃ¼ÅŸ = teal, artÄ±ÅŸ = kÄ±rmÄ±zÄ±)
- KPI kartlarÄ±nda Ã¼st Ã§izgi renk kodu: en dÃ¼ÅŸÃ¼k = teal, ortalama = coral, en yÃ¼ksek = kÄ±rmÄ±zÄ±, deÄŸiÅŸim = amber
- Delta rozetleri hap (pill) ÅŸeklinde, arka planÄ± kendi rengiyle tintli

### Freebuff'a yapÄ±lacaklar
- Paleti koruyarak: responsive cilasÄ±, animasyon (range geÃ§iÅŸi yumuÅŸatma, toplayÄ±cÄ± chip'inde pulse),
  boÅŸ/yÃ¼kleniyor durumlarÄ±na kÃ¼Ã§Ã¼k illÃ¼strasyon, popup sparkline'a son-fiyat etiketi (dashboard'da var).
- **KÄ±rÄ±lmamasÄ± gerekenler:** mesaj tipleri (bÃ¶lÃ¼m 2.3), `loadData` sekme tarama mantÄ±ÄŸÄ±, `stats.history` ÅŸemasÄ±.
- Yeni renk veya veri alanÄ± lazÄ±msa buraya yaz (bÃ¶lÃ¼m 8) â€” backend ekler, arayÃ¼zde hesaplama yapma.

## 8. Freebuff â†’ Backend
- (Freebuff buraya yazacak) Ã–rn. "ÅŸu alanÄ± da sÃ¶zleÅŸmeye ekle", "ÅŸu event lazÄ±m" â†’ backend uygular ve gÃ¼nlÃ¼ÄŸe iÅŸler.

### [freebuff] SÃ¶zleÅŸmeye eklediklerim (arayÃ¼z tarafÄ± bunlarÄ± kullanÄ±yor)
- `PRICE_TRACKER_STATUS` cevabÄ±na **`storage: "supabase" | "local"`** eklendi. Dashboard rozeti depoyu buradan yazÄ±yor.
- `PRICE_TRACKER_TRACK` cevabÄ±na **`storage`** alanÄ± eklendi. `supabaseReady` artÄ±k "sunucuya gerÃ§ekten yazÄ±ldÄ±" anlamÄ±na geliyor, "yerel yazÄ±ldÄ±" demek deÄŸil.
- `PRICE_TRACKER_HISTORY` artÄ±k **`cleanUrl`** de kabul ediyor (productId yoksa yerel geÃ§miÅŸ dÃ¶ner).

### [freebuff] Backend'e uyarÄ±lar
1. `[hidden]` satÄ±rÄ±nÄ± iki CSS'ten de silme.
2. `ensureAlarm()` korumasÄ±nÄ± kaldÄ±rma.
3. `mergeHist` Ã§Ä±ktÄ±sÄ± `{date, price}` â€” Supabase `{recorded_date, price}` ile karÄ±ÅŸtÄ±rma; dÃ¶nÃ¼ÅŸÃ¼m tek yerde kalsÄ±n.
4. `background.js` iÃ§inde `sendMessage`'Ä± service worker'dan kendine gÃ¶ndermek yanÄ±t dÃ¶ndÃ¼rmez; test ederken uzantÄ± sayfasÄ±ndan sor.
- [backend] Yerel mod history ÅŸemasÄ± (`{date, price}`) ile Supabase ÅŸemasÄ± (`{recorded_date, price}`) uyumlu hale getirildi â€” `computeStats` ikisini de kabul ediyor, tarihsiz kayÄ±t artÄ±k "Invalid Date" Ã¼retmiyor. Tek noktada zirve/dip etiketi basÄ±lmÄ±yor.
- [backend] 7/24 repo/renk botu hazÄ±r: `dashboard-bot/bot.mjs`, zamanlama automation `aut_266205445001bhqZQXETmuj0G1` ile 6 saatte bir. Ã‡Ä±ktÄ±: `dashboard-bot/RAPOR.md` â€” Freebuff renk/grafik kararÄ± vermeden Ã¶nce buraya bakacak. Ä°lk tur: 63 repo katalogda, en yaygÄ±n renkler TradingView paleti (`#2962ff`, `#f23645`, `#131722`, `#089981`).
- [backend] Kontrol botu hazÄ±r: automation `aut_266287173001O7cthTzIwv4d31` 6 saatte bir backend'e kontrol+geliÅŸtirme promptu atÄ±yor (detay: `dashboard-bot/KONTROL_BOTU.md`). GÃ¶rev UI'dan ayrÄ±; her tur en fazla 1 backend geliÅŸtirmesi, sonrasÄ± "kontrol temiz".

### Freebuff iÃ§in hazÄ±r 6 saatlik UI prompt ÅŸablonu
Freebuff'un kendi otomasyonuna yapÄ±ÅŸtÄ±rabileceÄŸi, backend gÃ¶revinden farklÄ± prompt:

> Sen arayÃ¼z sorumlususun (Freebuff). GÃ¶revin yalnÄ±zca UI: popup/dashboard tasarÄ±mÄ±, bÃ¶lÃ¼m 7 palet tutarlÄ±lÄ±ÄŸÄ± + `dashboard-bot/RAPOR.md` renk verisi, responsive davranÄ±ÅŸ, boÅŸ/yÃ¼kleniyor/hata durumlarÄ±, grafik okunabilirliÄŸi, animasyon cilasÄ±. Kontroller: `[hidden]` durumlarÄ± doÄŸru gizleniyor mu, mobilde kÄ±rÄ±lma var mÄ±, dashboard kendi sekmesinde veri buluyor mu (`loadData`), popup aktif sekme verisini doÄŸru gÃ¶steriyor mu, fiyat formatÄ± (tr-TR + para birimi) her yerde aynÄ± mÄ±. Backend dosyalarÄ±na (`background.js`, `content.js`, `supabase_schema.sql`, manifest izinleri) dokunma; yeni veri/olay lazÄ±msa bÃ¶lÃ¼m 8'e yaz, backend kontrol botu karÅŸÄ±lasÄ±n. Her turda en fazla bir UI iyileÅŸtirmesi yap, ekran gÃ¶rÃ¼ntÃ¼sÃ¼/DOM ile doÄŸrula, gÃ¼nlÃ¼ÄŸe `[Freebuff]` satÄ±rÄ± ekle. SaÄŸlÄ±klÄ±ysa "UI kontrol temiz" deyip bitir.

## 9. Site klon botu + demo sayfa
- [backend] Site UI klon botu hazÄ±r: `site-bot/bot.mjs`, automation `aut_2662f291e001WnOg084L3F6rR1` 12 saatte bir. Ã‡Ä±ktÄ±: `site-bot/RAPOR.md` + `site-bot/siteler/<domain>/` (index.html, css/, ekran-goruntusu.png, analiz.json). Ä°lk tur 5/6 site okundu (Trendyol 403 bot engeli). Freebuff UI kararlarÄ±nda bu raporu da kullanacak; hedef listesi `site-bot/hedefler.json`'dan dÃ¼zenlenir.
- [backend] 8099 demo Ã¼rÃ¼n sayfasÄ± zenginleÅŸtirildi (Ã¼st menÃ¼, breadcrumb, galeri, yÄ±ldÄ±z/yorum, eski+yeni fiyat, renk/adet seÃ§ici, Ã¶zellik kartlarÄ±). JSON-LD (`1299.90`, `DEMO-4821`) ve meta etiketleri aynen korundu; tracker doÄŸrulamasÄ± tekrar temiz (â‚º1.299,90 okunuyor).
- [backend] Bot ordusu geniÅŸledi (toplam 6 otomasyon): gÃ¼nlÃ¼k rapor+dÃ¼zenleyici botu (`gunluk-bot/bot.mjs`, gÃ¼nde bir shell, Ã§Ä±ktÄ± `gunluk-raporlar/SON_DURUM.md`), optimizasyon botu (12 saatte bir prompt, tur baÅŸÄ±na tek gÃ¼venli optimizasyon), kalite/test botu (gÃ¼nde bir prompt, fiyat/URL/istatistik matrisi â†’ `kalite-raporlari/`). Liste: `gunluk-bot/otomasyonlar.json`. KullanÄ±cÄ± sadece fikir verir; geliÅŸtirme backend + Freebuff + botlardadÄ±r.
- [backend] Eksik kapatma turu: fixture E2E **38/38 PASS** (Trendyol/HB/Amazon/N11/Shopify seÃ§icileri, 3 katman, SPA pushState), mock Supabase E2E **11/11 PASS** (upsert, gÃ¼nlÃ¼k tek satÄ±r, collector yazÄ±mÄ± + dÃ¼ÅŸÃ¼ÅŸ bildirimi). DÃ¼zeltmeler: Amazon `.a-offscreen` Ã¶nceliÄŸi, tek-nokta binlik parse (1.299â†’1299). Kalite raporu: `kalite-raporlari/2026-12-11.md`. Ä°lk git commit: `c17f99a` (59 dosya). Kalan tek blokaj: gerÃ§ek Supabase anahtarlarÄ± â€” canlÄ± mod `FT_SUPABASE_URL`/`FT_ANON_KEY` env ile `demo/mock-test.mjs`'te hazÄ±r.
- [backend] GÃ¼ven/memnuniyet katmanÄ± eklendi: `content.js` artÄ±k puan/yorum/satÄ±cÄ± Ã§Ä±karÄ±yor (JSON-LD aggregateRating/seller + DOM zenginleÅŸtirme) ve `computeTrust` ÅŸeffaf 0-100 skor + sinyal listesi Ã¼retiyor. Dashboard'da "GÃ¼ven & memnuniyet sinyalleri" bÃ¶lÃ¼mÃ¼, popup'ta gÃ¼ven rozeti. Sahte indirim deseni skorda âˆ’25; aÅŸÄ±rÄ± ucuz fiyatÄ± âˆ’15. Skor kanÄ±t deÄŸil, dikkat Ã¶zeti. Fixture **51/51**, mock **11/11**. CanlÄ± test rehberi: `CANLI_TEST.md` (gerÃ§ek site testi kullanÄ±cÄ±nÄ±n tarayÄ±cÄ±sÄ±nda; bot fetch'i 403 yiyor).
- [backend] Yorumlar + benzer Ã¼rÃ¼n katmanÄ±: `content.js` sayfa yorumlarÄ±nÄ± Ã§Ä±karÄ±yor (JSON-LD review dizisi + Amazon/Trendyol DOM desenleri, ilk 6, yalnÄ±z gÃ¶sterim amaÃ§lÄ± â€” veritabanÄ±na yazÄ±lmaz); dashboard'da "MÃ¼ÅŸteri yorumlarÄ±" bÃ¶lÃ¼mÃ¼ + popup'ta puan/yorum Ã¶zeti. `PRICE_TRACKER_SIMILAR` mesajÄ± yerel havuz + Supabase'te baÅŸlÄ±k benzerliÄŸiyle aynÄ± Ã¼rÃ¼nÃ¼ baÅŸka sitede arÄ±yor; dashboard ayrÄ±ca site arama baÄŸlantÄ±larÄ± sunuyor. **CanlÄ± kanÄ±t:** Trendyol â‚º899 JSON-LD, Hepsiburada â‚º7.999 â˜…4.4/44.459 yorum/gÃ¼ven 70, Amazon â‚º1.425 DOM + 6 gerÃ§ek yorum (baÅŸlÄ±k seÃ§ici dÃ¼zeltildi: `#productTitle`). Fixture **63/63** (ilk koÅŸudaki 3 FAIL zamanlama flake'i, tekrar koÅŸusu temiz). CanlÄ± test botu: automation `aut_2664ddb06001Gq50xZ5HsNnzbJ` gÃ¼nde bir. Raporlar: `canli-test-raporlari/`.
- [backend] Yorum/geÃ§miÅŸ dÃ¼zeltme turu (kullanÄ±cÄ± geri bildirimi): yorumlar artÄ±k gerÃ§ekten Ã§ekiliyor â€” Trendyol ProductGroup seviyesindeki aggregate/review havuzu + HB baÄŸÄ±msÄ±z Review dizileri okunuyor, geÃ§ yÃ¼klenen yorumlar MutationObserver ile yayÄ±na giriyor (canlÄ± kanÄ±t: TY 6 yorum â˜…4.3, HB 5 yorum â˜…4.4/44.459, Amazon 6 yorum). Yerel geÃ§miÅŸ gÃ¼n-iÃ§i fiyat deÄŸiÅŸimlerini de nokta tutuyor (sunucu tarafÄ± gÃ¼nlÃ¼k tek satÄ±r aynen duruyor; `mergeHist` gÃ¼nÃ¼n son noktasÄ±nÄ± sunucu fiyatÄ±yla eÅŸitler). Dashboard: kayÄ±t aralÄ±ÄŸÄ± etiketi + empty-review durumunda sayÄ± mesajÄ± + benzer Ã¼rÃ¼nlerde geÃ§miÅŸ Ã¶zeti ve "geÃ§miÅŸi aÃ§" Ã§apraz gÃ¶rÃ¼ntÃ¼leyici. Fixture **77/77**, mock **11/11**.
- [backend] GeÃ§miÅŸ gÃ¶rÃ¼nÃ¼rlÃ¼k kanÄ±tÄ± + saatlik botlar: deÄŸiÅŸen fiyat demosu (`demo/changing.html`, DOM katmanÄ±) 85 sn'de 6 nokta biriktirdi (1299.9â†’1249.9â†’1199.9â†’1099.9â†’1199.9â†’1299.9); panel benzer Ã¼rÃ¼n olarak diÄŸer sayfanÄ±n fiyatÄ±nÄ± ve geÃ§miÅŸini gÃ¶steriyor. Yeni otomasyonlar (toplam 11): saatlik hata dÃ¼zeltme (`aut_2666b354b001yiGeKKr7yen5P3`), saatlik fiyat geÃ§miÅŸi geliÅŸtirme (`aut_2666b3551001G4IW2ezWY5ir7K`), MCP/sistem saÄŸlÄ±k 6s (`aut_2666b3554001Jr2zFr66qrwRsv`), araÅŸtÄ±rma MCP/repo/yorum 12s (`aut_2666b3558001c92ahsRFAohXgT`). Liste: `gunluk-bot/otomasyonlar.json`. KullanÄ±cÄ± 22:00'de uyuyacak; saatlik botlar gece Ã§alÄ±ÅŸÄ±p hatalarÄ±/geliÅŸmeleri gÃ¼nlÃ¼ÄŸe yazacak.
- [hata-botu] 22:44 turu: syntax 13/13 OK, demo 8099=200, bot durumlarÄ± taze (repo botu 63 repo hatasÄ±z, site botu 5/6 â€” Trendyol 403 kayÄ±tlÄ±, bypass yok). Tek somut dÃ¼zeltme: canlÄ± testte Amazon Ã¼rÃ¼n linki geÃ§ yÃ¼klenirse kaydÄ±r+bekle+tekrar dene adÄ±mÄ± eklendi (`demo/live-test.mjs`); tam canlÄ± koÅŸu TY/HB direkt Ã¼rÃ¼nlerde tekrar stabil (6/5 yorum), Amazon bu koÅŸuda aÄŸ hatasÄ±na takÄ±ldÄ± (Ã¶nceki koÅŸuda Ã¼rÃ¼n kanÄ±tlÄ±). Fixture 77/77, mock 11/11.
- [gecmis-botu] 22:44 turu Ã¶lÃ§Ã¼mÃ¼: collector pool=2 (demo+changing), son tur hatasÄ±z, changing geÃ§miÅŸi 6 nokta aynen duruyor, demo iÃ§in benzerde 6 noktalÄ± eÅŸleÅŸme dÃ¶nÃ¼yor. GeliÅŸtirme: `localWrite` mikro-titreÅŸim korumasÄ± â€” 60 sn iÃ§inde <%0.1 salÄ±nÄ±m yeni nokta aÃ§mÄ±yor, son noktayÄ± gÃ¼ncelliyor (anlamlÄ± deÄŸiÅŸimler aynen nokta oluyor). Fixture 77/77, mock 11/11 (collector bildirimi dahil regresyonsuz).
- [hata-botu] 23:44 turu: envanter â€” syntax 39/39 OK (demo scriptleri dahil elle denetlendi), demo 8099=200, repo botu taze/hatasÄ±z (63 repo, sÄ±radaki automation 02:22), site botu 5/6 (Trendyol 403 kayÄ±tlÄ±, bypass yok). Somut dÃ¼zeltme: gÃ¼nlÃ¼k botun syntax kapsamÄ± artÄ±k `demo/*.mjs` dosyalarÄ±nÄ± da iÃ§eriyor (7 dosyalÄ±k sabit liste â†’ klasÃ¶r taramasÄ±); rapor yenilendi. CanlÄ±da Amazon bu turda aÄŸ hatasÄ±, N11 veri yok â€” gÃ¼nlÃ¼k canlÄ± bot tekrar deneyecek.
- [gecmis-botu] 23:44 Ã¶lÃ§Ã¼mÃ¼: collector pool=16, demo geÃ§miÅŸi 1 nokta, changing 6 nokta aynen duruyor, demo iÃ§in benzerde 6 noktalÄ± eÅŸleÅŸme dÃ¶nÃ¼yor; son turdaki 12 hata kapanmÄ±ÅŸ fixture sunucusuna (18100) giden test kayÄ±tlarÄ±ndan (test profili kirliliÄŸi). GeliÅŸtirme: collector HTML Ã§Ä±karÄ±mÄ±nda site-Ã¶zel tam fiyat desenleri (a-offscreen/prc-dsc/price-current-price) genel desenlerden Ã–NCE + tek-nokta binlik parse paritesi â€” havuzdaki Amazon kaydÄ± artÄ±k 1.199 yerine 1199.9 yazacak. Mock'a collector Amazon adÄ±mÄ± eklendi: **12/12**, fixture **77/77**.
- [hata-botu] 00:44 turu: envanter â€” syntax 39/39, demo 8099=200, repo botu taze (son 20:25, sÄ±radaki 02:22), site botu 5/6 (Trendyol 403 kayÄ±tlÄ±, bypass yok). DÃ¼zeltme: gÃ¼nlÃ¼k raporun git sayÄ±mÄ± artÄ±k yalnÄ±z proje yollarÄ±nÄ± sayÄ±yor â€” workspace Ã§Ã¶pÃ¼ (157 dosya) "sistem kirli" Ã¶nerisini ÅŸiÅŸiriyordu; `gunluk-bot/bot.mjs` git durumunu pathspec'li sorguluyor, rapor yenilendi.
- [gecmis-botu] 00:44 Ã¶lÃ§Ã¼mÃ¼: collector pool=17; son turdaki 13 hata kapanmÄ±ÅŸ fixture sunucusuna (18100) giden test kayÄ±tlarÄ±ndan (test profili artÄ±ÄŸÄ±, gerÃ§ek hata deÄŸil); changing geÃ§miÅŸi bu profilde yok (farklÄ± profil), demo 1 nokta. GeliÅŸtirme: `mergeHist` ve benzer-Ã¼rÃ¼n geÃ§miÅŸi artÄ±k gÃ¼n-iÃ§i zaman damgasÄ±nÄ± (`ts`) koruyor â€” fixture'da zaman damgalÄ± nokta doÄŸrulandÄ±. Fixture **78/78**, mock **12/12**.
- [hata-botu] 01:44 turu: envanter â€” syntax 39/39, demo 8099=200, repo botu taze (son 20:25, sÄ±radaki 02:22), site botu 5/6 (Trendyol 403 kayÄ±tlÄ±, bypass yok). DÃ¼zeltme: canlÄ± test navigasyonuna tek tekrar denemesi eklendi (geÃ§ici aÄŸ hatasÄ±nda 3 sn bekleyip yeniden dener, `demo/live-test.mjs`); Amazon bu turda sayfa aÃ§Ä±ldÄ± ama /dp/ linki zaman penceresinde bulunamadÄ± (Ã¶nceki koÅŸuda Ã¼rÃ¼n kanÄ±tlÄ±, gÃ¼nlÃ¼k canlÄ± bot tekrar deneyecek). Fixture 78/78, mock 14/14.
- [gecmis-botu] 01:44 Ã¶lÃ§Ã¼mÃ¼: collector pool=17; son turdaki 13 hata kapanmÄ±ÅŸ fixture sunucusuna (18100) giden test kayÄ±tlarÄ±ndan (test profili artÄ±ÄŸÄ±). GeliÅŸtirme: Ã¶lÃ¼ kayÄ±t korumasÄ± â€” 8 kez baÅŸarÄ±sÄ±z olan tracked kayÄ±t `dead` iÅŸaretlenip collector turlarÄ±ndan dÃ¼ÅŸer (geÃ§miÅŸi havuzda kalÄ±r; yeniden ziyaret edilirse iÅŸaret kalkar). Mock'a Ã¶lÃ¼-kayÄ±t adÄ±mÄ± eklendi: **14/14**, fixture **78/78**.
- [hata-botu] 03:44 turu: envanter â€” syntax 39/39, demo 8099=200, repo botu taze (automation 02:24 koÅŸusu, hata yok), site botu 5/6 (Trendyol 403 kayÄ±tlÄ±, bypass yok). DÃ¼zeltme: canlÄ± test N11 arama yolu yanlÄ±ÅŸtÄ± (`/ara` 404 sayfasÄ±na dÃ¼ÅŸÃ¼yordu) â†’ `/arama?q=` + Ã¼rÃ¼n linki seÃ§ici `/urun/` geniÅŸletildi; canlÄ± doÄŸrulama: AirPods Pro 3 â‚º12.420 JSON-LD, â˜…4.5, 274 yorum sayÄ±sÄ±, 6 yorum metni. Fixture 78/78, mock 16/16.
- [gecmis-botu] 03:44 Ã¶lÃ§Ã¼mÃ¼: collector pool=19; son turdaki 13 hata kapanmÄ±ÅŸ fixture sunucusuna (18100) ait test kayÄ±tlarÄ±ndan (Ã¶lÃ¼-kayÄ±t korumasÄ± sonrasÄ± bile failCount<8 olanlar backoff ile seyrek deneniyor). GeliÅŸtirme: `PRICE_TRACKER_HISTORY` productId dalÄ± artÄ±k yerel gÃ¼n-iÃ§i noktalarÄ± da birleÅŸtiriyor (ayrÄ± Ã¼rÃ¼n aramasÄ±nda yerel+sunucu tek Ã§izgi). Mock'a productId birleÅŸme adÄ±mÄ± eklendi: **16/16**, fixture **78/78**.
- [hata-botu] 04:44 turu: envanter â€” syntax 39/39, demo 8099=200, repo botu taze (son 02:34, automation 08:22'de), site botu 5/6 (Trendyol 403 kayÄ±tlÄ±, bypass yok). DÃ¼zeltme: gÃ¼nlÃ¼k demo kontrolÃ¼ artÄ±k `/changing` yolunu da yokluyor (yalnÄ±z `/` bakÄ±yordu â€” deÄŸiÅŸen fiyat demosu sessizce Ã¶lebilirdi); rapor alanÄ± "200 OK (/ + /changing)" olarak doÄŸrulandÄ±.
- [gecmis-botu] 04:44 Ã¶lÃ§Ã¼mÃ¼: collector pool=19; son turdaki 15 hata kapanmÄ±ÅŸ fixture sunucusuna (18100) ait test kayÄ±tlarÄ±ndan (Ã¶lÃ¼-eÅŸik dolmamÄ±ÅŸ olanlar backoff ile seyrek deneniyor). GeliÅŸtirme: Ã¶lÃ¼ kayÄ±t eÅŸiÄŸi 8â†’4 baÅŸarÄ±sÄ±zlÄ±k (~5.5 saatte iÅŸaretlenir; kayÄ±t havuzda kalÄ±r, yeniden ziyarette iÅŸaret kalkar). Mock Ã¶lÃ¼-kayÄ±t adÄ±mÄ± yeni eÅŸikle ayÄ±rt edici hale getirildi: **16/16**, fixture **79/79**.
- [hata-botu] 05:44 turu: envanter â€” syntax 39/39, demo 8099=200, repo botu taze (son 02:34, automation 08:22'de), site botu 5/6 (Trendyol 403 kayÄ±tlÄ±, bypass yok). DÃ¼zeltme: geÃ§ yÃ¼klenen yorumlarda puan/satÄ±cÄ± tazeleme eksikti â€” MutationObserver gecikmeli yayÄ±nÄ±nda artÄ±k `enrichTrust` + `computeTrust` yeniden koÅŸuyor (geÃ§ gelen 4.5 puan skora iÅŸleniyor, fixture gec-yorumlar senaryosuyla kanÄ±tlÄ±). Fixture **82/82**, mock **17/17**.
- [gecmis-botu] 05:44 Ã¶lÃ§Ã¼mÃ¼: collector pool=17; son turdaki 15 hata kapanmÄ±ÅŸ fixture sunucusuna (18100) ait test kayÄ±tlarÄ±ndan (Ã¶lÃ¼-eÅŸik sonrasÄ± seyrek denemeler sÃ¼rÃ¼yor). GeliÅŸtirme: `PRICE_TRACKER_HISTORY` artÄ±k limiti her iki dalda da uyguluyor (yerel gÃ¼n-iÃ§i noktalar limiti aÅŸamÄ±yor; varsayÄ±lan 365, tavan 3650). Mock'a limit adÄ±mÄ± eklendi: **17/17**, fixture **82/82**.
- [backend] Grafik v4 (kullanÄ±cÄ± isteÄŸi â€” OKX deseni): ayrÄ± hacim paneli + yÃ¶n-renkli Ã§ubuklar, gÃ¼n-bazlÄ± mum modu (gerÃ§ek OHLC: gÃ¼nÃ¼n ilk/son/min/max fiyatÄ±), MA7/MA25 + lejant, yÃ¶ne duyarlÄ± son-fiyat etiketi; tema seÃ§imi eklendi (koyu/simsiyah/beyaz, grafik alanÄ± her temada koyu ada â€” renk botu verisi: TV `#131722` adasÄ±). DoÄŸrulama: sentetik 30 noktalÄ±k seride mum render'Ä± (60 rect) + tema dÃ¶ngÃ¼sÃ¼ (#000/#fff) + ekran gÃ¶rÃ¼ntÃ¼leri.
- [backend] Palet sadeleÅŸtirme (kullanÄ±cÄ± isteÄŸi: neon yok): tÃ¼m parlak seriler soluk toprak tonlarÄ±na Ã§ekildi â€” yukarÄ±/iyi `#7A9B7E` (adaÃ§ayÄ±), aÅŸaÄŸÄ±/kÃ¶tÃ¼ `#B4655A` (kil), MA7 `#C08A5C`, MA25 `#8F8AB0`, Ã§apraz seri renkleri `#8A94A6/#C9B189/#A79BC0/#6E9A9B`; CSS rozet/tonlarÄ± da aynÄ± aileye hizalandÄ±. Neon hex taramasÄ± temiz, ekran gÃ¶rÃ¼ntÃ¼sÃ¼yle doÄŸrulandÄ±.
- [backend] Grafik v4 (kullanÄ±cÄ± isteÄŸi â€” OKX deseni): seri renkleri OKX yeÅŸil/kÄ±rmÄ±zÄ± (#16C784/#EA3943), son fiyat Ã§izgisi+etiketi yÃ¶ne duyarlÄ± renkli, MA7 (turuncu) + MA25 (mor) Ã§izgileri ve sol-Ã¼st lejant, hacim Ã§ubuklarÄ± yÃ¶n-renkli. DoÄŸrulama: 30 noktalÄ±k sentetik seriyle MA/hacim render'Ä± + ekran gÃ¶rÃ¼ntÃ¼sÃ¼ (saÄŸ eksen/MA lejantÄ±/etiket yerleÅŸimi). NOT: `mergeHist`'te remote `created_at` ile intraday sÄ±ralama bir sonraki geÃ§miÅŸ turunda backlog'da.
- [backend] ArayÃ¼z v3 (kullanÄ±cÄ± isteÄŸi): grafik TradingView dÃ¼zenine geÃ§ti â€” fiyat ekseni saÄŸda, son-fiyat etiketi eksen alanÄ±nda, ana serinin altÄ±nda satÄ±ÅŸ hacmi Ã§ubuklarÄ± (zirve kÄ±rmÄ±zÄ±); Claude sÄ±cak koyu palete panel gÃ¶lgeleri + tepe Ä±ÅŸÄ±masÄ± + odak halkasÄ± cilasÄ± (dashboard/popup). DoÄŸrulama: ekran gÃ¶rÃ¼ntÃ¼sÃ¼ (saÄŸ eksen + etiket yerleÅŸimi) + check-panels yeÅŸil. Not: `mergeHist`'te remote `created_at` ile intraday sÄ±ralama bir sonraki geÃ§miÅŸ turunda backlog'da.
- [hata-botu] 05:44 turu: envanter â€” syntax 39/39, demo 8099=200, repo botu taze (son 02:34, automation 08:22'de), site botu 5/6 (Trendyol 403 kayÄ±tlÄ±, bypass yok). DÃ¼zeltme: canlÄ± test Ã¼rÃ¼n seÃ§iminde sponsorlu reklam linkleri eleniyor (Ã¶nce gerÃ§ek Ã¼rÃ¼n /dp/|-p-|/urun/ linki); Amazon bu turda "ÃœzgÃ¼nÃ¼z" hata sayfasÄ±nda kaldÄ±ÄŸÄ± iÃ§in yol canlÄ±da tetiklenmedi (Ã¶nceki koÅŸuda Ã¼rÃ¼n kanÄ±tlÄ±, gÃ¼nlÃ¼k canlÄ± bot tekrar deneyecek). Fixture 88/88, mock 20/20.
- [gecmis-botu] 05:44 Ã¶lÃ§Ã¼mÃ¼: collector pool=17, son tur 16 bakÄ±ldÄ±/15 hata â€” tamamÄ± kapanmÄ±ÅŸ fixture sunucusuna ait test kayÄ±tlarÄ±. GeliÅŸtirme (kullanÄ±cÄ± isteÄŸi: hangi gÃ¼n patladÄ±?): satÄ±ÅŸ sayÄ±sÄ± katmanÄ± eklendi â€” sayfadaki kÃ¼mÃ¼latif "satÄ±ldÄ±" gÃ¶stergesi Ã§Ä±karÄ±lÄ±p yerel geÃ§miÅŸ noktalarÄ±na iÅŸleniyor; `computeStats` gÃ¼nlÃ¼k satÄ±ÅŸ deltasÄ± + patlama gÃ¼nÃ¼ + 7 gÃ¼nlÃ¼k ortalama Ã¼retiyor; dashboard'da satÄ±ÅŸ patlamasÄ± bar grafiÄŸi. Zor test: patlama demosu fixture'da uÃ§tan uca (1000â†’1950, zirve 750/gÃ¼n) + birim satÄ±ÅŸ serisi. Fixture **88/88**, mock **20/20**.
- [backend] GeliÅŸtirme turu (kullanÄ±cÄ± isteÄŸiyle): havuzdaki arama sayfasÄ± kayÄ±tlarÄ± artÄ±k collector turlarÄ±nda ve benzer-Ã¼rÃ¼n aramasÄ±nda atlanÄ±yor (`isSearchUrl` korumasÄ±; iÃ§erik tarafÄ±ndaki korumayla aynÄ± yol listesi). Mevcut kirli kayÄ±tlar silinmiyor â€” geÃ§miÅŸleri havuzda kalÄ±yor ama artÄ±k sahte geÃ§miÅŸ noktasÄ± Ã¼retmiyorlar. Mock'a arama-kaydÄ± adÄ±mÄ± eklendi: **18/18**, fixture **82/82**.
- [hata-botu] 04:44 turu: envanter â€” syntax 39/39, demo 8099=200, repo botu taze (son 02:34, automation 08:22'de), site botu 5/6 (Trendyol 403 kayÄ±tlÄ±, bypass yok). DÃ¼zeltme: canlÄ± test Ã¼rÃ¼n seÃ§iminde sponsorlu reklam linkleri eleniyor (Ã¶nce /dp/|-p-|/urun/ iÃ§eren sponsor-dÄ±ÅŸÄ± link); Amazon bu turda "ÃœzgÃ¼nÃ¼z" hata sayfasÄ±na dÃ¼ÅŸtÃ¼ÄŸÃ¼ iÃ§in yol canlÄ±da tetiklenmedi (Ã¶nceki koÅŸuda Ã¼rÃ¼n kanÄ±tlÄ±, gÃ¼nlÃ¼k canlÄ± bot tekrar deneyecek). Fixture 79/79, mock 16/16.
- [gecmis-botu] 04:44 Ã¶lÃ§Ã¼mÃ¼: collector pool=19 fixtÃ¼r aÄŸÄ±rlÄ±klÄ±; son turdaki 13 hata kapanmÄ±ÅŸ fixture sunucusuna (18100) ait test kayÄ±tlarÄ±ndan. Havuzda n11 arama sayfasÄ±nÄ±n Ã¼rÃ¼n diye kaydedildiÄŸi gÃ¶rÃ¼ldÃ¼ (kirli kayÄ±t). GeliÅŸtirme: arama/listeleme sayfalarÄ± artÄ±k Ã¼rÃ¼n diye Ã§Ä±karÄ±lmÄ±yor (`sr/ara/arama/s/search` yol korumasÄ±) â€” havuz kirlenmesi ve sahte geÃ§miÅŸ noktalarÄ± bitti; mevcut kirli kayÄ±tlar geÃ§miÅŸleriyle havuzda kalÄ±r, yeni ziyaretlerde oluÅŸmaz. Fixture'a negatif arama senaryosu eklendi: **79/79**, mock **16/16**.
- [backend] MCP/saÄŸlÄ±k 03:44 turu: 11/11 otomasyon aktif; saatlikler 6'ÅŸar kez koÅŸmuÅŸ, repo/kontrol/MCP 1'er kez, diÄŸerlerinin ilk koÅŸularÄ± bugÃ¼n ilerleyen saatlerde (nextDue gelecekte, geciken yok). `otomasyonlar.json` gerÃ§ek listeyle birebir (11/11). Durum dosyalarÄ± taze (repo 1.2 sa, SON_DURUM 1 sa, canlÄ± son raporlar 02:46) â€” bayat bot yok, tazeleme gerekmedi.
- [hata-botu] 02:44 turu: envanter â€” syntax 39/39, demo 8099=200, repo botu taze (automation 02:24 koÅŸusu, hata yok), site botu 5/6 (Trendyol 403 kayÄ±tlÄ±, bypass yok). DÃ¼zeltme: canlÄ± testte `--only` koÅŸusu gÃ¼nlÃ¼k rapor dosyasÄ±nÄ± eziyordu â†’ tek-site koÅŸularÄ± artÄ±k `<tarih>-<site>.md` yazÄ±yor (tam koÅŸu dosyasÄ± korunuyor, canlÄ± doÄŸrulandÄ±). Amazon bu turda Ã¼rÃ¼n+baÅŸlÄ±k doÄŸru okundu (â‚º1.425, #productTitle dÃ¼zeltmesi canlÄ±da doÄŸrulandÄ±).
- [gecmis-botu] 02:44 Ã¶lÃ§Ã¼mÃ¼: collector pool=17, son tur 2 bakÄ±ldÄ±/0 hata (Ã¶lÃ¼ kayÄ±t korumasÄ± fixture artÄ±klarÄ±nÄ± elemeye baÅŸladÄ±); demo bu profilde 1 nokta. GeliÅŸtirme: `PRICE_TRACKER_HISTORY` cleanUrl dalÄ± artÄ±k yerelin yanÄ±na sunucudaki aynÄ± Ã¼rÃ¼nÃ¼n geÃ§miÅŸini de birleÅŸtiriyor (kitle geÃ§miÅŸi panelde gÃ¶rÃ¼nÃ¼r). Mock'a seed'li birleÅŸme adÄ±mÄ± eklendi: **15/15**, fixture **78/78**.
- [backend] 02:44 kontrol turu: syntax 4/4 + manifest OK, demo 8099=200 ve `__PRICE_TRACKER_DATA__` fiyat 1299.9 doÄŸrulandÄ± (show). Repo botu automation ile 02:24'te taze koÅŸmuÅŸ (63 repo, 2 yeni klon, hata yok) â€” adÄ±m 3 tetiklenmedi. BÃ¶lÃ¼m 8'deki Freebuff uyarÄ±larÄ± doÄŸrulandÄ±: `[hidden]` korumasÄ± ve `ensureAlarm()` yerinde; `mergeHist` dÃ¶nÃ¼ÅŸÃ¼mÃ¼ tek yerde (ts ilavesi sÃ¶zleÅŸme alanlarÄ±nÄ± deÄŸiÅŸtirmez). GeliÅŸtirme: dashboard-bot'a adaptif rate-limit kalkanÄ± â€” kalan hak â‰¤2 ise pencere sÄ±fÄ±rlanmasÄ±nÄ± bekler (02:24 koÅŸusundaki 60 sn cezai beklemeyi Ã¶nler); `--per-query=1` koÅŸusunda kalkan canlÄ± tetiklendi (kalan=1, 52 sn) ve tur hatasÄ±z bitti. Supabase placeholder notu: dokunulmadÄ±, kullanÄ±cÄ±ya tekrar sorulmadÄ±.

## 10. 12 AralÄ±k â€” Ã§ok siteli eÅŸleÅŸme barkodla + arayÃ¼z temizlik turu

### SÃ¶zleÅŸmeye eklenenler (arayÃ¼z bunlarÄ± kullanabilir)
- `product.gtin`: sayfadaki JSON-LD'den okunan barkod (`gtin13/gtin14/gtin12/gtin8/gtin/mpn`), yoksa `null`. Demo sayfada `8690000000017`.
- `PRICE_TRACKER_GROUP` artÄ±k `gtin` de kabul ediyor: `{ type: "PRICE_TRACKER_GROUP", title, cleanUrl, gtin }`.
- `PRICE_TRACKER_GROUP` cevabÄ±ndaki her Ã¶ÄŸe iki alan daha taÅŸÄ±yor: `match: "gtin" | "title"` (neden eÅŸleÅŸti) ve `gtin`.
- EÅŸleÅŸme kuralÄ±: **barkod aynÄ±ysa Ã¼rÃ¼n aynÄ±dÄ±r** â€” baÅŸlÄ±k hiÃ§ benzemese de eÅŸleÅŸir. Barkod yoksa baÅŸlÄ±k benzerliÄŸi **farklÄ± sitede â‰¥ 0,5**, **aynÄ± sitenin baÅŸka ilanÄ±nda â‰¥ 0,7** (renk/beden varyantÄ± karÄ±ÅŸmasÄ±n).
- **AynÄ± Ã¼rÃ¼nÃ¼n baÅŸka ilanlarÄ± da kÄ±yasa giriyor** (12 AralÄ±k): `PRICE_TRACKER_GROUP` cevabÄ±ndaki her Ã¶ÄŸe `sameSite: true|false` taÅŸÄ±r; taraf baÅŸÄ±na en fazla **8 ilan** dÃ¶ner. "BaÅŸka site ÅŸartÄ±" kalktÄ± â€” aynÄ± sitenin baÅŸka satÄ±cÄ±sÄ± da eÅŸleÅŸir.
- `reviews[].source`: `"json-ld"` (sayfanÄ±n kendi JSON verisi) veya `"page"` (ekrandaki yorum kartÄ±). Yorum metni hiÃ§bir zaman uydurulmaz.

### ArayÃ¼z (bu ajan)
- **SatÄ±ÅŸ geÃ§miÅŸi (12 AralÄ±k, kullanÄ±cÄ± isteÄŸi):** `#salesPanel` baÅŸlÄ±ÄŸÄ± "satÄ±ÅŸ geÃ§miÅŸi" oldu; grafiÄŸin altÄ±nda `#salesTable` / `#salesRows` tablosu var (en yeni Ã¼stte, en fazla 30 satÄ±r: tarih Â· gÃ¼nlÃ¼k artÄ±ÅŸ Â· toplam satÄ±ÅŸ). Grafik aynÄ± gÃ¼ne dÃ¼ÅŸen noktalarÄ± tek Ã§ubukta toplar, "patlama" etiketi Ã§erÃ§eve dÄ±ÅŸÄ±na taÅŸmaz. Veri yeni deÄŸil: `stats.history[].sales` alanÄ±nÄ±n okunmasÄ±. SÄ±nÄ±r: satÄ±ÅŸ geÃ§miÅŸi de fiyat geÃ§miÅŸi gibi **yalnÄ±z eklentinin kendi Ã¶lÃ§tÃ¼ÄŸÃ¼ gÃ¼nlerden** kurulur; siteler geriye dÃ¶nÃ¼k "satÄ±ldÄ±" sayÄ±sÄ± vermiyor.
- `dashboard.css` / `popup.css` v3: tek Ã¶lÃ§Ã¼ Ã¶lÃ§eÄŸi (`--s1..--s5`, `--r-sm/md/lg`), tek kart yÃ¼zeyi, hap biÃ§imli grafik legend'i, saÄŸa yaslÄ± sayÄ±sal tablo, `:focus-visible`, ince kaydÄ±rÄ±cÄ±, `prefers-reduced-motion`. **Palet deÄŸiÅŸmedi** (bÃ¶lÃ¼m 7 tablosu aynen geÃ§erli).
- SatÄ±ÅŸ grafiÄŸi boÅŸken kocaman boÅŸ kutu kalÄ±yordu; artÄ±k gizleniyor. Sebep: `SVGElement`'te `.hidden` Ã¶zelliÄŸi yok, `setAttribute("hidden","")` ÅŸart.
- Ana grafikte tek kayÄ±t varsa "tek kayÄ±t â€” geÃ§miÅŸ her gÃ¼n bÃ¼yÃ¼r" notu basÄ±lÄ±yor.
- Yeni gÃ¶rsel kontrol betiÄŸi: `demo/shot-dash.mjs` â†’ `%TEMP%/ft-dash.png`. AyrÄ± headless Chrome kullanÄ±r, kullanÄ±cÄ±nÄ±n tarayÄ±cÄ±sÄ±na dokunmaz.
- UÃ§tan uca test: **41/41 geÃ§ti** (yeni kontroller: barkod sayfadan okundu; barkod baÅŸlÄ±k benzemese de Ã¼rÃ¼nÃ¼ eÅŸleÅŸtirdi; aynÄ± sitenin baÅŸka ilanÄ± kÄ±yasa girdi; "en dÃ¼ÅŸÃ¼k" Ã§izgisi ve lejantÄ± Ã§izildi).
- **KÄ±yas gÃ¶rÃ¼nÃ¼mÃ¼ (12 AralÄ±k)**: ana grafikte dÃ¼z Ã§izgi bu sayfa, kesikli Ã§izgiler diÄŸer ilanlar (en fazla 3), coral `#e08a63` kesikli Ã§izgi **gÃ¼n gÃ¼n en dÃ¼ÅŸÃ¼k** (tÃ¼m ilanlarÄ±n minimumu). Lejant her ilanÄ±n son fiyatÄ±nÄ± yazar; en ucuz ilan bu sayfadan dÃ¼ÅŸÃ¼kse "en ucuz ilan X Â· %Y dÃ¼ÅŸÃ¼k" notu Ã§Ä±kar. KÄ±yas yoksa lejant hiÃ§ gÃ¶rÃ¼nmez.
- Fiyat etiketi fiyat eksenindeki sayÄ±nÄ±n Ã¼stÃ¼ne biniyordu; artÄ±k etikete 12 px'den yakÄ±n eksen sayÄ±sÄ± yazÄ±lmÄ±yor.
- [backend] Tema bÃ¼tÃ¼nlÃ¼ÄŸÃ¼ (kullanÄ±cÄ± isteÄŸi): tema deÄŸiÅŸince grafik de tamamen o temaya geÃ§iyor â€” koyu/simsiyah/beyaz; beyazda grafik alanÄ± beyaz, Ä±zgara/etiketler aÃ§Ä±k temaya gÃ¶re (CSS deÄŸiÅŸkenleri `--chart-bg/--chart-grid/--up/--down/--ma7/--ma25` + Ã§izim anÄ±nda `getComputedStyle` okuma, tema butonu grafiÄŸi yeniden boyar). Yeni dashboard: takip havuzu paneli (son Ã¼rÃ¼nler + "geÃ§miÅŸi aÃ§" ile Ã§apraz geÃ§miÅŸ). DoÄŸrulama: sentetik mum render'Ä± (60 rect) + tema dÃ¶ngÃ¼sÃ¼ (#000/#fff/#161513) + beyaz tema ekran gÃ¶rÃ¼ntÃ¼sÃ¼.
- [backend] ArayÃ¼z v5 (kullanÄ±cÄ± isteÄŸi â€” iOS cam gÃ¶rÃ¼nÃ¼m): SF yazÄ± ailesi + ferah boÅŸluk Ã¶lÃ§eÄŸi (s1-s5 bÃ¼yÃ¼tÃ¼ldÃ¼, kartlar 20px kÃ¶ÅŸe), butonlar/chip'ler/range gruplarÄ± buzlu cam (blur + yarÄ± saydam), KPI kartlarÄ± cam widget (renkli Ã¼st Ã§izgiler kaldÄ±rÄ±ldÄ±). Grafik renkleri tema deÄŸiÅŸkenlerinden okunuyor (`--up/--down/--ma7/--ma25/--chart-grid/--dim`); beyaz temada grafik alanÄ± da beyaz. DoÄŸrulama: koyu+beyaz ekran gÃ¶rÃ¼ntÃ¼leri.
- [backend] Uzunluk/boÅŸluk dÃ¼zeltmesi (kullanÄ±cÄ± geri bildirimi): Ã¼rÃ¼n baÅŸlÄ±ÄŸÄ± 2 satÄ±rla sÄ±nÄ±rlÄ±, kanonik URL tek satÄ±r elipsle kÄ±saltÄ±lÄ±yor (uzun affiliate parametreli linkler alanÄ± ÅŸiÅŸirmiyor), yorum metinleri 3 satÄ±rla sÄ±nÄ±rlÄ±, hiÃ§ satÄ±ÅŸ verisi yoksa satÄ±ÅŸ paneli bÃ¼tÃ¼nÃ¼yle gizleniyor. Denetim: tam sayfa gÃ¶rÃ¼ntÃ¼sÃ¼ + taÅŸma taramasÄ± temiz.
- [hata-botu] 09:10 turu: envanter â€” syntax 41/41, demo 8099=200, repo botu taze (automation 08:24 koÅŸusu, hata yok). DÃ¼zeltme: crosshair eksen etiketleri eklendi (saÄŸ eksende imleÃ§ fiyatÄ± + altta tarih, OKX deseni); hover ile doÄŸrulandÄ± (imleÃ§ fiyatÄ± â‚º1.298,79 eksende gÃ¶rÃ¼nÃ¼r). Not: Ã¶nceki fixture koÅŸusu profil sekme yorgunluÄŸunda takÄ±lÄ± kaldÄ± â€” sÃ¼reÃ§ sonlandÄ±rÄ±lÄ±p taze profilde yeniden koÅŸuldu, 88/88 PASS alÄ±ndÄ±.
- [gecmis-botu] 09:10 Ã¶lÃ§Ã¼mÃ¼: collector pool=19, son tur 9 bakÄ±ldÄ±/0 hata/5.1 sn (Ã¶lÃ¼+arama kayÄ±tlarÄ± elenince turlar hÄ±zlandÄ±); demo geÃ§miÅŸi bu profilde 1 nokta, changing bu profilde yok. Bu turda kod deÄŸiÅŸikliÄŸi yok â€” geÃ§miÅŸ hattÄ± saÄŸlÄ±klÄ± (mergeHist ts/sales + cross-site birleÅŸme Ã¶nceki turlarda doÄŸrulandÄ±), churn yapÄ±lmadÄ±.
- [backend] Katalog uzlaÅŸmasÄ± v6 (kullanÄ±cÄ± UI kataloÄŸu turu): clip-fabrikasi ui-katalog desenleri mevcut panele iÅŸlendi â€” Lucide tarzÄ± el Ã§izimi SVG ikonlar (header butonlarÄ± + secnav, paket yok), iskelet yÃ¼kleme (shimmer, reduced-motion gÃ¼venli), Freebuff v4'Ã¼n parlak seri renkleri soluk palete geri Ã§ekildi (`--up #2F6B4F`, `--down #9E3D34`, `--ma7 #B07A45`, `--ma25 #8F8AB0`; neon yok). DoÄŸrulama: panel canlÄ± (trust 67â€“72/100, yorumlar, havuz 19), tema dÃ¶ngÃ¼sÃ¼ Ã¶lÃ§Ã¼mÃ¼ (light #ffffff / koyu #161513 / pitch #000000 â€” `--chart-bg` her temada peÅŸinden gidiyor), ekran gÃ¶rÃ¼ntÃ¼sÃ¼ temiz. `.tasarim-yedek/` gitignore'a alÄ±ndÄ± (Freebuff yedekleri repoya girmez).
- [backend] v7 kullanÄ±cÄ± turu: grafik panelin EN ÃœSTÃœNE taÅŸÄ±ndÄ± (secnav altÄ±); Alan/Ã‡izgi/Mum sorunu â€” canlÄ±da modlarÄ±n doÄŸru Ã§alÄ±ÅŸtÄ±ÄŸÄ± Ã¶lÃ§Ã¼ldÃ¼ (Alan=areaG dolgulu, Ã‡izgi=dolgusuz, Mum=26 gÃ¶vde) ancak test profilindeki demo geÃ§miÅŸi 1 noktada kaldÄ±ÄŸÄ± iÃ§in Ã¼Ã§Ã¼ de aynÄ± gÃ¶rÃ¼nÃ¼yordu; geÃ§miÅŸ 12 noktaya tohumlanÄ±p demo sekmesi yenilenince ayrÄ±m netleÅŸti. Renkler: turuncu/sÄ±cak renk tamamen kaldÄ±rÄ±ldÄ± (accent, aktif sekme, MA7 kil â†’ nÃ¶tr gri #9AA0A6, MA25 â†’ #6B7078, MIN/cross Ã§izgileri gri, yÄ±ldÄ±zlar ve gÃ¼ven skoru nÃ¶tr gri, popup vurgularÄ± da nÃ¶tre Ã§ekildi). YeÅŸil/kÄ±rmÄ±zÄ± yalnÄ±z ana grafik iÃ§inde (`--up/--down`); grafik dÄ±ÅŸÄ± --good/--bad nÃ¶tr gri. Blur kaldÄ±rÄ±ldÄ± (backdrop-filter kapalÄ±, cam tonlarÄ± solid). DoÄŸrulama: syntax OK, mod probu Ã¼Ã§ modda ayrÄ±, tema dÃ¶ngÃ¼sÃ¼ (#ffffff/#161513/#000000), ekran gÃ¶rÃ¼ntÃ¼sÃ¼ (OpenCode tarayÄ±cÄ±sÄ±nda aÃ§Ä±ldÄ±).
- [backend] v8 kullanÄ±cÄ± turu: Ã¼rÃ¼n adÄ± grafik baÅŸlÄ±ÄŸÄ±nÄ±n yanÄ±na alÄ±ndÄ± (`#chartTitle`, tÄ±klanabilir Ã¼rÃ¼n baÄŸlantÄ±sÄ±); satÄ±ÅŸ grafiÄŸinde yeÅŸil/kÄ±rmÄ±zÄ± geri geldi (Ã§ubuklar `--up`, patlama `--down`); bÃ¼yÃ¼t dÃ¼ÄŸmeleri â€” ana grafik (900Ã—300â†’1240Ã—520 tuvalde yeniden Ã§izim) ve satÄ±ÅŸ grafiÄŸi (900Ã—160â†’1240Ã—300), KPI kartlarÄ±na tÄ±klayÄ±nca mini grafik bÃ¼yÃ¼r; rakamlar gÃ¼ncellenince kÄ±sa flaÅŸ (`numflash`); son Ã¼Ã§ bÃ¶lÃ¼m (Benzer/Havuz/KayÄ±t Defteri) katlanÄ±r: varsayÄ±lan gizli, baÅŸlÄ±ÄŸa dokununca aÃ§Ä±lÄ±r, secnav tÄ±klamasÄ± da aÃ§ar, ÅŸablon/boÅŸ durumlar gizli gÃ¶vdede derli toplu. DoÄŸrulama (CDP): fold varsayÄ±lanÄ± true,true,true; tÄ±kâ†’aÃ§Ä±k+12 satÄ±r; bÃ¼yÃ¼t viewBox 1240x520â†”900x300; satÄ±ÅŸ renkleri #2F6B4F/#9E3D34; syntax OK; ekran gÃ¶rÃ¼ntÃ¼sÃ¼ OpenCode tarayÄ±cÄ±sÄ±nda.
- [backend] v9 gece dÃ¼zeni (kullanÄ±cÄ± isteÄŸi): yazÄ±lar kÄ±saltÄ±ldÄ± (Ã¼st baÅŸlÄ±k, satÄ±ÅŸ boÅŸ durumu, gÃ¼ven notu, lejant, kayÄ±t sayÄ±sÄ±, sahte indirim/fÄ±rsat aÃ§Ä±klamalarÄ±, yorum ve benzer boÅŸ durumlarÄ± tek cÃ¼mle); yazÄ± tipi Inter variable (yerel `fonts/InterVariable.woff2`, 344 KB, @font-face + font-display swap; CDP doÄŸrulamasÄ± document.fonts.check=true). Botlar: eski otomasyon ID'leri backend'de bulunamadÄ± (liste boÅŸ, pause "not found") ve gÃ¼ncelleme aracÄ± yok â€” 11 botun tamamÄ± `every 6 hours` ile yeniden kuruldu (yeni ID'ler gunluk-bot/otomasyonlar.json'da senkronlandÄ±; ilk koÅŸu 16:24). DoÄŸrulama: syntax OK, panel canlÄ±, ekran gÃ¶rÃ¼ntÃ¼sÃ¼ OpenCode tarayÄ±cÄ±sÄ±nda.
- [backend] v10 ferahlÄ±k (kullanÄ±cÄ±: "aralarÄ±na boÅŸluk bÄ±rak, her yer Ã§ok sÄ±kÄ±ÅŸÄ±k"): bÃ¶lÃ¼m arasÄ± margin 16â†’30px, secnav altÄ± 26px, KPI kart aralÄ±ÄŸÄ± 10â†’16px, panel iÃ§ padding 16â†’22px, grafik baÅŸlÄ±ÄŸÄ±/lejant aralÄ±klarÄ±, yorum aralÄ±ÄŸÄ± 16px, iskelet boÅŸluklarÄ± hizalandÄ±. DoÄŸrulama: panel canlÄ± (12 kayÄ±t), ekran gÃ¶rÃ¼ntÃ¼sÃ¼ v11 OpenCode tarayÄ±cÄ±sÄ±nda.
- [backend] v11 yedi sekme (kullanÄ±cÄ± isteÄŸi): Ã¼st menÃ¼deki 7 Ã¶ÄŸe artÄ±k gerÃ§ek sekme â€” her biri kendi sayfasÄ± gibi yalnÄ±z kendi bÃ¶lÃ¼mÃ¼nÃ¼ gÃ¶sterir (`switchTab`, `.tab-off`, son sekme `ft-tab` ile hatÄ±rlanÄ±r, katlanÄ±r bÃ¶lÃ¼mler sekmede otomatik aÃ§Ä±lÄ±r, "geÃ§miÅŸi aÃ§" Fiyat sekmesine dÃ¶ner). SÄ±ra: Fiyat, SatÄ±ÅŸ, **Benzer ÃœrÃ¼nler (3.)**, GÃ¼ven, Yorumlar, Havuz, KayÄ±t Defteri. Her sekmeye grafik: Benzer=fiyat karÅŸÄ±laÅŸtÄ±rma Ã§ubuklarÄ± (bu sayfa yeÅŸil), GÃ¼ven=0-100 skor gÃ¶stergesi, Yorumlar=yÄ±ldÄ±z daÄŸÄ±lÄ±m Ã§ubuklarÄ±, Havuz=fiyat Ã§ubuklarÄ±, KayÄ±t=mini fiyat Ã§izgisi; veri yoksa grafik gizlenir. DoÄŸrulama: CDP probu 7 sekmede doÄŸru bÃ¶lÃ¼m+grafik (chart 14 rect, satÄ±ÅŸ 11, gÃ¼ven 2, yorum 2, havuz 6, kayÄ±t mini 1 path; benzer demo havuzda Ã¼rÃ¼n olmadÄ±ÄŸÄ±ndan boÅŸ+gizli). Not: show.mjs sonrasÄ± ilk probda aralÄ±klÄ± yanlÄ±ÅŸ sekme okundu â€” kÃ¶k neden uzantÄ± yeniden yÃ¼klenirken tÄ±klama yarÄ±ÅŸÄ± (yerleÅŸik panelde tekrarlÄ± tÄ±klama 4/4 doÄŸru, `check-tabs3`); Ã¼rÃ¼nde dÃ¼zeltme gerekmedi. Ekran gÃ¶rÃ¼ntÃ¼leri (Fiyat + Benzer) OpenCode tarayÄ±cÄ±sÄ±nda.
- [backend] Kontrol turu (16:24): backend saÄŸlÄ±klÄ± â€” background/content syntax OK, collector havuz 19 son tur checked=1/due=1/0 hata/816ms, demo 8099=200. KanÄ±tlÄ± kusur yok; kod deÄŸiÅŸikliÄŸi yapÄ±lmadÄ±, churn yok.
- [backend] Optimizasyon+MCP saÄŸlÄ±k turu (16:24): Ã¶lÃ§Ã¼m â€” repos 81.1 MB (7 klon, boÅŸ olan 0), siteler 6.6 MB, katalog 749.6 KB/63 kayÄ±t tekil, bot loglarÄ± 8.5/1.7 KB (rotasyon gereksiz). GÃ¼venli tek optimizasyon adayÄ± Ã§Ä±kmadÄ±. MCP saÄŸlÄ±k: automation.list = 11 aktif, hepsi every 6 hours, otomasyonlar.json ile ID'ler birebir senkron; CDP 9222 canlÄ±; durum tazeliÄŸi taze (site-bot 16:26).
- [backend] Kalite turu (16:24): mock 21/21, fixture E2E 88/88 (taze resolver profili), manifest hatalarÄ± 0. Rapor: kalite-raporlari/2026-12-12-1624.md. Hata bulunamadÄ±.
- [backend] CanlÄ± test turu (16:24, resolver'sÄ±z profil): 4/4 sitede Ã§Ä±karÄ±m baÅŸarÄ±lÄ± â€” Trendyol â‚º899 JSON-LD â˜…4.3/302 trust 67; Hepsiburada â‚º7.999 â˜…4.4/44.460 trust 72; Amazon â‚º1.425 DOM â˜…5/13.833 trust 57; N11 â‚º12.599 â˜…4.5/275 trust 52. Raporlar: canli-test-raporlari/2026-12-12-{site}.md.
- [hata-botu] 16:24 turu: envanter yeÅŸil (syntax demo+backend OK, demo 200, bot durumlarÄ± taze, collector 0 hata). Tek somut dÃ¼zeltme: demo/check-tabs.mjs'e uzantÄ±-reload sonrasÄ± 2.5 sn oturma beklemesi eklendi â€” show.mjs hemen ardÄ±ndan koÅŸulan sekme probunda aralÄ±klÄ± yanlÄ±ÅŸ-sekme okunuyordu; dÃ¼zeltme sonrasÄ± yarÄ±ÅŸ senaryosunda 7/7 doÄŸru. ÃœrÃ¼n hatasÄ± yoktu (yerleÅŸik panel tÄ±klamalarÄ± 4/4 doÄŸruydu).
- [gecmis-botu] 16:24 Ã¶lÃ§Ã¼mÃ¼: collector pool=19, son tur checked=1 hata=0 816ms; demo yerel geÃ§miÅŸ 12 nokta (ts/sales korunuyor), mergeHist mock'ta 21/21 iÃ§inde doÄŸrulandÄ±, cross-site eÅŸleÅŸme fixture'da PASS. Bu turda kod deÄŸiÅŸikliÄŸi yok â€” geÃ§miÅŸ hattÄ± saÄŸlÄ±klÄ±, churn yapÄ±lmadÄ±.
- [backend] AraÅŸtÄ±rma turu (16:24): GitHub API taramasÄ± (websearch 402 verdi). Ã–ne Ã§Ä±kanlar: changedetection.io (36kâ˜…, MCP'li deÄŸiÅŸim izleme), akakce-mcp (TR fiyat MCP), Snagr (self-host fiyat takip mimari referans), Outscraper MCP (yorum Ã§Ä±karma). Kurulum yapÄ±lmadÄ±; rapor: arastirma/2026-12-12-mcp-fiyat.md.
- [backend] Kontrol turu (22:25): backend saÄŸlÄ±klÄ± â€” background/content syntax OK, collector havuz 5 (4 canlÄ± Ã¼rÃ¼n+demo) son tur checked=5/due=5/0 hata, N11 fiyatÄ± collector ile 12.599â†’12.625 gÃ¼ncellendi (canlÄ± akÄ±ÅŸ Ã§alÄ±ÅŸÄ±yor). KanÄ±tlÄ± kusur yok; kod deÄŸiÅŸikliÄŸi yapÄ±lmadÄ±.
- [backend] Optimizasyon+MCP saÄŸlÄ±k turu (22:25): Ã¶lÃ§Ã¼m â€” repos 89.7 MB (9 klon, boÅŸ 0), siteler 7.1 MB, katalog 749.8 KB/63 tekil, loglar 11.6/3.3 KB (rotasyon gereksiz). GÃ¼venli tek optimizasyon adayÄ± Ã§Ä±kmadÄ±. MCP saÄŸlÄ±k: 11 otomasyon aktif/every 6 hours/runs=2, otomasyonlar.json senkron, CDP 9222 canlÄ±, durum dosyalarÄ± taze (dashboard 20:23, site 20:39, SON_DURUM 22:24), demo 8099=200 (iptal edilen serve shell'ine raÄŸmen servis ayakta).
- [backend] Kalite turu (22:25): mock 21/21, fixture 88/88 (pt-profile26), manifest hatalarÄ± 0. Rapor: kalite-raporlari/2026-12-12-2225.md.
- [backend] CanlÄ± test turu (22:25, resolver'sÄ±z profil): 4/4 â€” Trendyol â‚º899 trust 67; Hepsiburada â‚º7.999 trust 72; Amazon â‚º1.425 DOM trust 57; N11 â‚º900 â˜…4.5/621 trust 57 (arama tÄ±klamasÄ± bu tur Xiaomi Ã¼rÃ¼nÃ¼ne indi). Raporlar canli-test-raporlari/ altÄ±nda gÃ¼ncellendi.
- [hata-botu] 22:25 turu: envanter yeÅŸil â€” demo 8099=200, CDP canlÄ±, backend+demo syntax OK, bot durumlarÄ± taze, collector 0 hata. Ä°ptal edilen serve.mjs arka plan shell'ine raÄŸmen demo servis vermeye devam ediyor (ayrÄ±ca Ã¶rnek Ã§alÄ±ÅŸÄ±yor). Somut Ã¼rÃ¼n hatasÄ± yok; dÃ¼zeltme yapÄ±lmadÄ±.
- [gecmis-botu] 22:25 Ã¶lÃ§Ã¼mÃ¼: canlÄ± profilde havuz 5, son tur checked=5 hata=0; N11 fiyatÄ± collector gÃ¼ncellemesiyle deÄŸiÅŸti (geÃ§miÅŸ hattÄ± canlÄ±da da iÅŸliyor), mergeHist mock 21/21 iÃ§inde PASS. Kod deÄŸiÅŸikliÄŸi yok â€” churn yapÄ±lmadÄ±.
- [backend] AraÅŸtÄ±rma turu (22:25): GitHub API â€” supabase-mcp-server (837â˜…, anahtar sonrasÄ± aday), crawl4ai/Scrapling (Ã§Ä±karÄ±m referanslarÄ±), MercadoTrack extension (tek-site fiyat geÃ§miÅŸi Ã¶rneÄŸi). Kurulum yok; rapor: arastirma/2026-12-12-mcp-fiyat-2225.md.
- [backend] Kontrol turu (04:24): backend saÄŸlÄ±klÄ± (collector checked=7/due=7/0 hata). Tek gÃ¼venli iyileÅŸtirme uygulandÄ±: Amazon yinelenen havuz kaydÄ± â€” arama tÄ±klama parametreleri (dib/dib_tag/qid/sr/th/keywords/crid/sprefix) ve yol /ref= segmenti canonicalUrl'de temizlenmiyor, aynÄ± Ã¼rÃ¼n (B0CDM94MJL) havuzda iki kayda bÃ¶lÃ¼nÃ¼yordu. DÃ¼zeltme: content.js STRIP_PARAMS + Amazon /ref= yol temizliÄŸi; background.js registerTracked site+externalId eÅŸleÅŸmesinde mevcut anahtarÄ± gÃ¼nceller (yeni kayÄ±t aÃ§maz). DoÄŸrulama: syntax OK, mock 21/21, fixture 88/88, canlÄ± Amazon ziyareti sonrasÄ± havuz 7â†’7 (birleÅŸme Ã§alÄ±ÅŸÄ±yor; dÃ¼zeltme Ã¶ncesi iki yinelenen kayÄ±t yerinde duruyor, kendiliÄŸinden temizlenmez).
- [backend] Optimizasyon+MCP saÄŸlÄ±k turu (04:24): Ã¶lÃ§Ã¼m â€” repos 97.7 MB (9 klon, boÅŸ 0), siteler 6.6 MB, katalog 750 KB/63 tekil, loglar 14.2/4.1 KB. Optimizasyon adayÄ± yok (bu turun kazancÄ± kontrol dÃ¼zeltmesidir). MCP saÄŸlÄ±k: 11 bot aktif every 6 hours runs=3, otomasyonlar.json senkron, CDP 9222 canlÄ±, demo 8099=200; durumlar taze (dashboard 02:24, site 22:26, SON_DURUM 22:29 â€” gunluk shell bu turda koÅŸtu).
- [backend] Kalite turu (04:24): mock 21/21, fixture 88/88 (pt-profile27), manifest 0 hata; dÃ¼zeltme sonrasÄ± regresyon yok (canlÄ± Amazon ziyareti havuzu bÃ¼yÃ¼tmedi). Rapor: kalite-raporlari/2026-12-13-0424.md.
- [backend] CanlÄ± test turu (04:24, resolver'sÄ±z profil): 4/4 â€” Trendyol â‚º899 trust 52; Hepsiburada â‚º7.999 trust 72; Amazon â‚º1.425 trust 57; N11 â‚º900 trust 57. Raporlar canli-test-raporlari/2026-12-13-{site}.md.
- [hata-botu] 04:24 turu: envanter yeÅŸil â€” demo 200, CDP canlÄ±, backend+demo syntax OK, bot durumlarÄ± taze, collector checked=7 hata=0. Somut Ã¼rÃ¼n hatasÄ± yok; bu turun tek dÃ¼zeltmesi kontrol botunun Amazon yinelenen havuz kaydÄ± fix'idir (yukarÄ±da).
- [gecmis-botu] 04:24 Ã¶lÃ§Ã¼mÃ¼: havuz 7, son tur checked=7/due=7/0 hata/6.1sn; demo yerel geÃ§miÅŸ gÃ¼n-bazlÄ± birikiyor (12 Ara + 13 Ara aynÄ± fiyat iki gÃ¼n noktasÄ±); mergeHist mock 21/21 PASS. Kod deÄŸiÅŸikliÄŸi yok.
- [backend] AraÅŸtÄ±rma turu (04:24): supabase-mcp-server (837â˜…, anahtar turunda aday), crawl4ai/Scrapling referanslarÄ±, MercadoTrack tek-site eklenti Ã¶rneÄŸi. Kurulum yok; rapor: arastirma/2026-12-13-mcp-fiyat.md.
- [backend] Kontrol turu (10:24): backend saÄŸlÄ±klÄ± â€” syntax OK, collector checked=8/due=8/0 hata/4.8sn. KanÄ±tlÄ± kusur yok; kod deÄŸiÅŸikliÄŸi yapÄ±lmadÄ± (Amazon yinelenen kayÄ±t dÃ¼zeltmesi Ã¶nceki turda doÄŸrulandÄ±, bu turda yeni yinelenen oluÅŸmadÄ±).
- [backend] Optimizasyon+MCP saÄŸlÄ±k turu (10:24): Ã¶lÃ§Ã¼m â€” repos 108.3 MB (13 klon, boÅŸ 0; tur baÅŸÄ±na ~+10 MB bÃ¼yÃ¼yor, silinecek aday yok â€” ÅŸÃ¼phede silme politikasÄ±), siteler 7 MB, katalog 750 KB/63 tekil, loglar 16.6/5.6 KB. MCP saÄŸlÄ±k: 11 bot aktif every 6 hours runs=4, otomasyonlar.json senkron, CDP+demo canlÄ±, durumlar taze.
- [backend] Kalite turu (10:24): mock 21/21, fixture 88/88 (pt-profile28), manifest 0 hata. Rapor: kalite-raporlari/2026-12-13-1024.md.
- [backend] CanlÄ± test turu (10:24): 4/4 â€” Trendyol â‚º899 trust 67; Hepsiburada â‚º7.999 trust 72; Amazon â‚º1.425 trust 57; N11 AirPods â‚º12.625 trust 52 (collector lastPrice ile tutarlÄ±). Raporlar canli-test-raporlari/2026-12-13-{site}.md.
- [hata-botu] 10:24 turu: envanter yeÅŸil â€” demo 200, CDP canlÄ±, syntax OK, bot durumlarÄ± taze, collector 0 hata. Somut hata yok; dÃ¼zeltme yapÄ±lmadÄ±.
- [gecmis-botu] 10:24 Ã¶lÃ§Ã¼mÃ¼: havuz 8, checked=8/due=8/0 hata; demo geÃ§miÅŸi gÃ¼n-bazlÄ± birikiyor (12+13 Ara); mergeHist mock PASS. Kod deÄŸiÅŸikliÄŸi yok.
- [backend] AraÅŸtÄ±rma turu (10:24): browser-use (123kâ˜…), OpenCLI (33kâ˜…), steel-browser ve kÃ¼Ã§Ã¼k MV3 fiyat takipÃ§ileri (price-watcher, Amazon wishlist tracker) tarandÄ±; kurulum yok, rapor: arastirma/2026-12-13-mcp-fiyat-1024.md.
- [backend] DERÄ°N TARAMA modu (kullanÄ±cÄ± isteÄŸi, 10:24 sonrasÄ±): 8 istem botu silinip "kÃ¶kÃ¼ne kadar tara/denetle/dÃ¼zelt/doÄŸrula" istemleriyle yeniden kuruldu (yeni ID'ler otomasyonlar.json'da; 3 shell botu aynÄ±). Site botu derinleÅŸtirildi: ana sayfa + 8 CSS + aynÄ±-origin 4 alt sayfa (sayfa-N.html) + analiz birleÅŸimi (renk/font/token/sÄ±nÄ±f), nazik aralÄ±klarla, robots kontrolÃ¼ sÃ¼rÃ¼yor. DoÄŸrulama: tek tur koÅŸuldu â€” tradingview/grafana/metabase/vercel/shopify her biri +4 alt sayfa ile ok (tokenlar ana sayfa+alt sayfalarda birleÅŸti, Ã¶rn. 80 renk deÄŸiÅŸkeni), trendyol 403 bot duvarÄ± aynen kaydedildi (zorlanmadÄ±). Not: gerÃ§ek sitelere binlerce istek gÃ¶nderilmez; derinlik sayfa kapsamasÄ±yla saÄŸlanÄ±r, hÄ±z/nezaket sÄ±nÄ±rlarÄ± korunur.
- [backend] DERÄ°N kontrol turu (17:42): background.js fonksiyonlarÄ± satÄ±r satÄ±r denetlendi (localWrite/mergeHist/collectCycle/hostGate/rest). Tek somut kusur: rest()'te zaman aÅŸÄ±mÄ± yoktu â€” takÄ±lan Supabase isteÄŸi trackProduct/collector dÃ¶ngÃ¼sÃ¼nÃ¼ kilitleyebilirdi. DÃ¼zeltme: 15 sn AbortController timeout (mock 21/21, fixture 88/88 yeÅŸil). Collector Ã¶lÃ§Ã¼mÃ¼: checked=9/due=9/0 hata.
- [backend] DERÄ°N optimizasyon+MCP saÄŸlÄ±k turu (17:42): tam-log Ã¶lÃ§Ã¼mÃ¼ â€” dashboard-bot 248 satÄ±r (180 sorgu OK, 16 rate-limit beklemesi 16-50 sn, 0 hata, 15 tur); site-bot 110 satÄ±r (Trendyol 403 tekrarÄ± beklenen, 0 hata). Tek gÃ¼venli optimizasyon: klondaki 35.7 MB build-artifact JAR silindi (repos ~122â†’86.7 MB). MCP saÄŸlÄ±k: 11 bot aktif 6h (yeni derin ID'lerle), senkron, CDP+demo canlÄ±, durumlar taze.
- [backend] DERÄ°N kalite turu (17:42): mock 21/21, fixture 88/88 (pt-profile29, unit-stats dahil), manifest 0 hata. Rapor: kalite-raporlari/2026-12-13-1742.md.
- [backend] DERÄ°N canlÄ± turu (17:42): 4/4 â€” Trendyol â‚º899 trust 67; Hepsiburada â‚º7.999 trust 72; Amazon â‚º1.425 trust 57; N11 AirPods â‚º12.650 trust 52. Raporlar canli-test-raporlari/2026-12-13-{site}.md.
- [hata-botu] 17:42 turu: dosya dosya envanter yeÅŸil â€” tÃ¼m JS syntax OK, demo 200, CDP canlÄ±, bot loglarÄ± hatasÄ±z (Trendyol 403'leri bot duvarÄ±, hata deÄŸil), collector 0 hata. Bu turun tek dÃ¼zeltmesi kontrol botunun rest() timeout'udur (yukarÄ±da); hata botu ayrÄ±ca kod deÄŸiÅŸtirmedi.
- [gecmis-botu] 17:42 DERÄ°N Ã¶lÃ§Ã¼mÃ¼ (hist-audit): havuz 9 Ã¼rÃ¼n, hist anahtar 10; tÃ¼m Ã¼rÃ¼nlerde nokta bÃ¼tÃ¼nlÃ¼ÄŸÃ¼ tam (ts'siz nokta 0, maks. gÃ¼n boÅŸluÄŸu 1, demo sales 2/2 korunuyor); ÅŸÃ¼pheli dib'li anahtar 2 = dÃ¼zeltme Ã¶ncesi kalÄ±ntÄ± (yeni kayÄ±tlar birleÅŸiyor, havuz bÃ¼yÃ¼mÃ¼yor). Kod deÄŸiÅŸikliÄŸi yok.
- [backend] DERÄ°N araÅŸtÄ±rma turu (17:42): Discount-Bandit (772â˜…, lisans belirsiz), pricesentinel (MIT, MCP+Ã§ok kanallÄ± alarm deseni), Snagr (AGPL â€” kod gÃ¶mÃ¼lmez). Lisanslar kontrol edildi, kurulum yok; rapor: arastirma/2026-12-13-derin-1742.md.
- [backend] TEK BOT birleÅŸmesi (kullanÄ±cÄ± isteÄŸi): 11 otomasyon silindi, yerine tek "Fiyat Takip â€” tek derin tur botu" (aut_26fe84460001tgW02lcTYnRPqi, every 6 hours, ilk koÅŸu 23:57) kuruldu. GÃ¶revleri: envanter + 3 shell botu (dashboard/site/gÃ¼nlÃ¼k) + derin backend denetimi + ZORUNLU arayÃ¼z dÃ¼zenleme (her turda en az bir gÃ¶rÃ¼nÃ¼r iyileÅŸtirme, renk/tema kurallarÄ±yla) + mock/fixture + canlÄ± 4 site + geÃ§miÅŸ denetimi + optimizasyon + araÅŸtÄ±rma; tur sonunda kullanÄ±cÄ±ya TEK mesaj. otomasyonlar.json tek kayda indirildi. BugÃ¼nÃ¼n arayÃ¼z deÄŸiÅŸiklikleri (v12): hero'da "son Ã¶lÃ§Ã¼m HH:MM", Havuz/KayÄ±t sekme rozetleri (sayÄ±lar), aktif sekme alt Ã§izgisi, 1-7 klavye kÄ±sayolu. DoÄŸrulama: CDP probu (son Ã¶lÃ§Ã¼m+rozetler+tuÅŸ 3â†’Benzer, tuÅŸ 1â†’Fiyat), syntax OK, sekmeler 7/7.
- [backend] GitHub yayÄ±nÄ± (kullanÄ±cÄ± isteÄŸi): proje `Desktop\Fiyat-Takip` olarak baÄŸÄ±msÄ±z repoya hazÄ±rlandÄ± (README Ä°ngilizce + MIT lisans + ekran gÃ¶rÃ¼ntÃ¼sÃ¼ + .gitignore; sÄ±r taramasÄ± temiz â€” yalnÄ±z yer tutucu Supabase alanlarÄ±). gh CLI kuruldu, cihaz akÄ±ÅŸÄ±yla teyebomer0-sys hesabÄ± baÄŸlandÄ± ve PUBLIC repo oluÅŸturulup push edildi: https://github.com/teyebomer0-sys/fiyat-takip (2 commit: ilk sÃ¼rÃ¼m + Ä°ngilizce README). TÃ¼m deneme aÄŸacÄ± YAYINLANMADI (yalnÄ±z fiyat-takip-core kopyasÄ±).
- [backend] TEK BOT ilk derin tur (23:57): envanter yeÅŸil (demo 200, CDP canlÄ±, collector checked=10/0 hata, katalog 63 tekil, durumlar taze); shell botlarÄ± koÅŸuldu (dashboard-bot 63 repo/0 hata, site-bot derin 5/6 ok + Trendyol 403 kaydÄ±). Backend tek dÃ¼zeltme: N11 varyant yinelenmesi â€” magaza/renk parametreleri STRIP_PARAMS'a eklendi, /urun/...-104205004 biÃ§imine kuyruk-id externalId yedeÄŸi geldi (Ã¶nceki turdaki Amazon dib dÃ¼zeltmesinin N11 karÅŸÄ±lÄ±ÄŸÄ±); canlÄ± ziyaret sonrasÄ± havuz 10â†’10 sabit. ARAYÃœZ: hero gÃ¶rseli 96px kÃ¶ÅŸeli, grafikte dokunmatik crosshair (pointermove + touch-action:none). Testler: mock 21/21, fixture 88/88 (pt-profile30), manifest 0; canlÄ± 4/4 (Trendyol â‚º899/67, HB â‚º7.999/72, Amazon â‚º1.425/57, N11 â‚º12.650/52). GeÃ§miÅŸ denetimi: 10 Ã¼rÃ¼n, ts bÃ¼tÃ¼nlÃ¼ÄŸÃ¼ tam, maks. boÅŸluk 1 gÃ¼n; dÃ¼zeltme Ã¶ncesi varyant kayÄ±tlarÄ± (3Ã— AirPods magaza, 2Ã— Amazon dib) kalÄ±ntÄ± olarak duruyor. Optimizasyon: bu turda aday yok (repos 92.4 MB, loglar kÃ¼Ã§Ã¼k, boÅŸ klon 0). AraÅŸtÄ±rma: OHLC kÃ¼tÃ¼phaneleri (TradeCanvas MIT vb.) karÅŸÄ±laÅŸtÄ±rmasÄ± â†’ arastirma/2026-12-13-derin-2357.md; kalite raporu â†’ kalite-raporlari/2026-12-13-2357.md.
- [backend] Full English release (user request): project renamed to PriceTrack everywhere â€” UI (dashboard/popup/manifest/notifications/trust signals/legend/collector chip), docs (LIVE_TEST.md, NOTES.md replace CANLI_TEST/NOTLAR), locale en-US dates/numbers. Source tree stays in deneme for bots; publish copy at Desktop\PriceTrack (ILETISIM renamed DEVELOPMENT_LOG.md there). GitHub: repo renamed to teyebomer0-sys/pricetrack (PUBLIC, topics added), README gained a "Why PriceTrack?" pitch. Verified: syntax OK, mock 21/21, fixture 88/88 after translation.
- [backend] ClipForge live (user request â€” new project, daily deep rhythm): clip-fabrikasi code core (src/bin/test/config, zero-dep) extracted to Desktop\ClipForge as PUBLIC repo teyebomer0-sys/clipforge; data/ (2.8 GB research incl. ui-katalog) stays local-only, .env excluded, secret scan clean. Selftest 30/30 green on the new copy. New daily automation aut_27204fa86001kIfTR5jKeY4NCn (24h) develops it deep with one improvement/day + push; otomasyonlar.json now lists both bots.

