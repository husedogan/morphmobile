# Morph

[![Morph Version](https://img.shields.io/badge/Morph-1.2.59--beta-42C9D9?style=flat-square)](https://github.com/husedogan/morphmobile/releases)
[![Kararlı Sürüm](https://img.shields.io/badge/Kararl%C4%B1-1.2.57-34D399?style=flat-square)](https://github.com/husedogan/morphmobile/releases/latest)
[![Web & PWA (Vercel)](https://img.shields.io/badge/Web_%26_PWA-morphmobile.vercel.app-FF3B6B?style=flat-square)](https://morphmobile.vercel.app)
[![Android APK](https://img.shields.io/github/v/release/husedogan/morphmobile?label=APK%20Release&color=42C9D9&style=flat-square)](https://github.com/husedogan/morphmobile/releases)
[![Build Status](https://img.shields.io/github/actions/workflow/status/husedogan/morphmobile/build-apk.yml?branch=main&label=APK%20Build&style=flat-square)](https://github.com/husedogan/morphmobile/actions)

**Morph**, görsel, PDF, arşiv, video, ses ve belge dosyalarını cihaz içinde hızlı ve güvenli biçimde dönüştüren, düzenleyen ve yöneten çok yönlü mobil & web stüdyo uygulamasıdır. Tüm yerel dosya işlemleri orijinallerine dokunmadan doğrudan cihazında çalışır.

## İndirme ve Kurulum (Android APK & Web PWA)

### 1. Android APK (Doğrudan Kurulum)
- **GitHub Releases:** [`husedogan/morphmobile/releases`](https://github.com/husedogan/morphmobile/releases) sayfasından güncel imzalı `Morph-v*.apk` paketini indirip kurabilirsin.
- **Uygulama İçi Güncelleme:** **Ayarlar → Hakkında** bölümünden yeni sürümleri tek dokunuşla denetleyip doğrudan güncel APK paketini indirebilirsin.

### 2. Web & PWA (Vercel — Kurulumsuz Tarayıcı & Çevrimdışı Ana Ekran Uygulaması)
- **Canlı Adres:** **[https://morphmobile.vercel.app](https://morphmobile.vercel.app)**
- Morph, **Progressive Web App (PWA)** mimarisine sahiptir; APK kurmadan doğrudan tarayıcıda çalışır veya ana ekrana tam ekran uygulama olarak kurulup **çevrimdışı (offline)** kullanılabilir:
  - **Android (Chrome / Edge / Brave):** Siteyi açtıktan sonra uygulama içindeki **"Telefona Kur"** butonuna veya tarayıcı menüsünden **"Uygulamayı Yükle / Ana ekrana ekle"** seçeneğine dokun.
  - **iPhone & iPad (iOS Safari):** `morphmobile.vercel.app` adresini Safari ile aç, alt bardaki **Paylaş** simgesine dokun ve **"Ana Ekrana Ekle"** seçeneğini seç.
  - **Bilgisayar (Windows / macOS / Linux):** Chrome veya Edge adres çubuğunun sağındaki **Uygulamayı Yükle** simgesine tıklayarak masaüstü uygulaması olarak çalıştır.

## Öne Çıkan Özellikler

### Basit Mod & Gelişmiş Arayüz
- **Basit Mod (Sade Arayüz):** Uygulama fazla dolu geliyorsa **Ayarlar → Görünüm → Basit Mod** anahtarıyla tek dokunuşta sade görünüme geçebilirsin. Çark menüsü tamamen kapanır; altta yalnızca **Stüdyo** ve **Kitaplık** sekmeleri, üstte **Ayarlar**, ekranda ise sadece **Dosya Seç** ve **Bağlantıdan İndir** kartları kalır. Basit Mod’u kapattığında tüm gelişmiş ayarların aynen geri gelir.
- **Gelişmiş Arayüz & Tam Kontrol:** Köşe değiştirebilen özelleştirilebilir radyal çark menüsü, **Ayarlar → Gelişmiş** üzerinden modül görünürlüğü ve sıralaması, ana ekrandaki stüdyo şeritlerini tek dokunuşla gizleme, çoklu renk temaları ve Türkçe/İngilizce dil desteği.

### Bağlantı İndirici & Paralel Hızlandırıcı
- **Paralel HTTP Range İndirici (2×–8×) & Devam Önbelleği:** Doğrudan indirilebilir büyük dosyaları paralel parçalara bölerek hızlandırır; bağlantı kopsa bile parçaları yerel IndexedDB önbelleğinde saklayarak kaldığı yerden devam eder.
- **Otomatik Kategorileme Kuralları:** İndirilen dosyaları uzantı/türe göre (Video, Müzik, Belgeler, Arşivler, Görseller vb.) otomatik olarak Kitaplık klasörlerine yerleştirir.
- **Akıllı Medya İndirme:** Canlı önizleme kartı, çoklu bağlantı kuyruğu, **Akış Avcısı (Stream Sniffer)**, indirmeden önce kesit seçimi, SponsorBlock, altyazı/bölüm/ID3 gömme, çerez profili ve indirdikten sonra tek tıkla **Video Editör** veya **Ses Stüdyosu**’na aktarım.
- **Çoklu Motor Desteği:** Dahili Morph motoru, NewPipe Extractor, yt-dlp Yerel Motor ve Cobalt API desteği; Wi-Fi koruma ve mobil veri sınırı kontrolleri.

### Ses Stüdyosu (Cihaz İçi)
- Gerçek ses dalga formu üzerinde kırpma, **10-Bant Ekolayzır (EQ)** ve hazır ses profilleri, normalleştirme, dinamik kompresör, otomatik sessizlik kırpma ve **Ses Kaydedici**.

### Görsel Stüdyosu
- **Öncesi / Sonrası Kıyaslama**, **Hedef KB Boyutuna Akıllı Sıkıştırma**, **Arka Plan Temizleme**, EXIF/meta veri temizleme.
- JPG, PNG, WEBP, AVIF, GIF, ICO ve SVG dönüştürme; dokunmatik kırpma, renk/filtre ön ayarları, metin filigranı, belge tarama, sansürleme, kolaj, sosyal medya kadrajı, vesikalık baskı dizilimi ve hareketli GIF oluşturma.

### PDF, Arşiv Gezgini & Otomasyon Tarifleri
- **Görsel PDF Sayfa Düzenleyici:** Sayfaları küçük resimle önizle, sırayı değiştir, 90° döndür, sil ve sayfa numarası ekle.
- **PDF İmza & Sansürleme:** Parmakla/fareyle dijital imza çizip yerleştir, hassas alanlara kalıcı siyah sansür şeridi çek ve koruma üstverisi ekle.
- **Akıllı ZIP Arşiv Gezgini:** Arşivleri çıkarmadan içeriğini görsel/metin olarak önizle, yalnızca seçili dosyaları çıkar veya mevcut ZIP’e yeni dosya ekle.
- **Otomasyon Tarif Zincirleri (Pipelines):** Birden fazla görsel/dönüşüm adımını tek tıkla arka arkaya çalıştır; sonuç ekranından çıktıları doğrudan başka bir araca zincirle.
- PDF birleştirme, bölme, optimize etme, 2’li/4’lü baskı düzeni ve DOCX/XLSX/PPTX/HTML/CSV/JSON/TXT belge dönüştürme.

### Video Editörü (Cihaz İçi)
- Çok katmanlı (`V1` film şeridi + `A1` ses dalga formu + `T1` metin) canlı **Video Editörü**: kırpma, bölme, kadraj/bulanık dolgu, yakınlaştırma, renk derecelendirme, metin katmanı, 0.5×–2× hız, bumerang, ters çevirme, döngü, görüntü/ses fade, ses mikseri, MP3 ayıklama ve kare yakalama; entegre FFmpeg motoruyla MP4/MOV/WEBM/MKV/GIF dışa aktarımı.

### Kitaplık & Depolama Yönetimi
- Görsel depolama dağılım özeti, 7+ günden eski dosyaları tek tıkla temizleme, renkli proje klasörleri, çoklu seçimle tek tıkta ZIP dışa aktarımı ve uygulama içi görsel/video/ses/PDF önizleme.

## Son Değişiklikler (v1.2.59 Beta)

> **Kararlı sürüm: v1.2.57** — Bu Beta bir önizlemedir (`prerelease`), uygulama içi güncelleme yalnızca kararlı sürümlere geçer. Beğenmezsen v1.2.57 APK'sını yeniden kurmak yeterlidir; veritabanı şeması geriye dönük uyumludur.

- **Sürüm Politikası:** Tek yama (`.57`, `.59`) = **Beta** GitHub önizlemesi; çift yama = **Kararlı**. Beta sürümler `prerelease` olarak yayınlanır ve `latest` etiketini almaz, böylece uygulama içi güncelleme yalnızca kararlı sürüme geçer. Beğenilmeyen bir Beta'ya geçildiyse kararlı APK'yı yeniden kurmak yeterlidir; SQLite tablosu şeması geriye dönük uyumlu tutulur.
- **CI — Yayın Koruması:** `build-apk.yml` artık daha önce yayınlanmış bir sürüm numarasını (`git tag` / uzak etiket) yeniden yayınlamayı reddeder; aynı Beta'yı tekrar üretmek için numara bump'lanır.
- **Java Derleme Denetimi:** `MorphEnginesPlugin.java` artık gerçek `javac` ile sıfır hatayla derleniyor; derleme sırasında üç gerçek hata bulunup düzeltildi (HLS alternatif ses grubu değişken kapsamı, çok bağlantılı indirmede lambda'nın `final` olmayan değişkenleri yakalaması, akış avcısı yaşam döngüsü temizliğinin yanlış sırada çalışması).
- **CI — Java Kontrolü:** Yeni `Morph Android Java Check` iş akışı her push'ta `cap add android` + `prepare-android.mjs` + `:app:assembleDebug` çalıştırır, debug APK'yı artefakt olarak yükler ve **hiçbir release yayınlamaz**. Release iş akışı da R8 öncesi hızlı bir `compileDebugJavaWithJavac` adımıyla başlar.
- **Android İndirici — IDM Tarzı Çok Bağlantılı Disk Motoru (`MorphEnginesPlugin.java`, `linkDownloader.ts`, `morphEnginesBridge.ts`):** APK'da doğrudan dosyalar artık JS belleğine alınmadan `Documents/Morph` klasörüne **N paralel HTTP Range** isteğiyle yazılır; `.part.json` yan dosyası sayesinde kopan indirme **kaldığı bayttan** devam eder, 80 MB Blob sınırı kalkar.
- **HLS Motoru Yenilendi (`MorphEnginesPlugin.java`):** `#EXT-X-BYTERANGE`, `#EXT-X-MAP` (fMP4 başlangıç segmenti), `#EXT-X-DISCONTINUITY`, ayrı `#EXT-X-MEDIA` ses kanalı ve fMP4 (`m4s`) birleştirme desteklendi; segmentler Range ile sürdürülebilir indirilir.
- **Arka Plan İndirme & Ekran Kapanması:** NewPipe, HLS ve Range işlemleri boyunca CPU WakeLock tutulur; indirme uygulama arka plandayken de sürer.
- **Oynatıcı & Önizleme:** Uygulama içi akış önizlemesi **Media3 ExoPlayer**'a taşındı (Referer/Origin/UA başlıklarıyla HLS oynatma).
- **Akış Avcısı Dayanıklılığı:** WebView her kapanışta düzgün yok edilir, JS köprüsü yalnızca güvenli http(s) sayfalarda açılır, iframe oynatıcısının adresi Referer olarak kullanılır; yakalanan akışlar kuyruğa taşınırken Referer/User-Agent korunur.
- **Release Derlemesi:** R8 (`minifyEnabled` + `shrinkResources`) ve Capacitor/NewPipe/Media3 keep kuralları eklendi; `npm run check:android` Android projesi yoksa hata verir.
- **Erişilebilirlik:** Hız ve FX düğmeleri/slider'ları gerçek `aria-label` ve `aria-pressed` durumlarıyla etiketlendi.

## Önceki Sürüm (v1.1.49 Beta) — Özet

- **Armadillo Sinema Çarkı & Tam Ekran İyileştirmeleri:** Alt araç çubuğu zaman çizelgesine yaklaşınca kaymadan dönerek köşe Sinema Çarkı’na katlanır; yuvarlanırken arkası tamamen şeffaftır. Tam ekran önizlemede alttaki düz çubuk gizlenir, oynatma kontrollerinin üstünde Sinema Çarkı açılır. Deneysel ayarlara **Tam Önizlemede Çarkı Gizle** ve **Oynatırken Çarkı Gizle** seçenekleri ayrı ayrı eklendi.
- **Akıllı Alt Sınır Kilidi (0,5 sn Basılı Tut):** Önizlemeyi aşağı çekerken mevcut satırların (V/T/W/A) yarım kesilmesini önleyen dinamik alt sınır ve **0,5 saniye (50 salise) basılı tutarak** açılan kilit simgesi eklendi.
- **Çok Satırlı Normal Video & PiP Ayrımı (V1–V5):** Bölünmüş veya çoğaltılmış videolar artık doğrudan `V1` altındaki `V2–V5` satırlarına sürüklenebilir, otomatik PiP’e dönüşmeden **normal tam ekran video** olarak oynatılır ve varsayılan olarak üstteki videolarla çakışmaz. Klip paneli ve `...` menüsüne **Normal Video / PiP** geçişi ile **Alt Satır Video Çakışma Engeli** ayarı eklendi.
- **Zaman Çizelgesi Netliği:** `+` hızlı ekleme butonu üst araç çubuğuna taşındı, dar kliplerde süre/`...`/sessiz simgesi çakışmaları giderildi, beyaz imleç çizgisi son satırın hemen altında bitecek şekilde hizalandı.

## Geliştirme Komutları

```bash
npm install
npm run dev            # Yerel geliştirme (http://localhost:3000, PORT ile değiştirilebilir)
npm run lint           # TypeScript kontrolü (tsc --noEmit)
npm run build          # Üretim derlemesi (dist/)
npm run check:android  # Android ön kontrol: android/ yoksa hata verir (CI/preflight)
npm run android:sync   # Web derleme + Capacitor sync + R8/Media3 ve sürüm eşitleme
```

> **Gereksinim:** Node.js **≥ 22** (`package.json → engines`).
