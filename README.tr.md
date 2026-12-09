# Morph

[English](README.md) · **Türkçe**

[![Morph Sürüm](https://img.shields.io/badge/Morph-1.3.55--beta-42C9D9?style=flat-square)](https://github.com/husedogan/morphmobile/releases)
[![Web & PWA (Vercel)](https://img.shields.io/badge/Web_%26_PWA-morphmobile.vercel.app-FF3B6B?style=flat-square)](https://morphmobile.vercel.app)
[![Android APK](https://img.shields.io/github/v/release/husedogan/morphmobile?label=APK%20Release&color=42C9D9&style=flat-square)](https://github.com/husedogan/morphmobile/releases)
[![Derleme Durumu](https://img.shields.io/github/actions/workflow/status/husedogan/morphmobile/build-apk.yml?branch=main&label=APK%20Build&style=flat-square)](https://github.com/husedogan/morphmobile/actions)

**Morph**, video, ses, görsel, PDF, arşiv ve belge dosyalarını cihaz içinde hızlı ve güvenli biçimde dönüştüren, düzenleyen ve yöneten çok yönlü mobil & web stüdyo uygulamasıdır. Tüm yerel dosya işlemleri orijinal dosyalara dokunmadan doğrudan cihazında çalışır.

## İndirme ve Kurulum (Android APK & Web PWA)

### 1. Android APK (Doğrudan Kurulum)
- **GitHub Releases:** [`husedogan/morphmobile/releases`](https://github.com/husedogan/morphmobile/releases) sayfasından güncel imzalı `Morph-v*.apk` paketini indirip kurabilirsin.
- **Uygulama İçi Güncelleme:** **Ayarlar → Sistem** bölümünden yeni sürümleri tek dokunuşla denetleyip güncel APK paketini doğrudan indirebilirsin.

### 2. Web & PWA (Vercel — Kurulumsuz Tarayıcı & Çevrimdışı Uygulama)
- **Canlı Adres:** **[https://morphmobile.vercel.app](https://morphmobile.vercel.app)**
- Morph, **Progressive Web App (PWA)** mimarisine sahiptir; APK kurmadan doğrudan tarayıcıda çalışır veya ana ekrana kurulup **çevrimdışı (offline)** kullanılabilir:
  - **Android (Chrome / Edge / Brave):** Uygulama içindeki **"Telefona Kur"** butonuna veya tarayıcı menüsünden **"Uygulamayı Yükle / Ana ekrana ekle"** seçeneğine dokun.
  - **iPhone & iPad (iOS Safari):** `morphmobile.vercel.app` adresini Safari ile aç, **Paylaş** simgesine dokun ve **"Ana Ekrana Ekle"** seçeneğini seç.
  - **Bilgisayar (Windows / macOS / Linux):** Chrome veya Edge adres çubuğunun sağındaki **Uygulamayı Yükle** simgesine tıkla.

## Öne Çıkan Özellikler

### Çok Katmanlı Video Editörü (Cihaz İçi)
- **Gerçek Kırpma & Bağlı Ses Senkronu:** Çok katmanlı (`V1`–`V5` film şeridi + `A1` ses dalga formu + `T1` yazı/altyazı) editörde kare hassasiyetinde **Böl / Sol Kes / Sağ Kes**, sesin videoyla birlikte kırpılması ve kesilen sahnelerin geri gelmesini önleyen kalıcı sınır kilidi.
- **Akıcı Zaman Çizelgesi Yakınlaştırma (%25–%800) & Sabit Süre Cetveli:** Video klibin yan tutamaçlarını çekerek, iki parmakla veya `[-]` / `[+]` düğmeleriyle videonun süresini değiştirmeden zaman çizelgesini `0.25×`–`8×` aralığında yakınlaştırıp uzaklaştırabilirsin. Üst süre cetveli uzaklaştırmada bile tam genişlikte ve sabit kalır; mevcut zoom düzeyine göre `HH:MM:SS`, `MM:SS`, salise ve milisaniye (`MM:SS.mmm`) hassasiyetinde güncellenir.
- **Çevrimdışı Yazı Tipleri, Canlı Altyazı & Dışa Aktarım:** 16 gömülü çevrimdışı `.woff2` yazı tipi, kırpma karartma katmanı, `0.5×–2×` hız, ters çevirme, bumerang, döngü, renk derecelendirme, ses mikseri, MP3 ayıklama, 1080×1920 hafif Kare Yakala (`canvas` yedekli) ve dahili FFmpeg ile `MP4 / MOV / WEBM / MKV / GIF` dışa aktarımı.

### Bağlantı İndirici, Akış Avcısı & Paralel Hızlandırıcı
- **Akıllı Platform Tanıma & Hata Danışmanı:** Yapıştırılan bağlantının platformunu ve türünü otomatik tanır, temiz alt kalite seçici sunar ve hata durumunda Dahili Morph, NewPipe Extractor, yerel `yt-dlp` ve Cobalt motorları arasında yedek önerir.
- **Akış Avcısı (Web & Android APK):** İki katmanlı `<iframe>` tarama, Android'de CORS engeli olmadan yerel tarama (`CapacitorHttp`), reklam/pop-up korumalı canlı yakalama tarayıcısı (`WebView + JS-Spy`), HLS (`.m3u8`) → tek MP4/MP3 birleştirici ve boyut/çözünürlük yoklama.
- **Paralel HTTP Range İndirici (`2×–8×`) & Devam Yöneticisi:** Doğrudan ve bulut bağlantılarını (**Pixeldrain, Gofile, MediaFire, Yandex Disk, Buzzheavier**) `.morphpart` devam desteği ve eşzamanlı kuyrukla (`1×/2×/3×`) hızlandırır.

### Ses Stüdyosu, Görsel Stüdyosu, PDF & Arşivler
- **Ses Stüdyosu:** Dalga formu üzerinde kırpma, **10-Bant EQ**, profiller, normalleştirme, kompresör, sessizlik kırpma, ID3v2.3 etiketi, ses kaydedici ve 5 Web Audio DSP efekti (**Warm Tape**, **Lo-Fi**, **Subtle Echo**, **Noise Reduction Lite**, **Vocal Enhancer**) ile WAV/MP3/M4A/OGG dışa aktarımı.
- **Görsel Stüdyosu:** Öncesi/sonrası kıyaslama, hedef KB sıkıştırma, arka plan temizleme, EXIF silme, dokunmatik kırpma, filtreler, filigran, belge tarama, sansürleme, kolaj, sosyal medya kadrajı, vesikalık dizilimi ve hareketli GIF (`JPG / PNG / WEBP / AVIF / GIF / ICO / SVG`).
- **PDF, Arşiv Gezgini & Tarifler:** Görsel PDF sayfa düzenleyici, dijital imza & sansürleme, akıllı ZIP önizleme/çıkarma/ekleme, belge dönüştürme (`DOCX / XLSX / PPTX / HTML / CSV / JSON / TXT`) ve tek tıkla zincirlenen otomasyon tarifleri.

### Özelleştirilebilir Arayüz, Basit Mod & Sade Telemetri
- **Basit Mod & Hızlı Çark:** Sade 2 sekmeli görünüm için **Ayarlar → Görünüm → Basit Mod**; gelişmiş kullanımda 12 dış şekil, 12 iç tasarım, 6 açılır çark stili ve 2. sayfaya atmayan Çift Katmanlı Yelpaze başlatıcı.
- **Sade İlerleme & Açılır Teknik Ayrıntılar:** Hız, veri boyutu, geçen süre ve kalan süreyi tek düzenli özet kartında gösterir; yönetici panelinden açılan teknik bilgiler (motor, aşama kodu, HTTP durumu, işlem kayıtları) isteğe bağlı açılır bölümde yer alır.

## `v1.3.55` (Beta) Yenilikleri

- **37 Video Editörü Hatası & 11 UX/Erişilebilirlik Düzeltmesi:** Atomik Geri Al/İleri Al (Undo/Redo), duraklatma `playhead` senkronu, varsayılan dışa aktarımda `JobOverlay` ilerleme + `ResultView` açılışı, 5 dk WASM watchdog + 3× RAM kopyasının kaldırılması, `-movflags +faststart`, tek klip GIF paleti, zaman çizelgesi miksli MP3 ayıklama, `.morph` kaynak video bağlama, 3D `.cube` LUT köşegen örneklemesi, `blur`/`crop`/`orig` kırpma WYSIWYG önizlemesi, Fade In/Out & T1 metin animasyon önizlemesi, hız ripple + birleşik Reverse ve 360px dokunma hedefi/kontrast/ARIA iyileştirmeleri tamamlandı.
- **Ayarlar Sekmesi İşlevsel, Ölü Kontrol & Kontrast Düzeltmeleri:** Ölü anahtarlar (`quickEnginePicker`, `expSnifferInAppBrowser`, `expSnifferMiniPreview`) kaldırıldı; `dlTokenRefresh`, `expSnifferNativeFetch`, `expSnifferHlsMux` ve boş SponsorBlock dizisi bağlandı; normal Sistem sekmesine Depolama & Video Projeleri eklendi; AdminPanel JSON içe aktarma tüm ayarları koruyacak şekilde genişletildi; `Dark + Monokrom` `--accent-ink` kontrastı (`#09090B`), masaüstü `MorphTabBar` etiketleri, slider CSS'i, arama kapsamı, temizleme onayları ve ARIA etiketleri düzeltildi.

## Geliştirme Komutları

> **Not (Node.js & Windows):** Vite 8 + Rolldown için **Node.js ≥ 22** önerilir. Windows üzerinde `npm run build` sırasında eksik yerel ikili hatası alınırsa `npm install --no-save @rolldown/binding-win32-x64-msvc` komutunu çalıştırıp `npm install` işlemini yenileyin.

```bash
npm install
npm run dev                              # Yerel geliştirme (http://localhost:3000)
npm run lint                             # TypeScript kontrolü (tsc --noEmit)
npm run build                            # Üretim derlemesi (dist/)
npm run check:version                    # Sürüm senkronizasyon doğrulaması
node scripts/prepare-android.mjs --check # Android eklenti/manifest doğrulaması
npm run android:sync                     # Web derleme + Android Capacitor ikon/sürüm eşitleme
```
