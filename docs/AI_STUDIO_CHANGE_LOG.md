# Morph Mobile — AI Studio Değişiklik ve Handoff Kaydı (`1.4.9-beta.1`–`1.4.9-beta.4`)

**Son Güncelleme:** 2026-12-20  
**Doğrulanan Durum:** `npm run lint` (0 hata) · `npm run qa:gate` (**113/113 geçti**) · `npm run check:version` (`v1.4.9-beta.4`) · `npm run check:i18n` (**607/607**) · `npm run build` (✓) · `dist/index.html` fontkit/node-forge/unrar/7z preload (**0**)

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

### I. Birleşik Özellik & PDF-11 Paketi (Dalga 1 P0 + PDF-11 + İndirici + Medya/Ofis/Gizlilik + Global Arama + Tablo + Tasarım Stüdyosu)
- **Kapsam:** Rakip fark araştırmasından itibaren konuşulan tüm uygulanabilir maddeler sıfır yeni npm paketi, sıfır sürüm artışı (`1.4.9-beta.2`) ve sıfır mevcut tasarım değişikliğiyle uygulandı.
- **Detaylı Kod Envanteri ve Antigravity Denetim Promptu:** `docs/AI_STUDIO_UNIFIED_AUDIT_REPORT.md`
- **Öne Çıkan Yeni Modüller:**
  - *Dalga 1 & Güvenlik:* `src/engine/shareIntentParser.ts`, `src/engine/downloadIntegrity.ts`, `src/engine/deviceGuard.ts`; `libraryDb.ts` DB v2 (`I-01` `autoCleanLibrary`, `UX-02` etiket/akıllı albüm, `UX-03` 30 günlük çöp kutusu, `PDF-08` okuma konumu); `I-03/04/06/07/08/10/11` düzeltmeleri.
  - *PDF-11 & PDF Pro:* `src/engine/pdfTextEdit.ts`, `src/engine/pdfPostProcess.ts`, `src/components/PdfDirectEditModal.tsx`, `src/components/PdfAdvancedToolsPanel.tsx` (`PdfCanvasViewer.tsx` ve `PdfAndArchiveProModal.tsx` içinden tembel `React.lazy` kanca).
  - *İndirici Kurtarma:* `src/engine/resumeValidator.ts`, `src/engine/cookieVault.ts`, `src/engine/urlBatchGenerator.ts`, `downloadQueueStore.ts` (`DL-01/02/05`), `LinkDownloaderPro.tsx` (`DL-01/03`).
  - *Medya / Altyazı / Veri / Görüntü / Video / Ses / Ofis / Gizlilik:* `src/engine/subtitleToolkit.ts`, `src/engine/dataConvert.ts`, `src/engine/imageEnhanceOps.ts`, `src/engine/videoMediaExtras.ts`, `src/engine/audioExtras.ts`, `src/engine/docOfficeExtras.ts`.
  - *UX, Tablo & Tasarım Stüdyosu:* `src/engine/globalSearch.ts`, `src/engine/duplicateFinder.ts`, `src/engine/storageMetrics.ts`, `src/engine/spreadsheetEngine.ts`, `src/engine/designEngine.ts`, `src/data/designTemplates.ts` (20 çevrimdışı şablon), `src/components/GlobalSearchOverlay.tsx`, `src/components/SpreadsheetEditorModal.tsx`, `src/components/DesignStudioModal.tsx`.
  - *Testler:* `tests/unified-wave1-and-integrity.test.mjs`, `tests/pdf-direct-edit-and-tools.test.mjs`, `tests/downloader-and-media-extras.test.mjs`, `tests/search-trash-spreadsheet-design.test.mjs` (**97/97 geçti**).
- **Yedek / Geri Alma:** `bash docs/backups/2026-12-20-unified/rollback.sh`.

