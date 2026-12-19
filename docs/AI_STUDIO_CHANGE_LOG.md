# Morph Mobile — AI Studio Değişiklik ve Handoff Kaydı (`1.4.9-beta.1`)

**Son Güncelleme:** 2026-12-19  
**Doğrulanan Durum:** `npm run lint` (0 hata) · `npm test` (**68/68 geçti**) · `npm run build` (✓) · `dist/index.html` fontkit preload (**0**)

Bu dosya; sonraki oturumların veya başka araçların (Antigravity vb.) **neyin yapıldığını, neyin bilinçli olarak yapılmadığını ve her değişikliğin nasıl geri alınacağını** tek bakışta görmesi için tutulur.

---

## 1. Uygulanan ve Doğrulanan Değişiklikler

### A. Tema Yenilemesi (14 Tutarlı Tema + Varsayılan Karbon Kırmızı)
- **Değişenler:** `src/data/themes.ts`, `src/index.css`, `src/engine/libraryDb.ts`, `src/engine/linkDownloader.ts`, `src/components/MorphTerminalModal.tsx`
- **Özet:** 21 temadan 14 yüksek kontrastlı 60-30-10 temaya geçildi; varsayılan tema `crimson` (Karbon Kırmızı) yapıldı.
- **Yedek / Geri Alma:** `docs/backups/REVERT-themes.md` (`themes-pre-redesign.ts.bak`, `index-pre-redesign.css.bak`).

### B. Bağlantı İndirici ve `/api/probe-media` Düzeltmeleri
- **Değişenler:** `server.ts` (`createProbeMediaHandler` katı HTTP 206 + `Content-Range` doğrulaması), `tests/link-downloader-fixes.test.mjs`, `tests/server-http-behavior.test.mjs`
- **Yedek / Geri Alma:** `.morph-baseline/` (`npm run rollback` · anahtar kelime: `"bağlantı geri al"` / `"MORPH-GERI-DON"`).

### C. Teknik Telemetri v3
- **Değişenler:** `src/engine/jobTelemetry.ts`, `src/components/JobOverlay.tsx`, `tests/job-telemetry.test.mjs`
- **Yedek / Geri Alma:** `.morph-telemetry-baseline/` (anahtar kelime: `"TELEMETRI-GERI"`).

### D. Güvenli Paket v1 (H1 Tip Güvenliği + PDF Pro Tembel Yükleme + Birim Testleri)
- **Değişenler:**
  - `src/components/AdminPanel.tsx`: Hex renk daraltması (satır ~566) + `<MorphTabBar<AdminTabId>>`
  - `src/components/LibraryScreen.tsx`: `<MorphTabBar<FilterKind>>`
  - `src/components/LinkDownloaderPro.tsx`: `<MorphTabBar<DownloaderTab>>`
  - `src/components/SettingsScreen.tsx`: 2 adet `<MorphTabBar<...>>` açık birlik tipi
  - `src/engine/libraryDb.ts`: `NativeMorphDiskListResult` ve `Map<string, NativeMorphDiskFile>` açık tipleri
  - `src/components/DocumentViewerModal.tsx`: `exportMarkdownToPdfBlob` dinamik `import('../engine/pdfProExtras')`
  - `src/components/PdfAndArchiveProModal.tsx`: `pdfProExtras` ve `@pdf-lib/fontkit` dinamik `import()` (üstte yalnızca `import type`)
  - `src/engine/pdfProExtras.ts`: `@pdf-lib/fontkit` yalnızca `exportMarkdownToPdfBlob` içinde dinamik `import()`
  - `vite.config.ts`: `@cantoo/pdf-lib` → `'vendor-pdf-crypto'`
  - `tests/safe-package-coverage.test.mjs`: 10 yeni birim testi (VideoEditor trim/split/boyut, LinkDownloader kalite/URL, PDF form/audit + lazy-load sözleşmesi)
- **Yedek / Geri Alma:** `.morph-gorev-baseline/rollback-gorev.sh` (anahtar kelime: `"görevi geri al"`).

