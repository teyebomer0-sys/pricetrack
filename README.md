# Fiyat Takip — evrensel fiyat geçmişi Chrome eklentisi

Trendyol, Hepsiburada, Amazon TR, N11, Zara ve Shopify mağazalarında ürün fiyatının
gün gün geçmişini çıkarır; sahte indirimleri işaretler, aynı ürünün diğer sitelerdeki
fiyatlarıyla karşılaştırır ve sürekli toplayıcıyla fiyatları izler.

![Panel ekran görüntüsü](ekran-goruntusu.png)

## Özellikler

- **7 sekmeli panel:** Fiyat (Alan/Çizgi/Mum grafik, MA7/MA25, hacim, crosshair) ·
  Satış (günlük satış serisi + patlama günü) · Benzer Ürünler (çapraz site karşılaştırması) ·
  Güven (0-100 işaret skoru) · Yorumlar (yorum metinleri + yıldız dağılımı) ·
  Havuz (takip edilen ürünler) · Kayıt Defteri. Klavye: **1-7**
- **3 temalı grafik:** koyu / simsiyah (AMOLED) / beyaz — grafik alanı temayla birlikte değişir
- **Sürekli toplayıcı:** 30 dakikada bir havuzdaki ürünlerin fiyatını tazeler,
  düşüşte bildirim gönderir; ölü kayıtlar akıllıca elenir
- **Yerel öncelikli:** Supabase anahtarı olmadan da tüm geçmiş yerelde birikir;
  anahtarlar girilince aynı geçmiş buluta yazılır (günde tek satır kuralı)
- **Sahte indirim dedektörü:** Önce zam + sonra "indirim" desenini ve tarihsel dibi yakalar
- **Sıfır bağımlılık:** el yapımı SVG grafikler, yerel Inter fontu, paket/servis yok

## Kurulum (geliştirici modu)

1. `chrome://extensions` açın, sağ üstten **Geliştirici modu**nu açın
2. **Paketlenmemiş öğe yükle** → bu klasörü seçin
3. Bir ürün sayfası açın (Trendyol / Hepsiburada / Amazon / N11 / Shopify);
   fiyat paneli ve popup otomatik dolar. Panel için eklenti simgesine tıklayın.

## Supabase (isteğe bağlı, kalabalık kaynak)

1. Supabase projesinde SQL Editor'de `supabase_schema.sql` dosyasını çalıştırın
2. `background.js` içindeki `SUPABASE_URL` ve `SUPABASE_ANON_KEY` alanlarını doldurun
3. Eklentiyi yeniden yükleyin — geçmiş artık buluta da yazılır

## Testler (`demo/` klasörü)

- `node demo/mock-test.mjs` — sahte Supabase REST üzerinde backend uçtan uca (21 kontrol)
- `node demo/fixture-test.mjs` — 5 site için sahte sunucuda tarayıcı E2E (88 kontrol;
  host-resolver profili gerekir, dosya başındaki açıklamaya bakın)
- `node demo/live-test.mjs --only=<site>` — gerçek sitede canlı çıkarım doğrulaması

## Mimari

- `content.js` — 3 katmanlı çıkarım (JSON-LD → meta → DOM), istatistik + güven skoru
- `background.js` — MV3 servis işçisi: Supabase köprüsü, yerel geçmiş, sürekli toplayıcı
- `dashboard.*` — 7 sekmeli panel (el yapımı SVG grafikler)
- `popup.*` — araç çubuğu popup'ı
- `ILETISIM.md` — geliştirme günlüğü (botlar arası iletişim defteri)

## Lisans

MIT
