# Morph Mobile — Birleşik Sıfır-Bozulma Yol Haritası & Antigravity Uygulama Kitabı

**Sürüm tabanı:** Tarihsel plan `v1.4.9-beta.2` (`dd7e96d`) · **Güncel sürüm:** `v1.4.9-beta.5` (`141/141` test, `husedogan/morphmobile`)  
**Tarih:** 2026-12-20  
**Durum:** Gerçek kod tabanıyla doğrulanmış tek birleşik plan (Rakip Boşluk Araştırması + Dalga 1–4 Yol Haritası + `PDF-11` Doğrudan PDF Metin Düzenleme + `EX-01..03` + `N-01..08` + Gerçek Kod Uyuşmazlık Düzeltmeleri)

> Bu belge **bağlayıcı uygulama planıdır**. Her PR tek başına küçük, geri alınabilir ve doğrulanabilir dilimler hâlinde uygulanır; bir PR'da `npm run qa:gate` ve `npm run build` yeşil olmadan sonrakine geçilmez.

---

## 0. Sabit Kurallar (İhlal Edilmez — Sıfır Bozulma)

1. **Sürüm sabit kalır:** `package.json`, `package-lock.json`, `CHANGELOG.md` ve README rozetleri `1.4.9-beta.2` kalır (`npm run check:version` yeşil).
2. **Mevcut tasarıma sıfır dokunuş:** Mevcut ekranların kart/ikon/buton piksel boyutları büyütülmez; yeni üst seviye ana sekme açılmaz; çark menüsü şişirilmez. `361px` dar ekranda yatay taşma / `...` kırpma / kelime bölme yasaktır; renk sabitleri (`#fff`, `text-white`) yerine tema CSS belirteçleri (`var(--ink)`, `var(--muted)`, `var(--accent)`, `var(--line)`, `var(--surface)`, `var(--inset)`) kullanılır.
3. **Kural 37 Kilidi (Video Editörü):** Oynatma çubuğundaki (transport bar) tüm ikon butonları (Oynat/Duraklat, 1 Kare Geri/İleri, Geri/İleri Al, Anahtar Kare, Ses, Kare Yakala) 1:1 kare (`aspect-square`, `h === w`), dış siyah şerit dar ve simetrik (`py-[2px]`/`py-[3px]`), ortadaki süre göstergesi geniş/okunaklı kalır. Yetim `src/components/VideoEditor/StudioBottomBar.tsx` dosyası Video Editörüne **bağlanmaz**.
4. **Dev dosyalara kod yığma yasağı:** `VideoEditor.tsx`, `ffmpegOps.ts`, `SettingsScreen.tsx`, `ToolFlow.tsx`, `PdfCanvasViewer.tsx` ve `MorphEnginesPlugin.java` içine büyük bloklar eklenmez. Yeni motor `src/engine/<alan>.ts`, yeni UI `src/components/<Alan>*.tsx`, yeni Android eklentisi gerekirse ayrı `*.java` sınıfı olarak açılır; mevcut dosyalara yalnızca ince bağlantı (import + 1–3 satır) eklenir.
5. **Yerel-öncelikli, hesapsız, bulutsuz mimari:** Hiçbir çekirdek özellik çalışmak için hesap/sunucu/internet zorunlu kılamaz. AI sağlayıcıları (Dalga 4) varsayılan kapalı ve isteğe bağlıdır. Torrent/P2P, DRM atlatma, ödeme duvarı kırma ve veri toplama **yasaktır**.
6. **TR + EN zorunlu:** Her yeni `t('Anahtar', lang)` metni `src/data/i18n.ts` DICT'e çift dilli eklenir; `node scripts/check-i18n.mjs` yeşil olmalıdır.
7. **Yeni ayar 4'lü kayıt kuralı:** Her yeni tercih şu yerlere birlikte işlenir: `Prefs` (`src/data/models.ts`) + `DEFAULT_PREFS` (`src/engine/libraryDb.ts`) + (boolean ise) `PREF_BOOL_KEYS` (`src/data/models.ts`) + `SettingsScreen.tsx` kontrolü ve JSON içe/dışa aktarma beyaz listesi. Hassas anahtarlar (`aiApiKey`, `dlSiteHeaders`, `serverToken`, `cobaltApiKey`, `proDlDebridApiKey`) JSON yedeğinde maskelenir (`""`).
8. **Sıfır gereksiz bağımlılık & Lazy Load:** Öncelikle mevcut paketlerle (`pdfjs-dist`, `pdf-lib`, `@pdf-lib/fontkit`, `jszip`, `tesseract.js`, `qrcode`, `heic2any`) çözülür. Ağır modüller (`@pdf-lib/fontkit`, `pdfProExtras`, `pdfTextEdit`, gelecekte WASM araçları) yalnız dinamik `import()` ile yüklenir; ilk açılış bundle'ı ve `dist/index.html` `modulepreload` listesi büyütülmez.
9. **Güvenlik:** Kullanıcı/web içeriği asla `innerHTML`/`eval` ile çalıştırılmaz; URL şemaları `https`/`http` beyaz listesiyle doğrulanır; `/api/download-range` gibi proxy uçlarında `host`/`cookie`/`authorization` başlıkları reddedilir; Android 13–15 şifreli yerel depolamada deprecated `EncryptedSharedPreferences` yerine doğrudan `AndroidKeyStore` + `AES/GCM/NoPadding` kullanılır.
10. **Yedek & geri alma:** Değiştirilen her dosyanın yedeği işlem öncesi `docs/backups/<tarih>-<pr>/` altına alınır ve tek komutla geri alma betiği bırakılır; `scripts/rollback.mjs` ve `.morph-baseline/` bozulmaz.
11. **Davranışsal test:** Yeni her motor için `node:test` altında gerçek davranışsal test (`tests/*.test.mjs`) yazılır; kırılgan girinti/string-literal testlerinden kaçınılır.