### E. Fontkit Ön-Yükleme (Preload) Regresyon Düzeltmesi (v2)
- **Değişenler:** `vite.config.ts`, `.gitignore`
- **Özet:** `manualChunks` içindeki `vendor-fontkit` kuralı kaldırıldı (bu kural `@pdf-lib/fontkit`'i `dist/index.html` `modulepreload` listesine sokup başlangıca ~1 MB ekliyordu). Kaldırılınca `fontkit.es-*.js` tamamen tembel chunk oldu (`grep -c fontkit dist/index.html === 0`, başlangıç JS yükü ~1,03 MB azaldı).
- **Yedek / Geri Alma:** `.morph-fontkit-fix-baseline/rollback-fontkit-fix.sh`.

### F. Güvenli Motor ve Bağlantı İyileştirme Paketi (v3)
- **Değişenler:**
  - `src/App.tsx` (**P0-1 güvenli orta yol**): `handleRunServer` içindeki `serverReady && !isVideoStudio` sunucu yönlendirmesi kaldırıldı (tüm dönüştürme/düzenleme araçları `ServerDesc` metniyle uyumlu olarak her zaman cihazda çalışır). `handleRunLink` içindeki isteğe bağlı harici `yt-dlp` sunucusu (`submitServerUrl`) **korundu**.
  - `src/engine/linkDownloader.ts` (**P0-2**): `getDebridOnlyHostName()` eklendi; Debrid API anahtarı yokken MEGA, Rapidgator (`rg.to`), Turbobit ve Nitroflare bağlantılarında net TR/EN hata mesajı verilir (Debrid anahtarı tanımlı kullanıcılar etkilenmez).
  - `src/data/models.ts` (**P1-1**): `mimeFromExt` fonksiyonuna `avif`, `heic`, `heif`, `m4v`, `aac`, `m3u8`, `mpd`, `tsv`, `doc`, `xls`, `ppt`, `rar`, `7z`, `tar`, `gz`, `epub` eklendi.
  - `src/engine/linkMetadata.ts` (**P1-2 + P2**): `isSupportedMediaUrl` tek kaynak olarak `detectPlatformFromUrl` platform adlarını kullanacak şekilde genişletildi (Pixeldrain, Gofile, MediaFire, Yandex Disk, Buzzheavier, Drive, Dropbox, Krakenfiles, 1fichier, Qiwi.gg, Workupload, MEGA, Rapidgator, Turbobit, Nitroflare dahil). `estimateSizeByQuality` içine `best: 9500` eklendi.
  - `src/engine/ffmpegOps.ts` (**P1-4**): `audio_fade`, `audio_reverse` ve `audio_bleep` sabit `.mp3` yerine `resolveAudioOutExt(curExt)` + `buildAudioEncodeArgs` ile kaynak ses uzantısını korur (`audio_bleep` sessize alma olarak kaldı, bip tonu eklenmedi).
  - `.gitignore`: `.morph-gorev-baseline/`, `.morph-fontkit-fix-baseline/`, `.morph-v3-safe-baseline/` eklendi.
  - `tests/v3-safe-package.test.mjs`: 6 yeni birim testi (toplam **68/68**).
- **Yedek / Geri Alma:** `.morph-v3-safe-baseline/rollback-v3-safe.sh`.

### G. Video Editörü Oynatma Çubuğu 1:1 Kare Buton Düzeltmesi
- **Değişenler:** `src/components/VideoEditor/PreviewMonitor.tsx`, `src/data/themes.ts`
- **Özet:** Oynatma çubuğundaki tüm ikon butonlarının (Oynat/Duraklat, 1 Kare Geri/İleri, Geri/İleri Al, Keyframe, Sesi Kapat, Kare Yakala) mobilde ve kompakt yatay modda dikey dikdörtgene uzamasını önlemek için `aspect-square` ile yükseklik ve genişlik birebir eşitlendi (`--ve-tr-btn-w` 24px–32px kare aralığına ayarlandı), dış siyah çubuğun fazla dikey boşluğu daraltıldı (`py-[3px]` / `py-[2px]`) ve ortadaki süre göstergesi daha geniş/okunaklı hâle getirildi.

### H. P0-1 Sonrası Ölü Kod Temizliği & Regresyon Test Sertleştirmesi
- **Değişenler:**
  - `src/engine/serverApi.ts`: Artık kullanılmayan `submitServerJob` export'u (satır 96–120) ve bununla boşa düşen `PickedFile` import'u silindi; `getOwnApiHeaders`, `checkServerHealth`, `submitServerUrl`, `fetchServerJobStatus`, `downloadServerOutput`, `cancelServerJob` korundu.
  - `src/data/i18n.ts`: P0-1 sonrası 0 kullanıma düşen `Uploading` anahtarı (satır 257) silindi.
  - `src/App.tsx`: `handleRunServer` `catch` bloğunda kalan ve sunucu link işini etkileyebilecek `activeServerJobIdRef.current = null;` satırı (satır 1852) temizlendi.
  - `tests/v3-safe-package.test.mjs`: `handleRunServer` gövde kontratı (`serverReady`/`submitServerJob`/`pollAndFinishServerJob`/`activeServerJobIdRef` yok, koşulsuz `runEmbeddedMediaTool`), ölü export/anahtar temizlik doğrulaması ve P1-6 (`video_snapshots` → `listDir`) + P1-8 (`ultrafast`) güvenlik assert'leri eklendi.
  - `.gitignore`: `.morph-deadcode-baseline/` eklendi.
- **Yedek / Geri Alma:** `bash .morph-deadcode-baseline/rollback-deadcode.sh`.

---

## 2. Bilinçli Olarak UYGULANMAYAN Maddeler (Tekrar Uygulanmamalı)

| Madde | Neden Uygulanmadı? |
|---|---|
| **`vite.config.ts` → `vendor-fontkit` manualChunk** | `dist/index.html` `modulepreload` içine sızıp ilk yüklemeye ~1 MB ekliyor; dinamik `import()` ile zaten ayrı tembel chunk üretiliyor. |
| **P1-7 (`libvpx` + `-b:v 0 -crf`)** | Kod VP8 (`libvpx`) kullanıyor. `-b:v 0 -crf` yalnızca VP9 (`libvpx-vp9`) içindir; VP8'de kaliteyi ~256 kbps'e çökertir. VP9 ise WASM'da 5–10x yavaş. |
| **P1-6 (`video_snapshots` → `execSingle`)** | `video_snapshots` dinamik sayıda `frame_%03d.jpg` üretip `listDir('/')` ile okur; `execSingle` sabit çıktı adları ister — geçirilirse tamamen kırılır. |
| **P1-6 (`video_split` → `execSingle`)** | Boş bölme zamanında ön süre ölçümü ve 2 parça çıktısı nedeniyle mevcut kararlı WASM akışı korundu. |
| **P1-3 (`audio_bleep` → 1000 Hz bip tonu)** | UI başlığı zaten **"Aralığı Sustur / Mute Time Range"**; bip eklemek kullanıcı beklentisiyle çelişir. |
| **P1-5 (Video araçlarında orijinal uzantıyı koruma)** | Video araçları `libx264` + `aac` kodlar; `.webm`/`.avi` uzantısını korumak FFmpeg'i kapsayıcı uyumsuzluğundan çökertir. |
| **P1-8 (`-preset ultrafast` → `veryfast`)** | Tarayıcı WASM ve mobil cihazlarda encode süresini %40–%100 uzatır; OOM/stall riskini artırır. |
| **P0-1 (`submitServerUrl` dalını silme)** | Ayarlar > "Ek İndirme Sunucusu" özelliğini öldürürdü; yalnızca araçlar (`handleRunServer`) cihazda sabitlendi. |
| **H2 (`tsconfig.json` `strict: true`)** | 40k+ satırda yüzlerce ilgisiz dosyayı etkileyip yüksek regresyon riski taşır. |
| **H3 (TypeScript `^7.0.2 → 5.x`)** | Kullanıcı tercihiyle `^7.0.2` korundu; H1 düzeltmeleri her iki sürümde de 0 hata verir. |
| **H5 / H6 / §5 (Büyük dosya bölme ve refactor)** | `VideoEditor.tsx`, `ffmpegOps.ts`, `SettingsScreen.tsx`, `server.ts` parçalama işlemleri tasarım/akış regresyonu riskiyle es geçildi. |
| **§6 (Video Editörü QA maddeleri)** | Doğrudan UI/zaman çizelgesi/çark menüsüne dokunduğu için ayrı bir görev olarak bekletildi. |
| **§4 (Yeni özellik eklemeleri) ve `MORPH_API_TOKEN` zorunluluğu** | Yeni UI/ürün kapsamı gerektirdiği ve yerel kurulumları bozabileceği için kapsam dışı bırakıldı. |

---

## 3. İzole Geri Alma Noktaları Özeti

| Yedek Klasörü | Kapsamı | Geri Alma Komutu |
|---|---|---|
| `docs/backups/` | Tema yenilemesi | `docs/backups/REVERT-themes.md` adımları |
| `.morph-baseline/` | Bağlantı indirici + `/api/probe-media` | `npm run rollback` |
| `.morph-telemetry-baseline/` | Teknik telemetri v3 | `TELEMETRI-GERI` |
| `.morph-gorev-baseline/` | Güvenli paket v1 (H1 + PDF lazy + testler) | `bash .morph-gorev-baseline/rollback-gorev.sh` |
| `.morph-fontkit-fix-baseline/` | Fontkit preload düzeltmesi (v2) | `bash .morph-fontkit-fix-baseline/rollback-fontkit-fix.sh` |
| `.morph-v3-safe-baseline/` | Güvenli motor/bağlantı paketi (v3) | `bash .morph-v3-safe-baseline/rollback-v3-safe.sh` |
| `.morph-deadcode-baseline/` | P0-1 sonrası ölü kod temizliği | `bash .morph-deadcode-baseline/rollback-deadcode.sh` |