### J. Tamamlama Dalgası — Tüm Motorların UI Bağlantısı, Sunucu Sertleştirme, PDF-06/07 & N-10 Taslak Kurtarma
- **Değişenler:**
  - *Sunucu & Native Köprü:* `server.ts` (`/api/download-range` yasaklı başlık reddi HTTP 400 + güvenli allowlist), `src/engine/morphEnginesBridge.ts` (`hashNativeFileStreaming`, `saveNativeVaultSecret`, `loadNativeVaultSecret` WebCrypto fallback'li), `src/App.tsx` (`DL-08` çoklu paylaşılan URL'lerin kuyruğa eklenmesi, mobil Arama butonu, `LazyMediaConvertersDrawer`, `N-10` kurtarma çubuğu).
  - *PDF-06 & PDF-07:* `src/engine/pdfPostProcess.ts` (`extractPdfEmbeddedImages`), `src/components/PdfAdvancedToolsPanel.tsx` (gömülü görsel çıkarma), `src/components/PdfCanvasViewer.tsx` (`eraser` & `move` araçları).
  - *Yeni Tembel Çekmeceler:* `src/components/DownloaderExtrasDrawer.tsx` (`LinkDownloaderPro.tsx`), `src/components/LibrarySmartDrawer.tsx` + `UX-06` depolama dökümü (`LibraryScreen.tsx`), `src/components/VideoExtrasDrawer.tsx` + `EX-01` OOM uyarısı (`StudioHeader.tsx`, `EditorPopups.tsx`, `VideoEditor.tsx` — Kural #37 bozulmadan), `src/components/MediaConvertersDrawer.tsx` (`CV-01/02/04/08`, `N-01/02`).
  - *Satır İçi Stüdyo Bağlantıları:* `src/components/DocumentViewerModal.tsx` (`OF-01/03/04` + `N-10`), `src/engine/officeOps.ts` (`OF-03`), `src/components/QrStudioModal.tsx` (`N-06`), `src/components/FileActionsModal.tsx` (`N-03/05`), `src/components/ImageDevelopPanel.tsx` (`AI-04/05/06`), `src/components/AudioProStudio.tsx` (`N-07`), `src/engine/workDraftStore.ts` + `src/engine/sessionDraftDb.ts` (`N-10`).
  - *Testler:* `tests/completion-gap-fixes.test.mjs` eklendi (toplam **101/101 geçti**).
- **Detaylı Denetim Raporu & Android Tamamlayıcı Notu:** `docs/AI_STUDIO_UNIFIED_AUDIT_REPORT.md` (Bölüm F & G).

### K. Faz 1 & Faz 2 Tamamlama + Ayarlar Rehber/SSS + Arama Cilası (`1.4.9-beta.2`)
- **Değişenler:**
  - `CV-10` (RAR & 7z Arşiv Desteği): `src/engine/archiveExtras.ts` (`node-unrar-js` + `7z-wasm` yalnızca açıldığında tembel yüklenir; katı zip-slip yol temizliği + boyut/girdi limiti) ve `src/components/PdfAndArchiveProModal.tsx` Arşiv sekmesi (`.zip/.rar/.7z` açma, şifreli arşiv kilidi açma, `.7z` dışa aktarma).
  - `VE-11 / VE-12` (Yapay Zekasız Multicam Ses Eşitleme & 2D Hareket Takibi): `src/engine/videoTrackSync.ts` ve `src/components/VideoExtrasDrawer.tsx` (`Multicam` ve `Takip` sekmeleri — Kural #37'ye dokunulmadan).
  - `PDF-10 / PDF-03` (Kriptografik `.p12`/`.pfx` PKCS#7 PDF İmzalama & PDF/A-2b XMP): `src/engine/pdfDigitalSign.ts` (`node-forge` yalnızca çağrıldığında tembel yüklenir; parola/anahtar yalnızca bellekte tutulur) ve `src/components/PdfAdvancedToolsPanel.tsx` (`İmza` sekmesi).
  - `AI-01..05` (İsteğe Bağlı Yerel AI Model Yöneticisi): `src/engine/localAiManager.ts` (sıkı HTTPS alan adı allowlist + çevrimdışı `.onnx` içe aktarma + Cache Storage) ve `src/components/LocalAiModelsPanel.tsx` (`Ayarlar → Diğer` #15 ile açılır, varsayılan kapalı).
  - `Ayarlar → Sistem` & `Diğer` Cilası: `Ayarlar & Tarifler Yedeği` kartı sadeleştirildi; EXIF/OCR/QR/Oto-Temizle varsayılanları daraltılabilir `Hızlı Araç & Gizlilik Varsayılanları` akordeonuna taşındı. `src/components/SystemGuideFaqPanel.tsx` (Neler Yapar / Neler Yapmaz / Aranabilir SSS) `Ayarlar → Diğer` #14 (`expSystemGuideFaq`) arkasına eklendi.
  - Hızlı Arama & Odak Kutusu Düzeltmesi: `src/index.css` içindeki katmansız `input:focus-visible` pembe çerçeve çakışması giderildi; `GlobalSearchOverlay.tsx` tek parça arama kutusu ve her araca özel Morph SVG simgeleriyle (`MorphSearchGlyph`) yenilendi; arama isimleri sadeleştirildi ve `expGlobalSearch` (varsayılan kapalı) ile `Ayarlar → Deneysel` altına alındı.
  - *Testler:* `tests/phase1-2-and-settings.test.mjs` eklendi (**109/109 geçti**, `FONTKIT=0`, `NODE_FORGE=0`, `UNRAR=0`, `SEVENZ=0`).

### L. Video Editörü Üst Bar Düzenleyici Yenilemesi + Odak/Dikdörtgen & MorphTabBar Cilası (`1.4.9-beta.2`)
- **Değişenler:**
  - `src/components/VideoEditor/MultiTrackTimeline.tsx`:
    - *Üst Bar Düzenleyici:* Gizli Öğeler başlığına açık etiketli **Düzenle** butonu ve düzenleme modunda adım adım **Geri Al** (`toolbarUndoStack`) butonu eklendi.
    - *Elle Sürükle-Bırak:* Sol tutamaç (`GripVertical`, `touch-none`) üzerinden dokunmatik/fare pointer sürükle-bırak ile araç sırası ve Sol / Sağ / Gizli Tepsi taşıması eklendi (liste kenarında otomatik kaydırma + canlı bırakma çizgisi).
    - *Sabit Böl / Kes:* `FIXED_LEFT_TOOLBAR_TOOL = 'split_cut'` kuralı (`enforceFixedToolbarLayout`) eklendi; **Böl / Kes** her zaman Sol Üst Bar 0. sırada kilitli (`Sabit`), kaldırılamaz ve yerinden oynatılamaz; yanındaki tüm araçlar serbestçe gizlenip taşınabilir.
    - *Sil Gizleme Uyarısı:* `delete` (`Sil`) aracı gizlenmek istendiğinde (tıklayarak ya da Gizli Tepsiye sürükleyerek) satır içi onay uyarısı (`pendingHideDeleteConfirm`) çıkar; gizliyken de üstte tek tıkla **Geri Getir** şeridi görünür.
    - *Renk Paleti:* Sarı/mavi yerine Morph stüdyo paletine uygun **Gül/Mercan (Sol)** ve **Zümrüt/Yeşil (Sağ)** renklerine geçildi.
  - `src/components/SettingsScreen.tsx` & `src/components/SystemGuideFaqPanel.tsx`: `Hızlı Araç & Gizlilik Varsayılanları` kartı `Ayarlar → Sistem` içinden `Ayarlar → Deneysel` sekmesine (`experimental-quick-defaults`) taşındı; Uygulama Rehberi & SSS sekme çubuğu yerel `<MorphTabBar dense />` tasarımına geçirildi.
  - *Odak / İç Dikdörtgen Düzeltmeleri (`/* [UI-FOCUS-POLISH] */`):*
    - `src/index.css`: `.overflow-hidden` içindeki keskin iç pembe gölge kaldırılıp yumuşak arka plan vurgusuna çevrildi; `[tabindex="-1"]` odak çizgisi kapatıldı; `[role="switch"|"checkbox"|"radio"|"tab"|"slider"]` ve `[tabindex="0"]` kuralları eklendi.
    - `src/components/SettingsProTab.tsx`: `SettingsAccordionCard` başlık butonuna `rounded-2xl` eklendi.
    - `src/components/JobOverlay.tsx`: Mini ilerleme genişletme butonuna `rounded-xl` eklendi.
    - `src/components/PdfCanvasViewer.tsx`, `src/components/ExperimentalToolLauncher.tsx`, `src/components/MorphTerminalModal.tsx`: Şeffaf giriş kutularının dış kapsayıcılarına `focus-within:border-*` eklendi.
  - *6 Panelin `MorphTabBar` Geçişi (dar 361px mobilde `...` kesme giderildi):*
    - `src/components/VideoExtrasDrawer.tsx` (7 sütun → `MorphTabBar`)
    - `src/components/PdfAdvancedToolsPanel.tsx` (7 sütun → `MorphTabBar`)
    - `src/components/DownloaderExtrasDrawer.tsx` (5 sütun → `MorphTabBar`)
    - `src/components/DesignStudioModal.tsx` (4 sütun → `MorphTabBar`)
    - `src/components/MediaConvertersDrawer.tsx` (4 sütun → `MorphTabBar`)
    - `src/components/LibrarySmartDrawer.tsx` (3 sütun → `MorphTabBar`, çöp sayacı `badge` ile)
  - *Antigravity İçin Açık Tasarım Notu:* Kullanıcı `src/components/SystemGuideFaqPanel.tsx` (**Uygulama Rehberi & Sık Sorulan Sorular**) kartının mevcut görsel tasarımını, iç içe ağır kart yapısını ve uzun teknik madde listesini beğenmedi; Antigravity bu bileşeni daha şık, kompakt, okunaklı ve sade bir tasarımla baştan ele almalı. *(Antigravity tarafından `beta.2`/`beta.3` döngüsünde yenilendi.)*

### M. Ayarlar UX İyileştirmeleri, Uygulama İçi Onaylar & Kilit Dosyası Senkronu (`1.4.9-beta.4`)
- **Değişenler:**
  - `src/components/SettingsScreen.tsx`:
    - *İndirme Hız Limiti:* Alt satıra taşan 5 ayrı buton (`Sınırsız`, `512 KB/s`, `1 MB/s`, `2 MB/s`, `5 MB/s`) tek satırlık tam genişlikli bölmeli çubuğa (`role="radiogroup"`) dönüştürüldü.
    - *Yerel AI Modelleri Konumu:* `LocalAiModelsPanel` kartı `Ayarlar → Sistem` sekmesinden `Ayarlar → Stüdyo` sekmesine (`data-setting-id="studio-local-ai"`) taşındı ve *Diğer* #15 açıklaması güncellendi.
    - *Tarayıcı `window.confirm` Temizliği:* Depolama kategori temizleme ve "Ayarları Varsayılana Sıfırla" işlemlerindeki tarayıcı `window.confirm` çağrıları kaldırılarak mevcut Morph satır içi onay şeridi desenine geçirildi (`src/` genelinde `window.alert`/`confirm`/`prompt`: **0**).
  - `src/components/LocalAiModelsPanel.tsx`: Varsayılan `data-setting-id` değeri `studio-local-ai` olarak güncellendi.
  - `package-lock.json`: `npm install --package-lock-only --legacy-peer-deps` ile `package.json` (`1.4.9-beta.4`) sürümüne eşitlendi (`npm ci --legacy-peer-deps --dry-run` doğrulandı).

### N. Link İndirici Aşama Sırası, İlerleme Sıçraması ve yt-dlp Birleştirme Düzeltmeleri (`1.4.9-beta.7`)
- **Değişenler:**
  - `src/components/JobOverlay.tsx`: İndirme aşama sırası `linkDownloader.ts` `PHASE_ORDER` ile birebir hizalandı (`Hazırlık → Analiz → Aktarım → Birleştir / Sonlandır`); `isPostTransferStage` içinden `analyze` çıkarıldı; `computeActiveStagePct` sabit bantlar yerine `stageStartPct` bazlı akıcı hesaplamaya geçirildi.
  - `src/engine/linkDownloader.ts`: HLS, Muxed, DASH, NewPipe, Disk ve `yt-dlp` başlangıç oranları akış formüllerinin alt sınırıyla hizalandı (başlangıç sıçraması + donma kelepçesi kaldırıldı); `yt-dlp` için iki akışlı (`video → ses/eşlikçi → birleştirme → doğrulama/kaydetme`) `createYtDlpProgressState` / `advanceYtDlpProgressState` durum makinesi eklenip gerçek aşama metinlerinin gizlenmesi giderildi.
  - `src/App.tsx`: `handleRunLink` içinde yedek motora (`activeEngine`) geçişte ilerleme ve sayaçların eski motorda takılı kalmaması sağlandı.
  - `scripts/android-plugin/MorphEnginesPlugin.java`: `downloadWithYtDlp` içindeki eşlikçi ses/video indirme ve FFmpeg/MediaMuxer birleştirme çağrılarına canlı `ytdlpProgress` + bildirim geri çağrıları bağlandı (`Dosya doğrulanıyor…` / `Kaydediliyor…` dahil); mux sırasında kalan `"izleri analiz ediliyor"` / `"Zaman damgaları analiz ediliyor"` metinleri birleştirme fazına uyarlandı.
  - `tests/dl-phase-and-99-fix.test.mjs` & `package-lock.json`: Yeni davranış testleri eklendi (**151/151**); `package-lock.json` kök sürümü `1.4.9-beta.7` ile eşitlendi.

### O. Arka Plan İndirme Kuyruğu Kararlılığı ve Modernize Kuyruk Arayüzü (`1.4.9-beta.7`)
- **Değişenler:**
  - `src/engine/downloadQueueStore.ts`:
    - *Zarif Duraklatma:* Duraklatma artık aktif indirmeyi iptal etmeden bitmesini bekler ve sıradakileri durdurur; durdurma/iptal sonrası `attemptedIds` temizlenerek devam ettirme hatası giderildi.
    - *Öğe Bazlı İlerleme & İptal:* Paralel (`2×`/`3×`) modda `activeIds[0]` çakışmasına yol açan genel dinleyici kaldırılarak her kuyruk öğesine kendi `reportQueueItemEngineProgress` ve `registerQueueItemAbort` / `cancelQueueItem` hattı bağlandı (hem Web/PWA hem Android için).
    - *Otomatik Geçici Hata Tekrarı:* `isTransientQueueError` ile geçici ağ / 429 / 502-504 / zaman aşımı hatalarında geri sayımlı otomatik tekrar (en fazla 2 kez) eklendi; kalıcı 403/404/DRM hataları anında raporlanır.
    - *Özet & Yönetim:* `computeQueueSummary`, `retryQueueItem`, `clearCompletedQueueItems` ve `dismissQueueScheduleNotice` eklendi.
  - `src/App.tsx`: `handleRunLink` içinde `isQueueItem` için tembel `import('./engine/downloadQueueStore')` ile öğe bazlı canlı ilerleme ve iptal kaydı bağlandı.
  - `src/components/DownloadQueuePanel.tsx` & `src/components/LinkDownloaderPro.tsx`:
    - Tüm indirici sekmelerinde görünen canlı özet şeridi (`DownloadQueueBanner`: durum, tamamlanan/toplam, toplu hız, ilerleme çubuğu, duraklat/durdur/kuyruğa git) eklendi.
    - Modernize `DownloadQueuePanel`: durum filtreleri (`Tümü / Bekleyen / Aktif / Tamam / Hatalı`), zaman penceresi/şarj uyarı şeridi, satır içi temizleme onayı (`window.confirm` yok), öğe bazlı canlı ilerleme çubuğu, format geçişi (`MP4/MP3`), tekil iptal ve tekil/toplu tekrar deneme eklendi.
  - `tests/queue-stability-and-ux.test.mjs`: 5 yeni davranış testi eklendi.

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
| `docs/backups/2026-12-20-unified/` | Birleşik paket (Dalga 1 + PDF-11 + motorlar + UX/Studio) | `bash docs/backups/2026-12-20-unified/rollback.sh` |