---

## 1. Gerçek Kod Doğrulaması — Atlanacak veya Sıfırdan Yapılmayacaklar

| Madde | Kod Tabanı Gerçeği | Karar |
|---|---|---|
| **`I-09` (`dangerouslySetInnerHTML`)** | `src/` genelinde 0 eşleşme; `DocumentViewerModal.tsx` zaten saf JSX Markdown render ediyor (`previewParsers.ts:198` yalnız izole `DOMParser` → sandbox `srcDoc`). | **ATLA** |
| **`StudioBottomBar.tsx`** | 18 KB yetim dosya; ancak Video Editörü alt barı (Kural 37) oturmuş durumda. | **BAĞLAMA / DOKUNMA** |
| **`UX-06` (Depolama Panosu)** | `LibraryScreen.tsx:1109` ve `SettingsScreen.tsx` (`system-storage` + `SET-03`) zaten mevcut. | **İKİNCİ PANO AÇMA** (yalnız mevcut karta `storage.estimate()` + `.morphpart`/SW ekle) |
| **`UX-05` (Toplu İşlem Çubuğu)** | `LibraryScreen.tsx:1647` çoklu seçim çubuğu (Klasör/Paylaş/Stüdyo/ZIP/Sil) zaten var. | **İKİNCİ ÇUBUK AÇMA** |
| **`OF-03` (PPTX Metin Çıkarımı)** | `src/engine/officeOps.ts:346-355` zaten `ppt/slides/slideN.xml` metnini çıkarıyor. | **KISMİ GÜNCELLEME** (`presentation.xml` sırası + slayt kartı önizleme) |
| **Motor Koruma Sözleşmeleri** | `ffmpegOps.ts`: P1-3 (`audio_bleep` sessize alma), P1-6 (`video_snapshots` `listDir`), P1-7 (`libvpx -b:v 1M`), P1-8 (`ultrafast`), P1-5 (video araçları `.mp4`) | **DEĞİŞTİRME / KORU** |

---

## 2. Birleşik Dalga ve PR Sırası

### Dalga 1 (P0) — Doğrulanmış Kusurlar, Kalıcı Kuyruk & Güvenlik (Sıfır Tasarım Riski)

