# Morph

[![Morph Version](https://img.shields.io/badge/Morph-1.2.75--beta-42C9D9?style=flat-square)](https://github.com/husedogan/morphmobile/releases)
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

### Bağlantı İndirici, Akış Avcısı & Paralel Hızlandırıcı
- **Sade Varsayılan & Akıllı Algılama:** Yapıştırılan bağlantıdan platformu ve içerik türünü simgelerle otomatik tanır (`expDlSmartDetect`), çözünürlük/kalite seçimini temiz bir alt kutucukta (`expDlQualitySheet`) sunar ve hata durumunda alternatif motorlara otomatik geçiş/öneri verir (`expDlErrorAdvisor`). İsteğe bağlı Gelişmiş Mod (`expProDownloader`) kuyruk, kesit seçimi, SponsorBlock, altyazı/çerez ve manuel motor çubuğunu açar.
- **Akış Avcısı (Stream Sniffer — Web & Android APK):**
  - **Sayfa & 2 Katmanlı `<iframe>` Tarama:** Sayfa HTML kaynağını ve gömülü oynatıcı katmanlarını otomatik takip eder; Android içinde `CapacitorHttp` ile CORS engeli olmadan tarar.
  - **Uygulama İçi Canlı Tarayıcı & JS Casusu (`WebView + JS-Spy`):** Android APK içinde güvenli, reklam/pop-up korumalı tarayıcıyla oynatıcı açılır; `window.fetch` / `XMLHttpRequest` / `<video>` üzerinden uzantısız `#EXTM3U` ve medya akışlarını canlı yakalar.
  - **HLS (`.m3u8`) → Tek MP4 / MP3 Birleştirici:** Şifresiz `.m3u8` segmentlerini uygun `Referer` ve `User-Agent` başlıklarıyla indirip dahili FFmpeg üzerinden tek dosyaya birleştirir.
  - **Boyut Yoklama, Tüm Dosyalar & Tam Link:** Tespit edilen akış ve belgelerin boyut (`KB/MB/GB`), süre ve çözünürlüğünü yoklar; video/ses yanında PDF/ZIP/APK/belge bağlantıları için çoklu seçimle **Seçilenleri Kuyruğa Ekle**, önizleme ve tam URL modalı sunar.
- **Paralel HTTP Range İndirici (2×–8×), `.morphpart` Devam Yöneticisi & Eşzamanlı Kuyruk (`1×/2×/3×`):** Doğrudan indirilebilir dosya ve bulut paylaşımlarını (**Pixeldrain, Gofile, MediaFire, Yandex Disk, Buzzheavier**) paralel parçalara bölerek hızlandırır; Android üzerinde kesilen indirmeleri **Yarım Kalan İndirmeler** kartından kaldığı bayttan sürdürür, toplu yapıştırılan bağlantıları eşzamanlı (`1×/2×/3×`) kuyrukla indirir ve hatalıları tek dokunuşla yeniden dener.
- **Otomatik Kategorileme & Çoklu Motor:** İndirilen dosyaları türüne göre Kitaplık klasörlerine ayırır; Dahili Morph motoru, NewPipe Extractor, yt-dlp Yerel Motor ve Cobalt API ile çalışır.

### Ses Stüdyosu (Cihaz İçi)
- Gerçek ses dalga formu üzerinde kırpma, **10-Bant Ekolayzır (EQ)**, hazır ses profilleri, normalleştirme, dinamik kompresör, otomatik sessizlik kırpma, ID3v2.3 etiketleme ve **Ses Kaydedici**.
- **"Sana Özel" Efekt İşleme Kuyruğu:** Sıralanabilir ve yoğunluğu ayarlanabilir 5 Web Audio DSP modeli (**Warm Tape Saturation**, **Lo-Fi Chill**, **Subtle Echo**, **Noise Reduction Lite**, **Vocal Enhancer**) ile WAV/MP3/M4A/OGG dışa aktarımı.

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

### Kitaplık, Sonuç Ekranı & Depolama Yönetimi
- Görsel depolama dağılım özeti, 7+ günden eski dosyaları tek tıkla temizleme, renkli proje klasörleri ve çoklu seçimle tek tıkta ZIP dışa aktarımı.
- **Uygulama İçi Önizleme & Yerel Dosya/Klasör Açma:** Bellekteki çıktılarla birlikte yalnızca diskte (`nativeUri`) bulunan dosyalar da `Capacitor.convertFileSrc` ile önizlenebilir; Android'de **Dosyayı Aç** (`FileProvider`) ve **Klasörü Aç** (`Download/Morph`) düğmeleri doğrudan sistem uygulamalarına bağlanır.
- Tek satırlı sade sonuç özeti (`Kaynak · Çıktı · Tasarruf`), çerçeveli eylem düğmeleri ve kademeli araç başlatıcıları.

## Son Değişiklikler (v1.2.67 Beta)

- **Bağlantı İndirici & Canlı Akış Yakalayıcı Tarayıcı Yenilemesi (`LinkDownloaderPro.tsx`, `WebIdmBrowserModal.tsx`, `SettingsScreen.tsx`, `server.ts`, `linkMetadata.ts`):** Bağlantı İndirici baştan sona yeniden tasarlandı; birleşik link + yapıştır çubuğu, genişleyen/daralan ikon-öncelikli mod/format/araç şeritleri, ilk ekranda ana **İndir** düğmesi ve tek satır 4 sütunlu motor seçici eklendi. Canlı Yakalama Tarayıcısında arama/form yönlendirme, insan doğrulaması uyarı ekranı, adres çubuğu içi yenileme/git, tek satırlı simgeli **Yakalanan Medya** başlığı, temiz medya türü kartları ve Deneysel tarayıcı araç çubuğu özelleştirme seçenekleri sunuldu.
- **Kitaplık Klasör Simgesi Boyut Çubuğu & 3 Saniye Basılı Tutarak Düzenleme (`LibraryScreen.tsx`):** Kitaplık klasör şeridindeki mevcut klasör ve `Tümü` simgelerinin üzerine **3 saniye** basılı tutulduğunda açılan düzenleyici kartı içinde aktif temaya uyumlu **Simge Boyutu (`28px`–`52px`)** kaydırma barı, `-`/`+` ince ayar düğmeleri ve `36px` sıfırlama seçeneği eklendi; boyut ve simge seçimleri `localStorage` üzerinden kalıcı saklanır.
- **Native Disk İndirici (Sınırsız Boyut, RAM Limiti Yok — `v1.2.59`):** Android APK içindeki doğrudan akış indirmelerinde `80 MB` RAM tamponu ve `Base64` bellek sınırı kaldırılarak `MorphEnginesPlugin.downloadUrlToDisk` + `RandomAccessFile` tabanlı çok bağlantılı HTTP `Range` disk yazıcıya geçildi. Canlı hız/ETA olayları (`diskProgress`), iptal/devam (`.morphpart`) desteği, sıkı HTML/Cloudflare challenge engeli ve `MediaScanner` kaydı eklendi.
- **Sniffer Cookie, Frame Referer & Uzantısız Akış Yakalama (`v1.2.59`):** Uygulama içi `openMediaSnifferBrowser` tarayıcısında `CookieManager` ve alt-çerçeve (`frameUrl`) `Referer` takibi eklendi; uzantısız `/hls`, `playlist`, `manifest`, `master.txt`, `chunklist` ve `videoplayback` akışları ile `#EXT-X-BYTERANGE` / ayrı `#EXT-X-MEDIA:TYPE=AUDIO` HLS akışları desteklendi. `MediaMuxer` TS birleştirici dinamik örnek tamponuna geçirildi ve sessiz `.ts` geri dönüşü kaldırılarak açık tanı hatası üretildi.
- **Hata Kurtarma, Sunucu HLS Proxy & Release Sürüm Etiketi (`v1.2.59`):** Basit ve Gelişmiş indirme hata kartlarına tek dokunuşla **Akış Avcısı (Tarayıcıda Aç & Yakala)** ve **yt-dlp Yerel Motor** düğmeleri eklendi. `server.ts` `/api/download-link` yoluna sistem `ffmpeg` üzerinden `.m3u8` → MP4 akışı eklendi. `.github/workflows/build-apk.yml` sürüm adı ve `prerelease`/`make_latest` bayrakları tek/çift yama kuralıyla senkronlandı.
- **Akış Avcısı & Sonuç/Ayar İyileştirmeleri (`v1.2.29` → `v1.2.57`):** WebView + `JS-Spy`, `ResultView`/`LibraryScreen` `nativeUri` önizleme + sistem dosya/klasör açma, `localStorage` kalıcı deneysel kilit ve Yönetici Paneli ayar sıfırlama eklendi.

## Geliştirme Komutları

> **Not (Node.js & Windows):** Vite 8 + Rolldown için **Node.js ≥ 22** önerilir. Windows üzerinde `npm run build` sırasında eksik yerel ikili hatası alınırsa `npm install --no-save @rolldown/binding-win32-x64-msvc` komutunu çalıştırıp `npm install` işlemini yenileyin.

```bash
npm install
npm run dev                   # Yerel geliştirme (http://localhost:3000)
npm run lint                  # TypeScript kontrolü (tsc --noEmit)
npm run build                 # Üretim derlemesi (dist/)
npm run check:version         # Sürüm senkronizasyon doğrulaması
node scripts/prepare-android.mjs --check # Android eklenti/manifest doğrulaması
npm run android:sync          # Web derleme + Android Capacitor ikon/sürüm eşitleme
```
