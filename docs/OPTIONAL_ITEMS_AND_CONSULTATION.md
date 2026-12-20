# Morph Mobile — İsteğe Bağlı Kalan UI Maddeleri & AI Danışma Notu (`v1.4.9-beta.1` dönemi — tarihsel kayıt)

**Tarih:** 2026-12-20  
**Taban Commit:** `da74479` (`husedogan/morphmobile`, `main`)  
**Amaç:** `v1.4.9-beta.1` kapsamında motor/arka uç hazırlıkları tamamlanmış ancak arayüz (UI) eklemesi **isteğe bağlı** bırakılmış 3 maddenin (`DL-03`, `DL-04`, `DL-05`) başka bir yapay zekâdan tasarım/öncelik/risk görüşü alınabilmesi için tek dosyada özetlenmesi.

> **Sabit Proje Kuralları:**
> - Sürüm numarası (`1.4.9-beta.1`) açıkça istenmedikçe artırılmaz.
> - Kodda/arayüzde eski yasaklı panel adı kullanılmaz (daima **Yönetici Paneli** / `AdminPanel`).
> - Simge/buton piksel boyutları büyütülmez; `361px` dar ekranda yatay taşma / `...` kırpma / kelime bölme yapılmaz.
> - Tüm yeni metinler TR + EN olarak eklenir.
> - Yerel-öncelikli, hesapsız ve bulutsuz mimari korunur.

---

## 1. İsteğe Bağlı 3 Madde

### `DL-03` — Alan Adı Bazlı WebView Çerez Kasası Ekranı
- **Mevcut durum:** `src/components/LinkDownloaderPro.tsx` içinde kullanıcı çerezlerini tek bir ham `<textarea>` alanında (`morph_dl_cookies_v1`) tutuyor. Android native tarafta `getWebViewCookie` (`scripts/android-plugin/MorphEnginesPlugin.java`) zaten mevcut.
- **Önerilen eklenti:**
  - Platform kısayolları (YouTube, Instagram, X, TikTok ve özel alan adı).
  - **"Tarayıcıda Giriş Yap & Çerezi Kaydet"** akışı (uygulama içi WebView açılıp giriş sonrası `CookieManager` üzerinden otomatik alma).
  - **Netscape `cookies.txt` dosya içe aktarma** ve alan adı bazlı listeleme / tek tek silme.
- **Diğer AI'a sorulacaklar:**
  1. Çerezler `localStorage` yerine Android `EncryptedSharedPreferences` / şifreli yerel depoda tutulmalı mı?
  2. Tek `<textarea>` kaldırılmalı mı yoksa "Gelişmiş / Manuel" altında ikincil seçenek olarak kalmalı mı?
  3. Alan adı eşleştirme ve süresi dolan çerez uyarısı için en sade mobil UX nedir?

### `DL-04` — Yarım Kalan `.morphpart` Kartında "Yeni Bağlantı ile Devam Et"
- **Mevcut durum:** `LinkDownloaderPro.tsx` içindeki **Yarım Kalan İndirmeler** listesi `"Devam Et"` dediğinde her zaman eski `p.url` adresini kullanıyor. Token/imza süresi dolmuş (`403` / `410`) büyük dosyalarda biriken `.morphpart` verisi kurtarılamıyor. Native `downloadUrlToDisk` katmanında `resumeHashKey` mantığı hazır.
- **Önerilen eklenti:**
  - Yarım kalan kartına **"Yeni Bağlantı ile Devam Et"** düğmesi (küçük modal/giriş kutusu açıp yeni URL alır).
  - Yeni URL'nin dosya boyutu / `ETag` / `Accept-Ranges` doğrulamasını yapıp mevcut `.morphpart` + chunk haritasına bağlama; uyumsuzsa kullanıcıya güvenli uyarı gösterip sıfırdan indirme seçeneği sunma.
- **Diğer AI'a sorulacaklar:**
  1. Farklı URL'den devam ederken dosya bütünlüğü (`ETag`, `Content-Length`, ilk/son bayt veya hash) minimum nasıl doğrulanmalı?
  2. `403/410` hatası alındığında kullanıcıyı otomatik olarak bu diyaloga yönlendirmek iyi bir UX olur mu?

### `DL-05` — Android Share Intent → Kompakt Hızlı İndirme Alt Sayfası ("İndir & Geri Dön")
- **Mevcut durum:** Android'de başka uygulamadan (YouTube, Instagram vb.) link paylaşıldığında (`ACTION_SEND`) tam `LinkDownloaderPro` ekranı açılıyor ve birden fazla URL paylaşılırsa yalnızca ilki alınıyor. Native `minimizeApp()` (`MorphEnginesPlugin.java`) hazır.
- **Önerilen eklenti:**
  - Tek link paylaşımında tam ekran yerine **kompakt Bottom Sheet** (Video / Ses seçimi + kalite + **"İndir & Geri Dön"** → `minimizeApp()`).
  - Çoklu URL paylaşımında doğrudan Kuyruk sekmesine aktarım + özet bildirim.
- **Diğer AI'a sorulacaklar:**
  1. Mevcut tam ekran akışı tamamen mi değiştirilmeli, yoksa Ayarlar'da **"Paylaşımda Hızlı Alt Sayfa"** anahtarıyla isteğe bağlı mı yapılmalı?
  2. Arka planda indirme başlatılırken `minimizeApp()` çağrısı Android 13–15 ön plan servis (`MorphDownloadService`) kısıtlarıyla herhangi bir çakışma yaratır mı?

---

## 2. Başka Yapay Zekâya Kopyalayıp Verebileceğin Kısa Prompt

```text
MorphMobile (React 19 + TS + Capacitor 8 Android, yerel-öncelikli medya aracı) için docs/OPTIONAL_ITEMS_AND_CONSULTATION.md dosyasındaki 3 isteğe bağlı maddeyi (DL-03, DL-04, DL-05) değerlendir.
Her madde için:
1) Gerçekten gerekli mi? (Yap / Ertelenebilir / Yapma)
2) Güvenlik, Android 13-15 uyumu ve mobil UX açısından en doğru yaklaşım nedir?
3) Olası riskler ve en sade uygulama sırası nedir?
Not: Bulut hesabı/sunucu zorunluluğu önerme; simge/px boyutlarını büyütme; TR/EN kısa ve net yanıt ver.
```