#### PR-1.1 · Temel Kusur & Tutarlılık Temizliği
- **`I-01` (`libraryAutoCleanDays`):** `SettingsScreen.tsx:8515`, `models.ts:874`, `libraryDb.ts:112` mevcut ama çalışmıyor. `libraryDb.ts` içine `autoCleanLibrary(days)` ekle: açılışta `lastAutoCleanAt` ile günde en fazla 1 kez çalışır, `0` ise dokunmaz, **`starred` (yıldızlı) kayıtları kesinlikle hariç tutar**.
- **`I-03` (OTIO sürüm kayması):** `src/engine/videoTimelineEngine.ts:3987` `morphVersion: '1.4.9-beta.1'` → `'1.4.9-beta.2'`; `scripts/check-version.mjs` içine bu dosyanın kontrolünü ekle.
- **`I-04` (Eksik i18n anahtarı):** `src/data/i18n.ts` içine `Copy: {tr: 'Kopyala', en: 'Copy'}` ekle (`FileActionsModal.tsx:681`).
- **`I-06` (README kaçış hatası):** `README.md:9` ve `README.tr.md:9` içindeki literal `` `n> `` → gerçek satır sonu + `>`.
- **`I-07` (Tarihsel doküman notu):** Eski `beta.1` başlıklı `docs/*.md` dosyalarına "(v1.4.9-beta.1 dönemi — tarihsel kayıt)" notu düş.
- **`I-10` & `I-11`:** `scripts/qa-web.mjs` puppeteer yoksa `exit 2` (`SKIPPED`); `tests/v3-safe-package.test.mjs` içindeki girintiye duyarlı `libvpx` kontrolünü esnek regex'e çevir.

#### PR-1.2 · Kalıcı Kuyruk, Çoklu Paylaşım & Bütünlük / RAM Koruması
- **`DL-01` (`I-02`):** Yetim `src/engine/downloadQueueStore.ts` şu an **yalnızca bellek içi (in-memory)**; `localStorage` kalıcılığı (`morph_dl_queue_v1`) ekleyip `LinkDownloaderPro.tsx` kuyruğunu buna bağla. Mevcut yukarı/aşağı sıralama (`DL-11`) ve `dlSkipDuplicates` korunsun; uygulama yeniden açılınca otomatik hücresel indirme **başlatma**, yalnızca kullanıcı onayıyla devam ettir.
- **`DL-08`:** `ACTION_SEND_MULTIPLE` paylaşımında `EXTRA_TEXT` içindeki tüm `https?://` URL'lerini ayıklayıp kuyruğa ekle (`src/engine/shareIntentParser.ts` + `tests/share-intent-parse.test.mjs`).
- **`DL-04` + `I-08` + `EX-03`:** İndirilen dosya & GitHub APK güncellemesi SHA-256 doğrulaması (`src/engine/downloadIntegrity.ts` + native arka plan thread'inde 1 MB akışlı `hashFile`). GitHub release `assets[].digest` alanı yoksa kurulumu kırma; **`EX-03`** "Hash doğrulanamadı" uyarı rozetiyle kullanıcı onayı al.
- **`EX-01`:** Düşük RAM (`navigator.deviceMemory <= 4`) veya 4K video dışa aktarma öncesi OOM uyarısı + tek dokunuş "1080p ile devam et" seçeneği (mevcut export akışına ince kontrol).

---

### Dalga 2A (P1 — Öncelikli) — Sıfır Tasarım Riskli Yüksek Değerli Özellikler

#### PR-2.1 · `PDF-11`: Doğrudan Mevcut PDF Metin Düzenleme (Tap-to-Edit, Sıfır Bozulma)
- **Yeni motor:** `src/engine/pdfTextEdit.ts` (lazy `import()`, 0 yeni npm paketi).
- **PDF Sıfır Bozulma Şartları:**
  1. Orijinal PDF'e asla dokunulmaz; değiştirilmeyen sayfa ve bölgelerin orijinal vektör/görüntü kalitesi %100 korunur (**tek kelime düzenlemek için tüm sayfa asla rasterize edilmez**).
  2. `pdfjs-dist` `page.getTextContent()` ile satır/kelime blokları tam `(x, y, width, height, fontSize, fontName)` koordinatlarıyla çıkarılır; aynı taban çizgisindeki (`|Δy| < fontSize * 0.4`) parçalar tıklanabilir satır bloğunda birleştirilir.
  3. Düzenlenen her bloğun arka plan rengi (kutu çevresindeki kenar piksellerinin medyanı) ve yazı rengi render edilmiş sayfa canvas'ından otomatik örneklenir — krem, gri, renkli başlık veya tablo hücrelerinde beyaz yama izi kalmaz.
  4. Kayıt sırasında `pdf-lib` + lazy `@pdf-lib/fontkit` + mevcut `loadBundledUnicodeTtf()` ile Türkçe (`ğ, ü, ş, ı, İ, ö, ç`) tam destekli, seçilebilir/aranabilir gerçek PDF metni olarak aynı `(x, y)` baseline'ına yazılır; eski alan örneklenen arka plan rengiyle temizce kapatılır.
  5. Taranmış (metin bloğu 0 olan) sayfalarda kullanıcıya mevcut `tesseract.js` kelime kutularıyla tek dokunuş "OCR ile düzenlenebilir metin bul" seçeneği sunulur.
  6. Tekil Geri Al / Yinele ve kaydetmeden önce canlı önizleme sağlanır.
- **UI Sıfır Bozulma Şartı:** Yeni ekran açılmaz; mevcut `PdfCanvasViewer.tsx` araç çubuğundaki `Vurgula / Kalem / Not / Karart` seçeneklerinin yanına aynı boyutta tek bir **"Metni Düzenle"** modu eklenir (mevcut metne dokunup değiştirme/silme + serbest yeni metin kutusu + punto/renk/kalınlık kontrolü + mevcut "Yak / Kaydet" akışıyla kitaplığa kaydetme).
- **Test:** `tests/pdf-text-edit.test.mjs` — gerçek `pdf-lib` PDF'i üret → Türkçe metin düzenle → çıktıda yeni metnin bulunduğunu ve dokunulmayan sayfanın korunduğunu doğrula.

#### PR-2.2 · PDF Güvenlik & Sayfa Araçları (`PDF-02`, `PDF-04`, `PDF-05`)
- **`PDF-02` (Gerçek Güvenli Redaksiyon):** Mevcut `PdfCanvasViewer` karartma yakma akışına "Güvenli Yak (metin katmanı silinir)" seçeneği; redakte edilen sayfayı rasterize/düzleştirerek altındaki gizli kelimenin kopyalanmasını engeller + `tests/pdf-redaction.test.mjs`.
- **`PDF-04` (Otomatik Kenar Kırpma + Bates + Üst/Alt Bilgi):** `src/engine/pdfPostProcess.ts` — içerik sınır kutusundan `setCropBox`, Bates numaralandırma (`prefix`, `start`), üst/alt bilgi.
- **`PDF-05` (PDF Metadata Düzenleme):** Başlık, yazar, konu, anahtar kelimeler, dil düzenleme/temizleme.

#### PR-2.3 · İndirici Kurtarma & Çerez Kasası (`DL-07`)
- **`src/engine/resumeValidator.ts`:** Yarım kalan `.morphpart` kartında **"Yeni Bağlantı ile Devam Et"**. Sırasıyla: `Accept-Ranges: bytes` + toplam boyut + güçlü `ETag` / `Last-Modified` + yoksa mevcut `.morphpart` **ilk 64 KB + son 64 KB bayt eşleşmesi** doğrulanır; tek uyumsuzlukta asla sessiz birleştirme yapılmaz ("Sıfırdan indir / İptal"). `403/410` hatalarında akıllı yönlendirme.
- **`src/engine/cookieVault.ts`:** `cookies.txt` (Netscape) içe/dışa aktarma, alan adı bazlı liste + tek tek silme, v1→v2 göç; mevcut ham `<textarea>` silinmeden "Gelişmiş (Manuel)" altında korunur. Android'de `AndroidKeyStore` + `AES/GCM/NoPadding`; web'de dürüst yerel depolama notu.

#### PR-2.4 · Çekirdek Dönüştürücü, Arama & Görsel/Video Hızlı Kazanımlar
- **`UX-01` (Global Arama / Komut Paleti):** `src/engine/globalSearch.ts` + `src/components/GlobalSearchOverlay.tsx` (`Ctrl/Cmd+K` + üst bara tek arama simgesi; TR İ/ı normalizasyonu ile Araçlar / Dosyalar / Ayarlar araması).
- **`CV-01` (Altyazı Araç Seti):** `src/engine/subtitleToolkit.ts` — SRT ↔ VTT ↔ ASS ↔ SBV dönüştürme + ±ms gecikme kaydırma + süre ölçekleme (`tests/subtitle-toolkit.test.mjs`).
- **`CV-02` (Genişletilmiş Ses Dönüştürme):** FLAC / Opus / ALAC / WAV / M4A / OGG / MP3 + örnekleme/bit hızı; Android native FFmpeg kodek kontrolü + WASM fallback; `resolveAudioOutExt` / P1-4 kontratı korunur.
- **`AI-06` (AI'sız Yerel Otomatik Renk/Pozlama):** `src/engine/autoEnhance.ts` — histogram + gri dünya beyaz dengesi + güç kaydırıcısı (Görsel Stüdyo içi tek dokunuş).
- **`VE-02` (12 Kinetik Altyazı Stili):** `src/engine/captionStyles.ts` — mevcut altyazı paneli ve ASS export üstüne 12 hazır stil şablonu.

---

### Dalga 2B (P1 — İzole Ayrı Faz) — Büyük Yeni Modal Gerektirenler
*(Dalga 2A tamamlanıp onaylandıktan sonra başlanır; mevcut ekranların yerleşimine dokunulmaz, tamamen izole modal olarak açılır.)*
- **`OF-02` (Formüllü XLSX/CSV Tablo Düzenleyici):** `src/engine/spreadsheetEngine.ts` + `src/components/SpreadsheetEditor.tsx` (döngü korumalı formüller, CSV/XLSX round-trip, 361px kaydırmalı grid).
- **`VE-01` (Otomatik Yeniden Çerçeveleme 16:9→9:16):** `src/engine/reframeEngine.ts` (160×90 düşük bellekli hareket merkezi + keyframe yazımı, `AbortController` iptalli).
- **`DS-01` + `DS-03` (Katmanlı Tasarım Tuvali + Magic Resize):** `src/engine/designEngine.ts` + izole `src/components/DesignStudioModal.tsx`.

---

### Dalga 3 (P2) — Orta Öncelikli Genişletmeler & Sıfır-Bağımlılıklı Ek Fırsatlar (`N-*`)
- **PDF & Belge:** `PDF-08` (son okuma yeri + yer imleri — `libraryDb` DB_VERSION 1→2 tek toplu göç), `PDF-06` (gömülü ek & orijinal görsel çıkarma), `PDF-01` (iki PDF karşılaştırma), `OF-01/04` (`DocumentViewerModal` düzenle/kaydet + bul-değiştir), `OF-03` (PPTX `presentation.xml` sırası + slayt kartları), **`N-08`** (PDF kitapçık düzeni — Booklet Imposition).
- **Video & Ses:** **`N-01`** (Kayıpsız Hızlı Video Kesme `-c copy` anahtarı), **`N-02`** (Video A/V Sync ±ms & Ses Değiştirme), `VE-04` (prosedürel telifsiz SFX), `VE-06` (vuruşa böl), `VE-07` (ses ducking), `VE-13` (fotoğraf→Ken Burns video), `VE-14` (bulanık/renkli arka plan), `CV-08` (iki geçişli LUFS `-14/-16/-23`), **`N-07`** (ses kırpılma tespiti + FFT spektrogram).
- **Gizlilik, Güvenlik & Araçlar:** **`N-03`** (Paylaşım öncesi PII/GPS/Metadata tarama ve seçici temizlik), **`N-04`** (`FileActionsModal` içi SHA-256/512/MD5 hash karşılaştırıcı), **`N-05`** (Çoklu dosya şifreli `.morphlock` paket modu), **`N-06`** (Toplu QR üretici: liste/CSV → ZIP), `CV-04` (JSON↔CSV↔XML↔YAML), `CV-10` (RAR/7z — yalnızca Android native `commons-compress`+`junrar` veya lazy runtime, SW precache'e girmez).
- **İndirici & Kitaplık:** `DL-02` (saat aralığı — yalnız uygulama/ön plan servisi açıkken), `DL-03` (toplu URL desen üretici `[001-020]`), `DL-05` (ayna URL), `DL-06` (site başlıkları — secret maskeli + proxy header beyaz listesi), `UX-03` (30 günlük Çöp Kutusu), `UX-04` (yinelenen dosya bulucu), `UX-02` (etiketler & akıllı albümler), `UX-06` genişletme (mevcut depolama kartına `storage.estimate()` + `.morphpart`/SW), `UX-08` (`prefers-reduced-motion` + `:focus-visible` + `aria-label`), `EX-02` (şablon/marka kiti gelince mevcut Settings JSON yedek akışına dahil edilir).
- **Tasarım Stüdyosu devamı (DS-01 sonrası):** `DS-02` (marka kiti), `DS-04` (şablon galerisi), `DS-05` (şekiller), `DS-06` (tipografi), `DS-07` (slayt→PDF).

---

### Dalga 4 (P3 — Ertelenen / Kapsam Dışı Tutulanlar)
- **Koşullu / Varsayılan Kapalı (en son):** `AI-01..03` (BYO AI sağlayıcıları — `aiApiKey` secret maskeli, anahtar yoksa tamamen gizli), `TTS` (yalnız Android native `MorphTtsPlugin.java` ile gerçek WAV; web'de yalnız önizleme olduğu açıkça yazılır), `CBZ → PDF`.
- **Şimdilik YAPILMAZ (düşük fayda / yüksek bakım veya APK yükü):** `PDF-10` (PKI sertifikalı imza), `DL-10` (FTP/WebDAV), `OF-05` (TR sabit sözlüklü yazım denetimi — yüksek yanlış pozitif), `OF-07` (tam EPUB okuyucu), `PDF-03` (mobilde koordinatlı AcroForm tasarlayıcı).

---

## 3. Her PR Sonunda Zorunlu Doğrulama Komutları

```bash
npm run check:node
npm run check:version
node scripts/check-i18n.mjs
npm run lint
npm test
npm run build
npm run qa:gate
```

---

## 4. Antigravity İçin Tek Parça Kopyala-Yapıştır Görev Promptu

```text
Sen MorphMobile (React 19 + TypeScript + Vite 8 + Capacitor 8 Android, v1.4.9-beta.2, yerel-öncelikli,
hesapsız/bulutsuz) deposunda çalışan kıdemli ürün mühendisisin.

Bağlayıcı ana plan dosyası: docs/MORPH_UNIFIED_ROADMAP_AND_PROMPT.md
Bu dosyayı baştan sona oku. §0 kuralları, §1 atlanacaklar/kod doğrulamaları ve §2 PR sırası bağlayıcıdır.

Kritik özet kurallar (Sıfır Bozulma):
- Sürüm numarasını ARTIRMA (`1.4.9-beta.5` kalır).
- Mevcut tasarıma, ikon/buton px boyutlarına, temalara ve ana sekmelere DOKUNMA; 361px dar ekranda taşma/kırpma yok.
- KURAL 37 KİLİDİ: Video Editörü oynatma çubuğu (1:1 kare butonlar, dar siyah şerit, geniş süre göstergesi) dokunulmazdır.
  Yetim StudioBottomBar.tsx dosyasını Video Editörüne BAĞLAMA.
- I-09 (dangerouslySetInnerHTML) ATLA (src/ temiz); UX-06 ve UX-05 için ikinci pano/çubuk AÇMA.
- Dev dosyalara kod yığma; yeni motor src/engine/<ad>.ts, yeni UI src/components/<Ad>.tsx olarak ayır.
- Yeni npm paketi ekleme; ağır modülleri lazy import et (ilk açılış paketini büyütme).
- Her yeni metin TR + EN (src/data/i18n.ts DICT); yeni ayarlar Prefs + DEFAULT_PREFS + PREF_BOOL_KEYS + SettingsScreen
  JSON beyaz listesi (+ hassas anahtar maskeleme) birlikte güncellenir.
- Her PR öncesi değiştirilen dosyaların yedeğini docs/backups/<tarih>-<pr>/ altına al ve tek komutla geri alma betiği bırak.
- Her PR sonunda: npm run qa:gate ve npm run build YEŞİL olmadan sonraki PR'a geçme.

Uygulama sırası:
1) PR-1.1 (I-01 starred korumalı, I-03, I-04, I-06, I-07, I-10, I-11)
2) PR-1.2 (DL-01 localStorage kalıcılığı + kullanıcı onaylı devam, DL-08, DL-04/I-08/EX-03, EX-01)
3) PR-2.1 (PDF-11: Doğrudan mevcut PDF metin düzenleme — sıfır bozulma: dokunulmayan sayfalar/bölgeler asla rasterize
   edilmez, kenar piksel medyanıyla otomatik arka plan/yazı rengi örnekleme, lazy fontkit + gömülü Türkçe TTF, taranmış
   sayfada opsiyonel OCR bbox, PdfCanvasViewer araç çubuğuna tek "Metni Düzenle" modu + tests/pdf-text-edit.test.mjs)
4) PR-2.2 (PDF-02 güvenli redaksiyon, PDF-04 kırpma/Bates/üst-alt bilgi, PDF-05 metadata)
5) PR-2.3 (DL-07: .morphpart yeni bağlantı + Accept-Ranges/boyut/ETag/64KB doğrulama + Çerez Kasası AndroidKeyStore AES-GCM)
6) PR-2.4 (UX-01 Global Arama, CV-01 Altyazı araç seti, CV-02 FLAC/Opus/ALAC, AI-06 yerel otomatik renk, VE-02 12 altyazı stili)

Dalga 2B (OF-02, VE-01, DS-01/03) ve Dalga 3–4 maddelerine ben onay vermeden BAŞLAMA.
Şimdi yalnız PR-1.1 ile başla; kısa diff özeti, yedek/geri alma komutu ve qa:gate + build sonuçlarını raporla.
```
