# Canlı Test — Gerçek Sitelerde Deneme Rehberi

Amaç: eklentinin gerçek ürün sayfalarında (Trendyol, Hepsiburada, Amazon, N11,
Zara/Shopify) doğru çalışıp çalışmadığını senin tarayıcında kanıtlamak.
Otomatik botlar bu sitelere fetch ile gidemiyor (403 duvarı); eklenti ise
**senin oturumunda, sayfa önünde** çalışıyor — canlı test budur.

## Kurulum (kendi Chrome'una)
1. `chrome://extensions` aç → sağ üstten **Developer mode** aç.
2. **Load unpacked** → bu klasörü seç (`fiyat-takip-core`).
3. (Chrome 158'de `--load-extension` komutu çalışmaz; yukarıdaki UI yolu doğrudur.)

## Test adımları (site başına 1 ürün yeter)
1. Gerçek bir ürün sayfası aç, 3 saniye bekle.
2. Eklenti simgesine tıkla: fiyat doğru mu? Başlık doğru mu?
3. **Paneli aç** (popup → "paneli aç") ve şunları kontrol et:
   - [ ] Fiyat ve başlık doğru
   - [ ] `site` + `layer` chipleri dolu (json-ld / open-graph / dom-heuristic)
   - [ ] "Güven & memnuniyet" bölümünde puan/yorum/satıcı görünüyor (varsa)
   - [ ] Kanonik URL'de utm/gclid/ref gibi parametreler yok
4. Yanlış bir şey varsa `ILETISIM.md` bölüm 8'e şu formatta yaz:
   `CANLI TEST [backend] site=<site> url=<url> katman=<layer> sorun=<ne beklendi/ne çıktı>`

## Bilinmesi gerekenler
- Skor bir kanıt değildir; sadece sayfada görünen işaretlerin özetidir.
- Bazı sayfalarda puan/satıcı hiç görünmez (site gizler) — panel bunu "bilgi yok" diye söyler, uydurmaz.
- Collector, bot duvarına takılan sayfayı senin tarayıcında arka sekme açarak okur (sekme-fallback); normal kullanımda fark etmezsin.
