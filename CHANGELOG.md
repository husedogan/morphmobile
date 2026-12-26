# Sürüm Geçmişi

## [1.4.9-beta.37] - Pre-release

### Added & Fixed
- **Opt-In Offline PDF Core Download & Delete (`src/engine/morphPdfCoreBridge.ts`, `src/components/SettingsScreen.tsx`):** Added a **PDF Editing Core (Offline)** card inside Settings → Storage Overview so Web/PWA users can download (~7.5 MB) or delete the offline PDF core cache on demand (while Android APK displays built-in offline readiness), plus versioned asset URLs (`?v=1`) and transient-failure retry recovery with a 10 s cooldown + `online` listener reset.
- **Android Live Preview Performance, IME & Undo Polish (`src/components/PdfDirectEditModal.tsx`, `src/engine/pdfTextEdit.ts`):** Added reusable offscreen canvas with unmount cleanup, `renderTask.cancel()` / `loadingTask.destroy()` cleanup on rapid typing, adaptive typing debounce (`240 ms` / `500 ms` during Android IME composition) and draft resolution scaling, full IME `compositionstart`/`compositionend` guards on all 3 text inputs, undoable Eraser deletions across text/shapes/annotations/forms/stamps, consistent dirty-draft Undo guard, zero-flash initial tap & new-box overlay, and drag/ink gesture cleanup on tool/page switch.

## [1.4.9-beta.36] - Pre-release

### Fixed
- **PDF Undo / Revert Canvas Restoration (`src/components/PdfDirectEditModal.tsx`):** Fixed missing `canvas: off` parameter in `pdfjs-dist` v5 `page.render(...)` when restoring the original page after Undo/Cancel, and updated `commitEditNow` so reverting an edited text block back to its original text cleanly removes the stale edit and restores the page canvas.
- **Live WASM Typing Preview & Android WebView Loading (`src/components/PdfDirectEditModal.tsx`, `src/engine/morphPdfCoreBridge.ts`):** Rendered active text drafts directly into the surgical PDF canvas via Morph's Rust/WASM core (90 ms debounce) with transparent on-page `<textarea>` text to eliminate HTML font enlargement while typing, and switched WASM initialization to raw `ArrayBuffer` fetch for Android Capacitor WebView MIME resilience.

## [1.4.9-beta.35] - Pre-release

### Added
- **Morph Native Rust/WASM PDF Editing Core (`public/pdf-core/morph_pdf_core*`, `src/engine/morphPdfCoreBridge.ts`, `src/engine/pdfTextEdit.ts`, `src/components/PdfDirectEditModal.tsx`, `vite.config.ts`):** Added a lazy-loaded, offline-capable WebAssembly PDF editing core using a true COS Copy-on-Write object graph for both live surgical preview and final PDF saving—preserving original fonts, exact point sizes, Turkish glyphs, colored/gray cell fills, and table border lines with zero white boxes and zero initial preload overhead.

## [1.4.9-beta.34] - Pre-release

### Added & Fixed
- **Adobe-Style Live Surgical PDF Canvas (`src/components/PdfDirectEditModal.tsx`):** Eliminated opaque white background boxes during live PDF text editing and preview. Tapping a PDF text block now surgically erases only the old text operator from an in-memory PDF buffer and double-buffer re-renders the real page via `pdf.js` (leaving gray table fills, colored cells, and table border lines 100% intact), while committed edits render directly from the live PDF stream so the on-screen preview is 1:1 identical to the saved PDF. Scanned/OCR image pages retain automatic sampled-background fallback.

## [1.4.9-beta.33] - Pre-release

### Fixed
- **No Silent Font Auto-Shrink on Single-Line PDF Edits (`src/engine/pdfTextEdit.ts`, `tests/beta27-pdf-editor-bugs.test.mjs`):** Removed the silent `fitRatio` auto-shrink on single-line text replacements so lengthening a value (e.g. `7.010,1` → `7.010,199999`) stays on 1 line at the exact original PDF font size (`8.25pt`) instead of being crushed down to `5pt`.

## [1.4.9-beta.32] - Pre-release

### Fixed
- **PDF Table Border Preservation in Committed Preview (`src/components/PdfDirectEditModal.tsx`):** Separated the opaque background veil (strictly bounded to the original PDF word rect) from the transparent committed text overlay so longer replacement strings (e.g. `20%` → `20%%`) never paint white over adjacent table border lines.

## [1.4.9-beta.31] - Pre-release

### Fixed
- **PDF Preview & Fallback Font-Metric Parity (`src/components/PdfDirectEditModal.tsx`, `src/engine/pdfContentEdit.ts`, `src/engine/pdfTextEdit.ts`):** Added `computePreviewMetricScale` to scale browser preview fonts (`DejaVu Serif / Sans`) to match each PDF block's true original width (eliminating 30–40% inflation on compact invoice fonts such as `PlayfairDisplay`), matched exported fallback `DejaVu` font height to the original PDF font's `/CapHeight` descriptor when `!userModifiedFontSize`, and restored subtle visible outlines on selectable text blocks for mobile usability.

## [1.4.9-beta.30] - Pre-release

### Fixed
- **Android WebView `TEXT_AUTOSIZING` Font Boosting (`scripts/prepare-android.mjs`, `src/index.css`):** Disabled Chromium Android WebView's default `WebSettings.LayoutAlgorithm.TEXT_AUTOSIZING` by setting `WebSettings.LayoutAlgorithm.NORMAL` alongside `setMinimumFontSize(1)` / `setTextZoom(100)` and root `text-size-adjust: 100%`, preventing 1.7–2× font inflation on small invoice text overlays inside the native APK.
- **Serif Font Classification Parity (`src/engine/pdfContentEdit.ts`):** Added `PlayfairDisplay` and other common editorial/invoice serif families to `inspectPdfFontResource` so `probePdfBlockTrueStyle` no longer overrides serif invoice blocks with wider/taller `DejaVu Sans`.
- **Unclipped Long-Text PDF Overlay Preview (`src/components/PdfDirectEditModal.tsx`):** Switched committed and active single-line PDF overlays to `overflow-visible whitespace-nowrap` with `max-content` width bounded by the page right margin so replacing short text with a longer sentence stays completely visible on screen.

## [1.4.9-beta.29] - Pre-release

### Fixed
- **PDF Font-Size & Geometry Invariants (`src/engine/pdfTextEdit.ts`, `src/components/PdfDirectEditModal.tsx`, `tests/pdf-fontsize-invariants.test.mjs`):** Fixed font-size/style/color-only edits being skipped, prevented narrow-cell auto-fit from silently shrinking explicit user font-size changes, normalized `Tm` aspect ratios and rotated/non-uniform `CTM` page scaling (`actualPageScaleY`), wrapped unclosed top-level `cm` content streams in `q...Q` before surgical append, removed aggressive auto-zoom jumps (`100% → 200–275%`), fixed non-linear zoom container sizing, and replaced `<input type="number">` with decimal draft state (`fontSizeDraft`) so 2-digit font sizes never corrupt.
- **Comfortable Mobile PDF Text Editing (`src/components/PdfDirectEditModal.tsx`):** Added a readable, horizontally scrollable bottom text edit input box (with 1-tap clear button and live 2-way sync) right above the `fontSize / color / B / I / Apply` bar so tiny invoice cells (`8.3pt`) and long lines can be edited comfortably while keeping exact unscaled PDF preview on the page, and expanded active single-line textarea width proportionally to font/text growth up to page bounds.

## [1.4.9-beta.28] - Pre-release

### Fixed
- **Android WebView 2–3× Oversized PDF Overlay Text (`MainActivity.java`, `scripts/prepare-android.mjs`, `PdfDirectEditModal.tsx`, `pdfTextEdit.ts`):** Disabled Android WebView's default 8px minimum font floor and system font zoom via `setMinimumFontSize(1)`, `setMinimumLogicalFontSize(1)`, and `setTextZoom(100)`, rendered PDF text overlays in true unscaled PDF `pt` space wrapped with `transform: scale(scaleRatio)` (`transformOrigin: 'top left'`) for pixel-exact alignment across all devices, and lowered the minimum font clamp from `6pt` to `3pt`.
- **Mobile-First PDF Direct Editor UX (`PdfDirectEditModal.tsx`):** Replaced the wrapping 3–4 row top mode strip with a single-row horizontally scrollable rail that collapses while editing text, added smart auto-zoom (`175%–300%`) and `visualViewport`-aware recentering when tapping tiny invoice cells, raised max zoom to `400%`, and compacted the bottom formatting bar into a single sticky row with functional state updates.

## [1.4.9-beta.27] - Pre-release

### Fixed
- **BUG-01 Invoice Table Column Splitting (`pdfTextEdit.ts`):** Tightened horizontal run grouping gap from `1.45× fontSize` to `0.42× fontSize` so adjacent invoice columns (`KDV Matrahı`, `KDV Oranı`, `KDV Tutarı`) stay separate editable blocks instead of merging.
- **BUG-02 Single-Line Cell Fit & Overflow Prevention (`pdfTextEdit.ts`, `PdfDirectEditModal.tsx`):** Single-line edits without explicit `\n` now auto-scale font size to fit `boxW` instead of wrapping into stacked overlapping rows, and single-line preview/textarea elements clamp to cell height with `overflow-hidden whitespace-nowrap`.
- **BUG-03 / BUG-07 / BUG-08 Android WebView IME & Draft Safety (`PdfDirectEditModal.tsx`):** Switched `onChange`, color, bold, and italic updates to functional state setters; removed `height = '0px'` textarea reset for single-line cells; added `fontFamily`/`bold`/`italic` to sizing deps; prevented async style probes from overriding active user typing.
- **BUG-04 / BUG-05 Explicit Draft Semantics (`PdfDirectEditModal.tsx`):** Removed silent auto-commit on clicking another cell, switching tools, or changing pages; `totalPendingChanges` and `handleSave` strictly include committed edits only; `Undo` clears an active unsaved draft first.
- **BUG-06 Preview ↔ Export Font Parity (`src/fonts.css`, `PdfDirectEditModal.tsx`):** Added `@font-face` rules for all 10 bundled DejaVu Serif/Sans/Mono TTFs and mapped preview font families directly to them.
- **BUG-09 / BUG-10 / BUG-11 Font Flag & Serif Detection Fixes (`pdfProExtras.ts`, `pdfTextEdit.ts`):** Fixed `exactBold`/`exactItalic` metadata flags to reflect actual bundled axes and parsed CSS font fallback lists so `"Times New Roman, sans-serif"` stays `serif`.
- **BUG-12 / BUG-13 / BUG-14 / BUG-16 / BUG-18:** Displayed `certChainOk` status in `PdfAdvancedToolsPanel.tsx`; guarded `URL.createObjectURL` and logged delete errors in `libraryDb.ts`; fixed `onBlur` stale cookie closure in `LinkDownloaderPro.tsx`; skipped `Content-Length` on content-encoded relay responses and skipped non-HTTP URIs cleanly in `server.ts`.

## [1.4.9-beta.26] - Pre-release

### Added
- **Bundled Serif, Sans & Mono Unicode PDF Fonts (`public/fonts/DejaVu*.ttf`, `pdfProExtras.ts`, `pdfTextEdit.ts`):** Added lazy-loaded Turkish-complete (`ç,ğ,ı,İ,ö,ş,ü,₺`) `DejaVuSerif` (Regular/Bold/Italic/BoldItalic), `DejaVuSans` (Bold/Oblique/BoldOblique), and `DejaVuSansMono` (Regular/Bold) TTFs alongside existing `DejaVuSans.ttf`. PDF direct text editing now embeds the real matching family, weight, and slant instead of always falling back to sans-serif `DejaVuSans.ttf` with synthetic stroke/shear on Turkish invoice edits.
- **Broader Invoice Font Detection (`pdfTextEdit.ts`):** Expanded serif and monospace detection (`garamond`, `palatino`, `cambria`, `baskerville`, `minion`, `nimbusroman`, `roman`, `century`, `tinos`, `crimson`, `merriweather`, `lora`, `playfair`, `bookman`, `consolas`, `menlo`, `inconsolata`, `cousine`, `fixed`).
- **Pre-loaded fonts:** All new TTFs are lazily fetched on demand when editing PDFs (zero impact on initial bundle or `dist/index.html` preload).

## [1.4.9-beta.25] - Pre-release
- **PDF Doğrudan Metin Düzenleyici Kararlılık, Büyüteç ve Mobil Kalıp Düzeltmeleri (`PdfDirectEditModal.tsx`, `pdfTextEdit.ts`):**
  - 2.2x raster büyüteç tamamen imperative ref + tek `requestAnimationFrame` akışına taşındı (`loupe` React state'i ve `pointermove` re-render'ları kaldırıldı; modül sabitleri, nötr beyaz halka ve koşulsuz DOM baloncuğu).
  - Android WebView dokunmatikte yapışan `hover:ring-` ve silgi `ring-rose-500` sınıfları tamamen kaldırıldı; blok hover vurgusu yalnızca `@media (hover:hover) and (pointer:fine)` fareli cihazlarla sınırlandırıldı (aktif düzenleme textarea `ring-2 ring-[var(--accent)]` korundu).
  - Kaydedilen metin önizlemesi ve aktif düzenleme maskesi (veil) örneklenen sayfa arka planıyla tam opak hale getirildi (`opacity: 0.78` ve `whiteoutOnly` kısıtı kaldırıldı), eski/yeni metin çakışması giderildi.
  - Seçilen PDF kelimesinin kalıbından taşması ve büyümesi düzeltildi: mevcut PDF bloklarında kutu genişliği tam `activeEdit.rect.w` ile kilitlendi, yapay `16px` minimum yükseklik ve `cols` genişlemesi kaldırıldı, mobil font-boosting `text-size-adjust: none` ile kapatıldı, `stageWidthPx` zoom/sayfa değişimlerinde anlık senkronlandı ve probe punto sapmalarına üst/alt koruma eklendi.
  - Başka bloğa geçişte, araç/sayfa değişiminde ve kaydetme sırasında veri kaybı giderildi (`shouldKeepEdit`/`shouldKeepPdfTextEdit`, `commitEditNow`, `selectToolMode`, `changePage`, `effectiveTextEdits`).
  - `probePdfBlockTrueStyle` opsiyonel `preloadedDoc` önbelleği ve `getProbeDoc()` tek-parse önbelleği eklendi; `openBlockEditor` senkron ve anında açılacak şekilde güncellendi.
- **Antigravity Salt-Okunur Hata Denetimi Tam Düzeltme Paketi (10 Kritik, 16 Orta, 7 Düşük):**
  - **PDF İçerik & Metin Motoru (`pdfContentEdit.ts`, `pdfTextEdit.ts`):** `parseToUnicodeReverseMap` dizi biçimli `beginbfrange` çift okuma hatası giderildi; `MacRomanEncoding` ve `StandardEncoding` tabloları eklendi; satır içi devam run'larında `Td` ile X=0'a çökme koruması eklendi; `appendInvisibleTextLayer` `/CropBox` ve `/Rotate` uyumlu hale getirildi; paylaşılan Form XObject'lerde kopyala-yaz (copy-on-write) klonlama eklendi; PDF literal satır devamı (`\<CR/LF/CRLF>`), kontrol bayt kaçışları ve NBSP koruması düzeltildi.
  - **Dijital İmza & PDF/A-2b (`pdfDigitalSign.ts`):** `verifyPdfSignatures` katı zincir doğrulamasına geçirildi (self-signed/bilinmeyen kök sertifikalar `trustedRootPems` verilmedikçe `certChainOk: false` döner, sıralama `leaf -> intermediate -> root`); `embedPdfA2b` geçerli minimal sRGB ICC profiliyle `/OutputIntents` (`/S /GTS_PDFA1`) gömer; mevcut imzalı PDF'lerde artımlı güncelleme (incremental update + `/Prev`) ile önceki imzalar korunur; UTF-8/Latin-1 CN kod çözme güvenli fallback ile korundu.
  - **Sıkıştırma, Karartma, Açıklama, Yer İmi & Ekstralar (`pdfCompress.ts`, `pdfAnnotations.ts`, `pdfOutline.ts`, `pdfPostProcess.ts`, `pdfProExtras.ts`, `pdfOps.ts`):** `compressPdfBytes` CMYK/ICCBased/özel `/Decode` görselleri atlar, 1 kanallı `DeviceGray` JPEG'leri korur, büyüyen çıktıyı reddeder ve geçici `<canvas>` belleklerini serbest bırakır; tüm açıklama türleri için `/AP /N` görünüm akışları, Türkçe FreeText Unicode fontu (`/AcroForm /DR /Font`), bütün-açıklama normalize/PDF koordinat algılaması ve tek geçişli toplu uygulama eklendi; `burnRedactionsSafely` raster fallback olmadan fail-closed hata fırlatır; `removeBlankPdfPages` Flate sıkıştırılmış akışları çözer; `comparePdfTextPages` sıralı LCS farkı kullanır; `addBatesNumbers`/`addPdfHeaderFooter` `/CropBox` ve `/Rotate` uyumlu hale getirildi; `writePdfOutlines` yalnızca `/Dest` yazar ve temizlemede `/PageMode /UseOutlines` kaldırır; `readPdfOutlines` `/Dests` ve `/Names /Dests` adlandırılmış hedeflerini çözer; `addFormFields` Türkçe Unicode karakterleri korur; `unlockPdfWithPassword` ve `optimizeOrStripPdfBlob(strip)` `/Outlines`, `/AcroForm` ve `/EmbeddedFiles` yapılarını korur; Markdown PDF Blob oluşturma `new Uint8Array(saved)` ile güvenli hale getirildi.
  - **Sunucu, Android, Arşiv & Arayüz Yaşam Döngüsü (`server.ts`, `MorphEnginesPlugin.java`, `archiveExtras.ts`, `App.tsx`):** Boş ilk medya parçasında `reader.cancel()` çağrılır; HLS iptalinde `!res.headersSent` iken `res.end()` çağrılmaz; `launchApkInstaller` zaman aşımında bekleyen UI görevini iptal eder; bozuk şifresiz `.7z` veri hataları artık "parola korumalı" olarak yanlış raporlanmaz; `App.tsx` iç içe `requestAnimationFrame` temizliği ve kök `opacity` sıfırlaması eklendi.
- **Antigravity PDF Dışı Tüm Alanlar Hata Denetimi Tam Düzeltme Paketi (6 Kritik, 14 Orta, 9 Düşük):**
  - **Sunucu, Cobalt & Yönetici Güvenliği (`server.ts`, `morphEnginesBridge.ts`, `prefsBackup.ts`, `AdminPanel.tsx`):** `validateHlsPlaylistUris` iç içe HLS varyant oynatma listelerini özyinelemeli doğrular ve `tryServerHlsMux` tüm FFmpeg manifest/anahtar/segment isteklerini DNS-pinli yerel loopback vekilinden (`safeFetch`) geçirir; `/api/cobalt-proxy` çağrısına `getOwnApiHeaders()` (`X-Morph-Token`) eklendi; Yönetici Paneli dışa aktarımında 6 gizli anahtarın tamamı (`dlSiteHeaders`, `dlProxyUrl`, `dlPoToken` dahil) maskelenir ve geri yüklemede `'***'` yer tutucuları gerçek anahtarların üzerine yazılmaz.
  - **İndirici, Çerez Kasası, Kuyruk, WebIDM & Android Native (`downloadQueueStore.ts`, `linkMetadata.ts`, `cookieVault.ts`, `LinkDownloaderPro.tsx`, `WebIdmBrowserModal.tsx`, `linkDownloader.ts`, `MorphEnginesPlugin.java`):** Kuyruk kalıcılığında çerezler düz metin olarak `localStorage`'a yazılmaz; `cancelQueueItem` + `retryQueueItem` yarış koşulu çalışma jetonu/in-flight kilidiyle giderildi; sonraki aynadan gelen kalıcı (403/404/DRM) hatalarda gereksiz yeniden deneme durduruldu; çerez temizleme Android KeyStore/`localStorage`'a kalıcı yansıtılır; `cookiesForHost` `Secure` bayrağını ve RFC 6265 yol eşleşmesini zorunlu kılar; WebIDM `postMessage` dinleyicisi `ev.source` çerçeve doğrulaması yapar; Web HLS iptalleri yedek motorlara düşmez; ses çıkarma varsayılanı `strictOnFailure = true` oldu ve site kuralındaki `Origin`/`Cookie` başlıkları `/api/download-link` isteğine iletilir; Android `saveVaultSecret`/`loadVaultSecret`/`deleteVaultSecret` işlemleri arka plan `executor` iş parçacığına taşındı ve geçici hatalarda kayıtlı çerezler silinmez.
  - **Medya Stüdyoları & FFmpeg Bellek Güvenliği (`ffmpegOps.ts`, `VideoExtrasDrawer.tsx`, `MediaConvertersDrawer.tsx`, `audioProOps.ts`, `PreviewMonitor.tsx`, `videoMediaExtras.ts`, `imageEnhanceOps.ts`, `ImageDevelopPanel.tsx`, `VideoEditor.tsx`):** Bağımsız `new FFmpeg()` örnekleri kaldırılıp ortak `runQueuedWasmFfmpeg` kuyruğu ve `execFfmpegWithWatchdog` zaman aşımı korumasına birleştirildi; `PreviewMonitor` ve `ffmpegOps` renk filtresi önizleme/dışa aktarım eşleşmesi (`cold`, `film`, `retro`, `cinema`, `vintage`, `warm`, `bw`) tamamlandı; slayt planı ve `xfade` geçişli video oluşturma sahne sayısı ile toplam süresi eşitlendi; 2× büyütme yerinde 3 satırlık keskinleştirme tamponu, mobil piksel tavanı ve asenkron akışla bellek dostu hale getirildi; seslendirme `AudioContext.close()` `finally` bloğuna alındı ve kinetik altyazı yedek ID'si `hormozi_pop` olarak düzeltildi.
  - **Kitaplık, Ayarlar Yedeği, Belge Görüntüleyici, Arşiv & Şifreleme (`libraryDb.ts`, `duplicateFinder.ts`, `LibrarySmartDrawer.tsx`, `SettingsScreen.tsx`, `DocumentViewerModal.tsx`, `FileActionsModal.tsx`, `archiveOps.ts`, `processor.ts`, `fileCrypto.ts`, `docOfficeExtras.ts`):** 100 MB üstü web çıktıları IndexedDB'ye bozuk 0 baytlık kayıt olarak yazılmaz; kopya tarayıcı IDB ve disk dosyalarını tek havuzda tarayıp temizlemeyi Çöp Kutusu üzerinden yürütür ve kalıcı silmede native disk dosyasını da temizler; Çöp Kutusu listelemesi 200 öğelik aktif sınırdan ayrıldı, `purgeExpiredTrash(0)` 1 günden yeni çöpleri temizler ve görsel önizleme `blob:` URL'leri önbelleklenip iptal edilir; Ayarlar yedeği içe aktarmada `pipelines`, `libraryFolders`, `autoCategoryRules` ve `pinnedTools` için katı şema doğrulaması eklendi; Belge Görüntüleyici metin önizlemesi `file.slice(0, 200_000)` ile sınırlandı; `.morphlock` paketleme 200 MB toplam sınır + sıralı okuma ile korundu; RAR/7z girdileri `sanitizeArchiveEntryPath` ile yol geçişine karşı temizlendi; tekli ve çoklu `.morphlock` en az parola uzunluğu 4 karakterde eşitlendi.

## [1.4.9-beta.24] - Pre-release
- **PDF Direct Text Editing P3 Hardening & Interaction Polish (`pdfContentEdit.ts`, `PdfDirectEditModal.tsx`):**
  - Upgraded `probePageBlockStyle` to horizontal-advance weighted majority vote across mixed-style runs so lines with a short regular prefix and longer bold body inherit the dominant font style and fill color.
  - Hardened simple subset glyph coverage in `isByteCoveredInFont`: replaced the empty `/MissingWidth` branch with a strict guard and rejected unverifiable embedded subsets lacking `/Widths`, `/ToUnicode`, and `/CharSet` so safe fallback runs instead of risking `.notdef`.
  - Replaced all 6 ineffective dynamic `import('../engine/pdfTextEdit')` calls with static imports (eliminating Vite `INEFFECTIVE_DYNAMIC_IMPORT` build warnings) and combined simultaneous `reflowSkipped` + `partialWarning` save notices without dropping either message.
  - Removed permanent accent/red borders on committed PDF edits and eraser-mode items (hover-only subtle guidance, active textarea ring retained) and added a 2.2x live raster loupe magnifier bubble (`112px` circular lens with centered crosshair, edge clamping, and top-edge flip).
  - Removed 3 unreferenced Rubik comparison JPG files (~1.5 MB) from `src/assets/images/`.
- **Android APK Installer & WebView Resume Stability (`MorphEnginesPlugin.java`, `prepare-android.mjs`, `App.tsx`, `SettingsScreen.tsx`):**
  - Launched Android APK installer intents (`ACTION_VIEW` / `ACTION_INSTALL_PACKAGE`) on the UI thread via `activity.runOnUiThread(...)` and removed `FLAG_ACTIVITY_CLEAR_TOP` from `installIntent`.
  - Added `onResume()` and `onWindowFocusChanged(boolean hasFocus)` surface/insets refresh (`requestApplyInsets`, `WebView.invalidate`, `morphNativeResume`) in `MainActivity`, paired with native theme-token/compositor repaint recovery in `App.tsx` and keyed isolated category panels in `SettingsScreen.tsx` to prevent half-gray screen artifacts and stale Appearance color-swatch GPU tiles when dismissing the Android system installer.

## [1.4.9-beta.23] - Pre-release
- **PDF Direct Text Editing v2.3 Hardening (P1/P2/P3):**
  - Preserves original PDF bold/italic style from `/FontDescriptor` when `userModifiedStyle` is false, and probes true PDF font style & ink color when opening blocks in-place.
  - Stream-bound anchor selection ensures multi-stream / Form XObject edits use the anchor's own `/Resources`, CTM, and stream writeback.
  - Simple Type1/TrueType subset glyph coverage checks (`/FirstChar`, `/LastChar`, `/Widths`, `/CharSet`, subset `/ToUnicode`) prevent `.notdef` boxes; native `/Widths` and CID `/W` width measurement improves wrap accuracy.
  - Word-level partial `Tj`/`TJ` splitting with floating-point kerning, strict URL/hash-only `break-all` wrapping (zero mid-word prose breaks), full UTF-16BE `/ToUnicode` surrogate pair decoding, strict inline-image `/L` boundary enforcement, and strict single-line/unrotated/vector-safe reflow guards.
  - Bundled `DejaVu Sans` `@font-face` preview parity, auto-grow `overflow-visible` in-place editor, sampled-background active veil, local-date stamps, tighter multi-column extraction, full encrypted-PDF tool locking, and single-pass fallback save caching.
  - Normalized CRLF across test suite readers and upgraded `v2 #7–#8` + `v2.3 #11–#18` to real runtime tests.

## [1.4.9-beta.22] - Pre-release

### Improved
- **Real Content-Stream PDF Text Editing v2 (`pdfContentEdit.ts`, `pdfTextEdit.ts`):** Upgraded the content-stream scanner with full graphics & text state stack (`q/Q`, `cm`, `BT/ET`, `Tm/Td/TD/T*/TL`, `Tf/Tz/Tc/Tw/Ts/Tr`, `g/rg/k/cs/sc/scn`), safe inline-image (`BI..ID..EI`) skipping, recursive Form XObject (`/Subtype /Form` via `Do` with `/Matrix` and inherited `/Resources`, max depth 8 cycle guard) scanning & per-stream Flate rewriting, multi-run baseline/X-span removal with partial `TJ` splitting, and original PDF font resource encoding (`Type0`/`Identity-H` reverse `/ToUnicode` CMap + simple `/Encoding`/`/Differences`).
- **Typography, Exact Baseline Placement & Paragraph Reflow (`pdfTextEdit.ts`):** Added priority font selection (original PDF font -> family-matched Standard 14 Bold/Oblique variants for WinAnsi -> bundled `DejaVuSans.ttf` with PDF `2 Tr` fill+stroke bold and `Tm` shear italic, eliminating faux double-draw), exact `Tm` baseline/rotation/`Tz`/ink-color placement, single-column downstream paragraph reflow, strict no-opaque-cover-rectangle default policy with `fallbackEditIds`/`reflowedCount`, and encrypted PDF save blocking (`encryptedBlocked: true`).
- **In-Place Direct PDF Editor & Safety Guards (`PdfDirectEditModal.tsx`):** Replaced the bottom textarea drawer with an in-place transparent `<textarea>` directly on the PDF stage paired with a compact bottom formatting bar (size, color, bold, italic), transparent output-matched committed previews, persistent 3-option fallback warning dialog (`Yine de kaydet` / `Yedekleri atla` / `Vazgeç`), persistent encrypted-PDF banner with disabled save, and snapshot-based Undo restoring previous edits.
- **Form XObject & Inline-Image Vector Redaction (`pdfContentEdit.ts`, `pdfPostProcess.ts`):** Upgraded `redactTextInRects` to strip redacted text inside Form XObjects and on pages containing inline images without falling back to rasterization.

## [1.4.9-beta.21] - Pre-release

### Added
- **True Content-Stream Surgical PDF Text Editing (`pdfContentEdit.ts`, `pdfTextEdit.ts`, `PdfDirectEditModal.tsx`):** Added PDF content-stream tokenization and graphics/text-state (`q/Q/cm`, `BT/ET`, `Tm/Td/TD/T*/TL/Tf/Tz`) surgical removal of `Tj`/`TJ`/`'`/`"` text operators (preserving `'`/`"` line feeds via `T*`) with automatic visual-overlay fallback for Form XObjects, inline images, or encrypted streams, plus background-sampled `whiteout`.
- **Vector-First Safe Redaction (`pdfPostProcess.ts`, `PdfCanvasViewer.tsx`):** Upgraded `burnRedactionsSafely` with `mode?: 'vector' | 'raster'` so redactions strip underlying text operators directly while keeping the rest of the page vector-crisp, with automatic per-page raster fallback on unsupported streams and a Vector/Raster toggle in the viewer.
- **Native PDF Annotation Layer (`/Annots`) (`pdfAnnotations.ts`, `PdfDirectEditModal.tsx`):** Added native Acrobat/Chrome-compatible `Highlight`, `Underline`, `StrikeOut`, sticky note (`/Text`), `FreeText`, and `Ink` annotations with listing and deletion inside the Direct PDF Editor.
- **Cryptographic PDF Signature Verification (`pdfDigitalSign.ts`, `PdfAdvancedToolsPanel.tsx`):** Added `verifyPdfSignatures()` to inspect `/AcroForm /Fields` `/FT /Sig`, recompute `/ByteRange` digests, verify PKCS#7/CMS RSA signatures and X.509 expiry, and display integrity cards in the Sign tab.
- **Searchable Invisible OCR Text Layer (`pdfContentEdit.ts`, `PdfDirectEditModal.tsx`):** Added `appendInvisibleTextLayer()` (`3 Tr` invisible text mode + bundled Unicode TTF subset) and a "Save as Searchable PDF" option after running OCR.
- **Hierarchical Bookmarks / Outlines (TOC) Editor (`pdfOutline.ts`, `PdfAdvancedToolsPanel.tsx`):** Added `readPdfOutlines()`, `writePdfOutlines()`, and `generateAutoOutlinesFromPages()` with a dedicated Outline tab for tree editing and auto-TOC generation.
- **Interactive PDF Form Field Creation (`pdfProExtras.ts`, `PdfDirectEditModal.tsx`):** Added `addFormFields()` for placing collision-safe `TextField`, `CheckBox`, and `Dropdown` widgets directly onto PDF pages.
- **Real PDF Shrink / Image Recompression (`pdfCompress.ts`, `pdfOps.ts`, `PdfAdvancedToolsPanel.tsx`):** Added `compressPdfBytes()` to downscale and JPEG-recompress embedded opaque XObject images while preserving vector text and `SMask`/`Mask` transparency, wired into both `optimizeOrStripPdfBlob(..., {mode: 'shrink'})` and the new Shrink tab.

## [1.4.9-beta.20] - Pre-release

### Fixed
- **Strict `7z-wasm` Exit-Code & Encrypted-Header Handling (`archiveExtras.ts`):** Checked `mod.callMain()` return codes in `listSevenZipEntries()`, `extractSevenZipArchive()`, and `createSevenZipArchive()` so corrupt `.7z` files fail cleanly instead of reporting `0` entries, and translated raw numeric Emscripten C++ exceptions (e.g., encrypted `-mhe=on` headers) into clear password-protected/unreadable errors.
- **Server Stream Backpressure & Bounded Response Handling (`server.ts`):** Added `drain`-aware backpressure to `streamValidatedMedia` and `tryServerHlsMux`, switched `serverHttpFetcher.postJson` from unbounded `r.text()` to `readTextWithLimit(r)`, and cancelled unread upstream response bodies on early non-media/error rejections.

## [1.4.9-beta.19] - Pre-release

### Improved
- **Streaming O(1) `.7z` Header Parser (`archiveExtras.ts`):** Replaced buffered `stdoutLines` array accumulation in `listSevenZipEntries()` with an inline streaming line parser that short-circuits once `MAX_ARCHIVE_ENTRIES` is reached and caps `stderrLines` at 32 entries.
- **Code Deduplication & Cleanup (`FileActionsModal.tsx`, `AdminPanel.tsx`, `prefsBackup.ts`):** Removed the duplicate local RFC 1321 MD5 implementation in favor of the shared `computeMd5Hex()` export from `downloadIntegrity.ts`, removed the unused `DownloadShieldKey` import in `AdminPanel.tsx`, and removed the redundant `expJobDetailLevel` validation block in `prefsBackup.ts`.

## [1.4.9-beta.18] - Pre-release

### Fixed
- **Memory-Safe `.7z` & `.tar.gz` Archive Inspection (`archiveExtras.ts`, `fileInspector.ts`):** Added header-only `listSevenZipEntries()` (`7z l -slt`) so inspecting `.7z` archives never extracts file payloads into RAM, and enforced strict 8 MB compressed / 24 MB decompressed ceilings on `.tgz`/`.tar.gz` inspection with clean fast-summary fallback.
- **Masked Proxy URL & PO Token Toggle (`SettingsScreen.tsx`):** Masked `dlProxyUrl` by default (`type="password"`) to protect embedded `user:pass@` credentials on screen, added show/hide eye buttons for both `dlProxyUrl` and `dlPoToken`, and automatically re-masked both inputs when locking the `Diğer` section.
- **Motion Tracking Priority Branch Cleanup (`videoTimelineEngine.ts`):** Simplified the redundant conditional inside the `shape_first` branch of `resolveMotionTrackTargetLayer()`.

## [1.4.9-beta.17] - Pre-release

### Added
- **Downloader Advanced & Motion Track Priority in `Ayarlar → Deneysel → Diğer` (`SettingsScreen.tsx`, `models.ts`, `libraryDb.ts`, `prefsBackup.ts`):** Added Slot 21 for manual `dlPoToken`, `dlProxyUrl`, and `dlForceH264` controls and Slot 22 for choosing consistent Motion Tracking Target Priority (`PiP Öncelikli` vs `Şekil Öncelikli`).

### Fixed
- **Motion Tracking Layer Target Consistency (`videoTimelineEngine.ts`, `VideoEditor.tsx`):** Unified `targetLayerLabel` and `onApplyMotionTrackToLayer` behind a single shared `resolveMotionTrackTargetLayer()` helper so displayed label and applied target never diverge.
- **Multi-Format Archive Inspection (`fileInspector.ts`, `archiveExtras.ts`):** Extended `inspectPickedFile` archive inspection beyond `.zip` to support `.tar`, `.tar.gz`/`.tgz`, `.gz`, `.rar` (header-only via `listRarEntries`), and `.7z` with explicit fallback labels.
- **Boomerang & Video→GIF/WebP Cap Disclosure (`ffmpegOps.ts`, `ToolFlow.tsx`):** Surfaced exact trim duration and muted state in output filenames (`-boomerang-<N>s-muted.mp4`, `-<N>s.gif`, `-<N>s.webp`), Quick Convert banners, and completion notices.
- **Live Audio Preview `targetLufs` & `autoDucking` (`AudioProStudio.tsx`):** Wired peak-safe `lufsGain` makeup and a 60fps `duckAnalyser` + `duckGain` envelope follower into the live Web Audio preview graph aligned with offline DSP export.

## [1.4.9-beta.16] - Pre-release

### Fixed
- **Slideshow Ken Burns FFmpeg Timing (`VideoExtrasDrawer.tsx`):** Removed `-loop 1 -t` from slideshow inputs so `zoompan` generates exact `framesPerSlide` output per photo instead of squaring frame count, normalized zoom expressions by `framesPerSlide`, and disabled plan export until photos are selected.
- **PDF Batch OCR Cache Isolation (`PdfDirectEditModal.tsx`):** Cleared `ocrBlocksByPageRef` whenever the loaded PDF document, bytes, or file name changes so cached OCR blocks never bleed between different PDFs.
- **Android EXIF Metadata Strip Disk Sync (`libraryDb.ts`, `LibrarySmartDrawer.tsx`):** Overwrote stripped Android images back onto disk via `writeBlobToNativeChunked` and cleared stale `nativeUri`/`nativePath`/`nativeDirectory` references in IndexedDB whenever disk overwrite is unavailable or fails.
- **Android Native `tokenRefresh` & `integrityGuard` Edge Cases (`morphEnginesBridge.ts`, `linkDownloader.ts`, `MorphEnginesPlugin.java`):** Extended 401/403 one-shot merged cookie refresh across multi-connection `downloadUrlToDisk`, HLS (`downloadHlsToMp4`), and DASH (`downloadDashToMp4`), and excluded `.txt`/`.xml` downloads from `integrityGuard` HTML error-page rejection.
- **`.morphlock` MLK2 Filename Hardening & Deduplication (`fileCrypto.ts`):** Stripped `:` and Windows-invalid characters in `sanitizeVaultEntryName` and deduplicated colliding flattened archive entry names (`a_b.txt`, `a_b (2).txt`) during decryption.
- **Native FFmpeg Fallback Diagnostics & Lockfile Sync (`MediaConvertersDrawer.tsx`, `package-lock.json`):** Logged `console.warn` when native FFmpeg falls back to WASM in Custom FFmpeg and 2-pass LUFS modes, and synced `package-lock.json` versions with `package.json`.

## [1.4.9-beta.15] - Pre-release

### Fixed
- **`.morphlock` MLK2 Multi-File Vault Decryption (`fileCrypto.ts`, `processor.ts`):** Added `MLK2` container detection and `unpackMultiFileMorphLock()` wiring alongside legacy `MRPHL01` support with path-traversal sanitization so capsules created from File Actions decrypt cleanly back to all original files.
- **Android Native Sniffer Privacy & Ranking (`morphEnginesBridge.ts`, `LinkDownloaderPro.tsx`, `WebIdmBrowserModal.tsx`, `MorphEnginesPlugin.java`):** Wired `allowlist`, `ephemeral` WebView cookie wipe, real `blockedCount` tracker counter, native toolbar bookmarks picker, `dualCookies`, and `smartRanker` into Android `openMediaSnifferBrowser`, and clarified Web/PWA iframe sandbox boundaries in the privacy drawer.
- **Android Native Downloader Integrity, Token Refresh & Resilient Flags (`MorphEnginesPlugin.java`):** Enforced `integrityGuard` across `downloadUrlToDisk`, `downloadWithYtDlp`, and `downloadHlsToMp4`; added 401/403 `tokenRefresh` cookie retry in `downloadUrlToDisk`; gated `manifestCache` across HLS/DASH/sniffer; wired `hlsFmp4Aes` enforcement in `parseHlsMediaPlaylist`; and enabled `autoNetworkResume` reconnect waiting in HLS and DASH downloads.
- **Video Extras Action Workflows (`VideoExtrasDrawer.tsx`):** Added real actions to **Beats** (copy points, download JSON, copy ducking filter), **Reframe** (video picker, copy filter, native/WASM FFmpeg render & export), and **Slideshow** (multi-photo picker, JSON plan export, native/WASM FFmpeg Ken Burns MP4 render).
- **Android Native FFmpeg Acceleration (`MediaConvertersDrawer.tsx`, `ffmpegOps.ts`):** Routed Custom FFmpeg and 2-pass LUFS audio normalization through `runNativeFfmpeg()` on Android with WASM fallback, and switched `video_speed` / `video_reverse` audio probing to lightweight metadata probing (`probeVideoHasAudioLite`) when native FFmpeg is available.
- **Stylized QR SVG Export, PDF Batch OCR Cache & Native EXIF Audit (`qrStylizer.ts`, `QrStudioModal.tsx`, `PdfDirectEditModal.tsx`, `LibrarySmartDrawer.tsx`):** Added `renderStylizedQrSvg()` matching module shapes, circular eyes, and gradients; cached per-page OCR blocks during Batch OCR so switching pages retains recognized text; and hydrated Android disk-backed images via `Capacitor.convertFileSrc()` in EXIF privacy audit and batch metadata strip.
- **Settings Consistency & Backup Enum Guard (`models.ts`, `libraryDb.ts`, `prefsBackup.ts`, `SettingsProTab.tsx`, `ToolFlow.tsx`, `VideoEditor.tsx`, `App.tsx`):** Added missing `exp*` aliases to `DEFAULT_PREFS`, strictly validated `timelineWaveformStyle` on backup import, unified `'bars'` as the fallback default everywhere, and synced `VideoEditor` MediaCodec toggle and `jobDetailLevel` mirror with `App.tsx`.

## [1.4.9-beta.14] - Pre-release

### Added
- **9 Signature Pastel-Neon Audio Waveform Styles (`models.ts`, `TimelineWaveformSvg.tsx`, `SettingsProTab.tsx`, `MultiTrackTimeline.tsx`):** Replaced **Spektrum** and **Blok** with **Nabız** (peach-coral synth pulse with echo) and **Kristal** (iridescent liquid-glass ribbon), added **İpek** (animated twin mint-periwinkle silk ribbons), **Sis** (depth-layered pastel rose-lilac cloud hills), and **Hale** (symmetrical ice-aqua aura + horizon beam), keeping **Çubuk**, **Tepe**, **Ayna**, and animated **Aurora** (last) in a clean 3×3 picker.
- **Instant Progressive MP4 Waveform Extraction (`audioEngine.ts`, `VideoEditor.tsx`):** Added an ultra-fast MP4/MOV `moov/stsz` audio energy pre-pass (~15–30ms even for 5+ min / 250MB+ videos) paired with zero-copy 8 kHz mono `OfflineAudioContext` PCM RMS refinement.
- **Empty-Link Quality Row Mode (`models.ts`, `libraryDb.ts`, `prefsBackup.ts`, `SettingsScreen.tsx`, `LinkDownloaderPro.tsx`):** Added an experimental selector under **Ayarlar → Deneysel → Diğer** to choose between `Değiştir >` (default), minimal chevron, `Varsayılan >`, or hide-until-link.

### Fixed
- **Settings Persistence Across Updates & Restarts (`libraryDb.ts`, `prefsBackup.ts`, `SettingsProTab.tsx`, `SettingsScreen.tsx`, `ToolFlow.tsx`):** Synchronized canonical and `exp*` preference aliases during save, load, and backup restore so Waveform Style, Audio Track Layout, Smart Inspector Preview, Job Overlay mode/detail, and Downloader Engine Glow never reset after restarts or app updates.

### Improved
- **Video Compress Estimate Card & Smooth Scroll-Peek Hint (`ToolFlow.tsx`):** Stacked `Mevcut boyut` and `Tahmini çıktı` cleanly without footer clutter, and added a gentle periodic sine-eased horizontal scroll hint on overflowing option rails.
- **Downloader & Backup Button Polish (`LinkDownloaderPro.tsx`, `SettingsScreen.tsx`):** Removed the redundant `(Önerilen: ...)` header suffix when another engine is active, and visually separated `Sıfırla` from `İndir`/`Yükle` across crimson/rose themes.

## [1.4.9-beta.13] - Pre-release

### Added (Grup A — Filtered Master Plan, 12 Upgrades)
- **D-08 Library Full-Text, Tag & Folder Search (`globalSearch.ts`, `GlobalSearchOverlay.tsx`, `LibraryScreen.tsx`):** Turkish-normalized search now indexes tags, folder names, tool names, and notes/summaries with match-via badges.
- **U-02 Suspicious Link, QR & File Security Shield (`fileInspector.ts`, `QrStudioModal.tsx`, `FileActionsModal.tsx`):** Flags Punycode (`xn--`), homograph/dangerous URI schemes (`javascript:`, `intent://`, etc.), double extensions (`.pdf.exe`), and MIME mismatches.
- **V-01 Artistic/Parametric QR & Printable Wi-Fi Guest Card (`qrStylizer.ts`, `QrStudioModal.tsx`):** Square/Rounded/Dots module styles, circular eyes, gradient colors, and 1-tap printable Wi-Fi guest card PNG export.
- **D-04 Stream HTTP Inspector & Sanitized cURL Export (`WebIdmBrowserModal.tsx`):** Collapsible Headers/cURL panel per stream with secret redaction, editable Referer re-probe, and 1-tap copy.
- **D-10 Sniffer Allowlist, Blocked Counter & Ephemeral Cookies (`WebIdmBrowserModal.tsx`):** Persisted domain allowlist, live blocked tracker count, and optional session cookie wipe on close.
- **P-03 Smart PDF Classifier (`pdfProExtras.ts`, `PdfAndArchiveProModal.tsx`):** Classifies PDFs as Text, Scanned (OCR recommended), or Hybrid.
- **P-10 OCR Margin Exclusion Zones & Multi-Page Progress (`pdfTextEdit.ts`, `PdfDirectEditModal.tsx`):** Exclude running headers/footers (`Off / 8% / 12%`) with live `Page X / Y` batch OCR progress.
- **P-11 Pure-JS `.tar` / `.tar.gz` / `.tgz` / `.gz` Archives (`archiveExtras.ts`, `PdfAndArchiveProModal.tsx`):** Zero-dependency USTAR parser + Web `CompressionStream`/`DecompressionStream` with zip-slip guard.
- **U-03 Deep Metadata Inspector & Lossless JPEG Stripper (`exifReader.ts`, `LibrarySmartDrawer.tsx`):** Detects EXIF/GPS/XMP/IPTC/C2PA/AI prompts and strips JPEG APP/COM markers losslessly without re-encoding pixels.
- **V-03 Dual-Subtitle Merger (SRT/ASS) & Timing/CPS Audit (`subtitleToolkit.ts`, `MediaConvertersDrawer.tsx`):** Merges two SRT/VTT files into dual-line SRT or styled ASS, repairs overlaps, and flags >20 CPS cues.
- **V-04 Phone/Browser Mockup & EXIF Camera Strip Frame (`imaging.ts`, `ToolFlow.tsx`):** Added Phone, Browser, and EXIF Strip frame styles alongside Classic in `FRAME`.
- **V-06 OCR Adaptive Pre-Processing (`imaging.ts`, `processor.ts`, `ToolFlow.tsx`):** Added optional Otsu binarization toggle (`ocrPreprocess`) for shadowed/low-contrast document photos.

## [1.4.9-beta.12] - Pre-release

### Added (GitHub 50-Page Benchmark — Top 10 Quick Wins)
- **M-01 Target-MB Video Compressor (`ffmpegOps.ts`, `ToolFlow.tsx`):** Added `computeTargetMbVideoPlan` and preset/custom MB targets (`10 MB Discord`, `16 MB WhatsApp`, `25 MB`, custom) with automatic VBV bitrate budgeting and resolution downscaling.
- **M-07 Long-Screenshot Stitcher (`imaging.ts`, `models.ts`, `processor.ts`, `ToolFlow.tsx`):** Added `STITCH_IMAGES` tool for seamless vertical/horizontal joining of multiple screenshots without cropping (8192px/48MP mobile-safe canvas cap).
- **M-09 Video → Animated WebP & 4×4 Storyboard (`ffmpegOps.ts`, `MediaConvertersDrawer.tsx`):** Added animated WebP sticker/loop export (`libwebp`, 8s/12fps cap) and 4×4 contact-sheet storyboard generator (`video_storyboard`).
- **M-11 1-Tap WhatsApp / Mobile Compatibility Fixer (`ffmpegOps.ts`, `MediaConvertersDrawer.tsx`):** Added `video_compat_fix` (`H.264 High@4.0 yuv420p CFR + AAC + faststart`) for universally playable mobile videos.
- **P-02 Universal Doc/PDF → Clean Markdown (`officeOps.ts`, `DocumentViewerModal.tsx`, `PdfAndArchiveProModal.tsx`):** Export PDF, DOCX, XLSX, PPTX, HTML, CSV, and TXT to structured GFM Markdown (`.md`).
- **P-04 PDF Target-MB Splitter & Blank-Page Remover (`pdfOps.ts`, `pdfPostProcess.ts`, `PdfAndArchiveProModal.tsx`):** Split PDFs into `< 2/5/10 MB` chunks and automatically detect/remove blank scan pages.
- **P-05 PDF Auto-Crop Whitespace & Uniform A4/Letter (`pdfPostProcess.ts`, `PdfAdvancedToolsPanel.tsx`):** Trim white scan margins automatically and normalize mixed-size pages to uniform A4 or Letter.
- **D-01 Download Checksum Verifier (`downloadIntegrity.ts`, `LinkDownloaderPro.tsx`):** Auto-detect MD5/SHA-256/SHA-512 and verify downloaded files against expected hashes.
- **D-05 Multi-Image Gallery / Carousel Batch Picker (`LinkDownloaderPro.tsx`):** Wired `extractCarouselMediaItems` with selectable image grid, batch Add-to-Queue, and ZIP + `caption.txt` export (lazy `jszip`).
- **D-07 Library Batch EXIF/GPS Privacy Audit & 1-Tap Stripper (`LibrarySmartDrawer.tsx`, `libraryDb.ts`):** Scan Library images for EXIF/GPS metadata and strip all metadata in one tap while preserving tags/folders/stars.

## [1.4.9-beta.11] - Pre-release

### Added
- **GIF → MP4 & WEBM Conversion (`models.ts`, `ToolFlow.tsx`, `ffmpegOps.ts`):** Selecting `.gif` files now surfaces `MP4` (first in smart wheel) and `WEBM` targets, routing through local FFmpeg `video_convert` with `-an`, `yuv420p`, and even-dimension scaling.
- **Video Compress Resolution + Size Estimate & 11 Tool Info Strips (`ToolFlow.tsx`):**
  - Added Resolution selector (`Orijinal / 720p / 480p`) plus CRF/codec/estimated output size card to `Video Sıkıştır`.
  - Added concise TR/EN info & constraint/estimate cards across 11 under-explained tool screens (Video Convert, Video→GIF 5s/10fps/400px cap, Audio Convert/Extract bitrates & lossless size warning, Video Snapshots, Audio Speed/Channels/Normalize `-14 LUFS`, Video Reverse/Boomerang caps, PDF Compress/Optimize, GIF Make duration, PDF→Images PNG quality hide + `px` units, Image Edit output `W×H`, and one-tap tools).
- **Duplicate Download Warning & Recommended Engine Header Tag (`LinkDownloaderPro.tsx`):**
  - Shows a compact "Bu bağlantı daha önce indirildi" notice for previously completed URLs and an inline `Yine de İndir / İptal` confirmation (zero `window.confirm`).
  - Displays `· Önerilen` / `(Önerilen: ...)` in the engine header row without altering the 4 engine buttons.

### Fixed
- **Calm Finalize Transition (`JobOverlay.tsx`):** Eliminated the 1-second 98% sub-stage bar pop-in and jumpy percentage during `Sonlandır`, replacing it with a smooth `Kaydediliyor…` / `Saving…` indicator and 300ms color transitions.
- **Ghost Partial Downloads (`MorphEnginesPlugin.java`, `linkDownloader.ts`):** Fatal/0-byte `builtin` download failures now delete their `.morphpart` + `.json` files immediately, `listPartialDownloads` hides 0-byte sparse pre-allocations, and successful fallback downloads clean up stale `builtin` partials for the same URL.
- **Clean `(2)` / `(3)` Filename Deduplication (`MorphEnginesPlugin.java`, `linkDownloader.ts`):** Replaced single-pass timestamp collisions and silent `Filesystem.downloadFile` / `.mp3` overwrites with bounded `(2)`, `(3)` unique naming.

## [1.4.9-beta.10] - Pre-release

### Changed
- **3-Step Dynamic Download Pipeline (`JobOverlay.tsx`):**
  - Simplified the download stepper from 4 steps to 3 dynamic steps (`Hazırlık → Aktarım → [Analiz / Birleştir / Sonlandır]`) with zero `px`/layout changes.
  - Step 3 dynamically morphs its icon, label, and accent color across `Analiz` (amber, when real post-transfer `TS_PTS_SCAN` runs), `Birleştir` (cyan, `BMFF_MUX_IO` / `TS_REMUX_IO`), and `Sonlandır` (emerald, `FINAL_COMMIT`), eliminating skipped `Analiz` steps on WebM/HLS/`yt-dlp` downloads.
  - Early pre-transfer `analyze` (`progress < 0.25`) maps cleanly to `Hazırlık` (`prep`) instead of jumping to Step 3 or showing `Aktarım bitti`.
  - Added continuous `pipeStartPct → 1.0` progress and `pipeStartAt` ETA tracking across Step 3 so `Analiz → Birleştir → Sonlandır` never rewinds percentage.

## [1.4.9-beta.9] - Pre-release

### Fixed
- **Sniffer / WebView HLS Priority (`linkDownloader.ts`):** Browser-captured session cookies (`skipHtmlSniff: true`) no longer trigger `requiresYtDlpPro` and hijack `builtin` Native HLS into `yt-dlp` first; Native HLS (`12 MB/s` parallel segments) runs primary and `yt-dlp` remains strictly as fallback, eliminating duplicate downloads.
- **Post-Transfer Speed Readout (`JobOverlay.tsx`):** During `Analiz`, `Birleştirme`, and `Sonlandırma` phases, the Speed tile displays `Aktarım bitti` / `Transfer done` instead of freezing the stale download speed.
- **4-Step Bar Preserved:** Kept the 4-step `Hazırlık → Aktarım → Analiz → Birleştir / Sonlandır` layout intact per user preference.

## [1.4.9-beta.8] - Pre-release

### Fixed
- **Link Downloader Real Step Order (`Hazırlık → Aktarım → Analiz → Birleştir / Sonlandır`):**
  - Restored the authentic post-transfer `Analiz` stage order in `JobOverlay.tsx` and aligned `PHASE_ORDER` (`resolving → downloading → analyzing → merging → finalizing`) in `linkDownloader.ts` so `Analiz` reflects real pre-mux track/timestamp analysis (`MP4 izleri analiz ediliyor…` / `Zaman damgaları analiz ediliyor…`) instead of flashing briefly at startup.
  - Startup/probe lines (`başlatılıyor`, `hazırlanıyor`, `çözümleniyor`, 0% init events) now remain in `Hazırlık` (`resolving`) until real transfer bytes start, eliminating premature `Aktarım` stalls and backward step bounces.
  - Preserved all `%99` finalization & hang fixes (HLS 2s checkpoint release wait, `yt-dlp` companion audio/mux callbacks, DASH 99% verification).
- **Auto Engine Selection & Honest Video Quality Choices (`LinkDownloaderPro.tsx`, `linkMetadata.ts`):**
  - Automatically switches `downloadEngine` to the recommended engine for each new valid URL while respecting manual per-URL engine pins.
  - Prevents fake `4K / 2K / 1080p60` options on lower-resolution videos: probed `videoFormats` are strictly sorted descending and deduplicated, unprobed fallback uses honest `En İyi (Mevcut)` (`best`) + `1080p–360p`, and `resolveBestFitVideoQuality` automatically caps to the highest real resolution.
- **Background Download Queue Polish (`DownloadQueuePanel.tsx`, `downloadQueueStore.ts`):**
  - Disabled "Start Queue" when only failed (`error`) items are selected, and included selected failed items in the aggregate percentage denominator (`computeQueueSummary`).

## [1.4.9-beta.7] - Pre-release

### Fixed
- **Link Downloader DASH 99% Finalization & Guard Consistency (Codex + OpenCode verification closure):**
  - Added `dosya doğrulanıyor` to `finalizing` regex in `linkDownloader.ts` and `JobOverlay.tsx` so 99% DASH verification stays on `Sonlandırma` instead of bouncing to `Aktarım` (`83f "Ses dosyası kontrol ediliyor…"` remains non-finalizing).
  - Applied `preventBackwardPhase` to both the Native DASH (`downloadDashToMp4`) and generic NewPipe (`downloadWithNewPipe`) listeners for consistency across all engines.
  - Removed redundant double `sanitizeEngineErrorMessage` calls when building multi-engine `finalError`.
- **Tests:** Added behavioral unit tests for `inferPhaseFromLine`, `preventBackwardPhase` (including `offline_wait`/`rate_limited` exceptions), and partial `wheelConfig` backup merge.
- **Rollback safety:** `v1.4.9-beta.5` (`652018e`) remains tagged and untouched; `docs/backups/2026-12-21-dl-phase-fix/rollback.sh` reverts Link Downloader phase changes in one command.

## [1.4.9-beta.6] - Pre-release

### Fixed
- **Link Downloader Phase & 99% Finalization (`linkDownloader.ts`, `JobOverlay.tsx`, `MorphEnginesPlugin.java`):**
  - Prioritized `finalizing > merging > analyzing` in both `inferPhaseFromLine` and `JobOverlay` so merge/mux steps are never mislabeled as `Analiz`.
  - Updated native merge status lines from `"MP4/WebM izleri analiz ediliyor…"` to `"MP4/WebM video ve ses birleştiriliyor…"`.
  - Added `preventBackwardPhase()` guard across HLS, Muxed, and `yt-dlp` listeners so stray status lines cannot bounce progress backwards to `resolving`/`analyzing` once downloading/merging has started.
  - Added a bounded 2s wait for previous HLS checkpoint release (`activeHlsStageKeys`) on Pause→Resume, plus explicit `cancelFlag` checks and `"Ses dosyası doğrulanıyor…"` / `"Dosya doğrulanıyor…"` / `"Kaydediliyor…"` sub-step updates at 83–99%.
  - Backup & rollback script saved under `docs/backups/2026-12-21-dl-phase-fix/`.
- **Included from `main` since `v1.4.9-beta.5` tag (`652018e`):**
  - `set01` (`a8065b4`): Unified `src/engine/prefsBackup.ts` validator, `dlProxyUrl`/`dlPoToken` masking, starred Trash protection, dynamic `downloadQueueStore` consumption + normalized URL dedupe, lazy `App.tsx` import.
  - Round 11 (`8db9bd7`): Resolved `F-83`–`F-89` & `F-91` and renamed visible `'Görsel Pro'` / `'Image Pro'` label to `'Görsel Stüdyosu'` / `'Image Studio'`.

## [1.4.9-beta.5] - Pre-release

### Fixed
- **P0 (4/4 — Critical Security & Crashes):**
  - `server.ts`: Added `Content-Security-Policy: sandbox allow-scripts allow-forms allow-popups allow-presentation` (without `allow-same-origin`) on `/api/idm-proxy` HTML responses (`S1-01`).
  - `server.ts`: Removed `file` and `httpproxy` from `ffmpeg -protocol_whitelist` (`http,https,tcp,tls,crypto`), added `-follow_redirects 0`, and pre-validated HLS playlist/key URIs via `assertSafeUrl` (`S1-02`).
  - `designEngine.ts` & `DesignStudioModal.tsx`: Replaced WinAnsi-only PDF export with 2x offscreen canvas PNG-to-PDF rendering (full Unicode, `★`, `₺`, Turkish support, canvas zeroing, `try/catch` error banner) (`S1-03`).
  - `PdfAndArchiveProModal.tsx`: Fixed `signStageRef` letterbox coordinate shift on sign/redact overlays (`S1-04`).
- **P1 (25/26 — Video/FFmpeg Export Parity, Core, Android, PDF/Docs/QR):**
  - **Video & Export:** Closed **`F-43`** (`S1-05`) — text & shape `motionKeyframes` exported via piecewise-linear FFmpeg expressions (video + snapshot); vector shapes (`rect`, `circle`, `arrow` + rotation) rasterized to RGBA PNG overlays (`S1-06`); PiP `rotateDeg`/`flipH`/`flipV`, centered zoom offset, animated opacity & `blendMode` (`S1-07`); audio volume keyframe envelope moved after `atempo`/`areverse` and wired into `buildRampAudioGraph` (`S1-08`).
  - **Core, Image, Audio & Archive:** Aligned Crop Flip+Straighten transform order (`S1-09`); fixed batch crop active `targetFileId` (`S1-10`); passed selected codec/sample-rate & exit-code checks in 2-Pass LUFS (`S1-11`); deduplicated identical filenames in `createSevenZipArchive` (`S1-12`); added `catch` blocks + error UI in `ToolFlow` and `ResultView` (`S1-13`).
  - **Android, Library, Downloader & CI:** Duplicate cleaner checks `blob.size > 0` + native `hashNativeFileStreaming` (`S1-14`); unified async AndroidKeyStore ↔ web `localStorage` cookie bridge (`S1-15`); post-download APK SHA-256 verification before install (`S1-16`); CI release/docs sync gated to `main`/`v*` tags (`S1-17`); `/api/sniff-page` same-origin cookie guard (`S1-18`). *(Intentional safeguard: `S1-19` kept `isTrustedApiOrigin` rejecting spoofable `Host` headers per `F-31` & Rule 17.)*
  - **PDF, Office, Sheet & QR:** `.p12` leaf cert matching + UTF-16BE metadata + uncompressed PDF/A-2b XMP (`S1-20`); `.p12` byte zero-fill & password clearing (`S1-21`); Unicode font in `fillAndFlattenPdfForm` & `doc.isEncrypted` guard (`S1-22`); clamped `parsePageRanges` & aspect-preserving `imagesToPdfBlob` (`S1-23`); rotated `burnRedactionsSafely`, `CropBox` & Unicode Bates/HeaderFooter (`S1-24`); `/Rotate` + `CropBox` + long-word wrap in `pdfTextEdit` (`S1-25`); nested `Escape`/focusTrap guards (`S1-26`); cancelled in-flight `RenderTask` (`S1-27`); XLSX XML entity order, compound formula eval & `#DIV/0!` preservation (`S1-28`); `.ods`/`.xls`/`.tsv`/`;`-CSV & corrupt `.xlsx` error handling (`S1-29`); QR camera `MediaStream`/rAF leak fix & Batch QR colors/BOM (`S1-30`).
- **P2 (24/24) & P3 (15/15):** Timeline drag undo commit & `pointerId` guards, `0%` opacity keyframes, `AudioContext`/canvas/`loadingTask` cleanup, `deviceGuard` real native detection, `libraryDb` shared/closed IDB + `tx.onabort` + `skipPreviewUrl`, `dlSiteHeaders`, `.morphpart` `resumeHashKey`, `mirrorUrls` & `downloadQueueStore` sync, Simple Mode `expGlobalSearch` gate, Trash soft-delete & dynamic retention label, `TRUST_PROXY=0` `X-Forwarded-*` guard, `AndroidKeyStore` `v2` randomized IV + alias reset, `expSystemGuideFaq`/`expLocalAiModels` reset, CI `CHANNEL` sync, `useModalFocusTrap`/a11y/TR-EN/361px polish.

### Added
- **Unified Archive Extract (`ZIP_EXTRACT`):** Seamless `.rar`/`.7z` extraction via dynamic `import('./archiveExtras')` (zero static preload).
- **Batch Recipe Apply (`ImageDevelopPanel`):** Apply current color/light recipe to all selected images in one tap.
- **PDF Pro Page Info Badge:** Real-time `W×H pt · Rotation°` badge in sign/redact stage header.
- **Library Trash Restore All (`LibrarySmartDrawer`):** One-tap "Tümünü Geri Yükle / Restore All" button.

## [1.4.9-beta.4] - Pre-release

### Fixed
- **Round 8/9/10 QA Closure (`F-42`, `F-44`–`F-56`, `F-67`–`F-82`):**
  - `focusTrap.ts`: `el.tabIndex >= 0` filter stops Tab escaping through `tabindex="-1"` inactive tabs (`F-42`).
  - `ffmpegOps.ts`: PiP keyframe `posX/posY` bounds widened from `±50` to `±100` and movement threshold lowered from `0.3` to `0.05` (`F-77`).
  - `videoTimelineEngine.ts`: `buildPipKeyframesFromTrack` produces relative offsets (`cx - firstCx`) and preserves existing `zoom`, `opacity`, `rotation`, and `easing` curves (`F-45`, `F-56`, `F-81`); `shiftMotionKeyframes` uses shared group clamping (`F-55`).
  - `VideoEditor.tsx`: cleared stale `selectedShapeId` across all selection/popup/quick-add flows, matched `targetLayerLabel` with `selectedLayerType`, synchronized shape body and motion keyframe clamp deltas, and reverted preview shape drag on `pointercancel` (`F-44`, `F-74`, `F-76`, `F-82`).
  - `VideoExtrasDrawer.tsx`: persistent in-drawer `aria-live` status feedback cleared on target change (`F-46`, `F-75`); removed no-op multicam apply button (`F-47`); added 20s analysis cap notice (`F-53`).
  - `MultiTrackTimeline.tsx`: `pointercancel` reverts FX/keyframe/shape/anim drags (`F-51`).
  - `DownloaderExtrasDrawer.tsx`: Android one-time `localStorage` → `AndroidKeyStore` migration wrapped in `try/catch` with error toast; plaintext fallback disabled on native (`F-54`, `F-78`).
  - `MorphTabBar.tsx` & `GlobalSearchOverlay.tsx`: `idPrefix`/`aria-controls`/roving `tabIndex`/arrow keys (`F-48`) and `combobox`/`listbox`/`option`/`aria-activedescendant` (`F-52`).
  - `SystemGuideFaqPanel.tsx`: `useModalFocusTrap` + `queryCollapsedIds` for collapsing FAQ rows while searching (`F-50`).
  - `README.md`, `README.tr.md`, `scripts/check-version.mjs`: synced badges and enforced badge pattern check (`F-49`).
- **PDF Editor Upgrade (`PdfDirectEditModal.tsx`, `PdfAdvancedToolsPanel.tsx`, `pdfTextEdit.ts`):**
  - High-DPR rendering, `ResizeObserver` font scaling, multi-line export background height fix (`F-67`), draggable new text/stamp overlays with 4px threshold + pointer capture (`F-68`, `F-72`, `F-73`), eraser shape hit-test with `stopPropagation` (`F-69`, `F-79`), fixed zoom bar (`75%–250%`, `F-70`, `F-80`), synced dated stamp preview (`F-71`), and simplified Turkish `"Numara"` tab label.

## [1.4.9-beta.3] - Pre-release

### Added
- Android native `AndroidKeyStore` + `AES/GCM/NoPadding` secret vault (`saveVaultSecret`, `loadVaultSecret`, `deleteVaultSecret`) with zero extra Gradle dependencies (`morph_vault_aes_v1`, 12-byte random IV, `AEADBadTagException` / `KeyPermanentlyInvalidatedException` recovery).
- Android native streaming `hashFile` (`SHA-256` / `SHA-512` / `MD5`) on background executor with 1 MB `BufferedInputStream`, `content://` URI support, and `getCanonicalPath()` directory traversal guard.
- `deleteNativeVaultSecret` wrapper in `morphEnginesBridge.ts` and `clearCookieVaultStorage` helper in `cookieVault.ts` wired into `DownloaderExtrasDrawer.tsx`.
- 2D motion tracking layer wiring: PiP video/image layers receive `ClipKeyframe[]` percent offsets; text and shape layers receive optional `motionKeyframes` with linear interpolation, split rebasing, and preview playback support (`VideoExtrasDrawer` -> `VideoEditor` -> `PreviewMonitor`).
- Comprehensive unit tests in `tests/beta3-native-and-tracking.test.mjs`.

### Fixed
- `SystemGuideFaqPanel` redesigned into a compact single-row entry opening a clean Help Center modal (`Özellikler` / `Sınırlar` / `SSS` + FAQ search, plain language, AA contrast).
- `videoTrackSync.ts`: fixed multicam sample-rate drift (`targetSampleRate` support for 44.1 kHz vs 48 kHz tracks).
- `VideoExtrasDrawer.tsx`: fixed `runMotionTrack` seek hang with `currentTime` delta check, 1500 ms timeout, and `error` listener.
- `MultiTrackTimeline.tsx`: `pointercancel` and window `blur` cancel partial toolbar drags instead of committing them; delete-hide warning scrolls to top.
- `localAiManager.ts` & `LocalAiModelsPanel.tsx`: corrected `LaMa FP32` (~208 MB) label/size, added `QuotaExceededError` handling, fixed light-mode contrast, and clarified cache-only status (`onnxruntime-web` deferred to `v1.5.0`).
- `GlobalSearchOverlay.tsx`: keyboard ArrowUp/ArrowDown navigation keeps active item scrolled into view.
- `archiveExtras.ts`: added defensive `locateFile: (p: string) => p` option for `7z-wasm`.

## [1.4.9-beta.2] - Pre-release
- **Ayar Güvenliği, Yeni Kontroller & Kuyruk/Tema Cilası (SET-01..11, DL-01/11/13):**
  - JSON yedek dışa aktarmadan hassas anahtarlar (serverToken, cobaltApiKey, proDlDebridApiKey) gizlendi; içe aktarmaya PREF_BOOL_KEYS + izinli anahtar beyaz listesi doğrulaması eklendi.
  - Depolama kategori temizlemeye onay diyaloğu, system-storage arama düzeltmesi ve onaylı **Ayarları Varsayılana Sıfırla** düğmesi eklendi.
  - Yeni ayar kontrolleri: Hız Limiti, yt-dlp kanalı (Kararlı/Nightly), Disk Alt Klasörü, Tekrar İndirmeyi Atla, Dosya Adı Şablonu, Çıktıda EXIF/GPS Temizle, Kitaplık Oto Temizle, Varsayılan OCR Dili, QR Hata Düzeltme.
  - LinkDownloaderPro: Ekrandan çıkınca aktif kuyruğun durması kaldırıldı, kuyruk yukarı/aşağı sıralama, tam hata metni ve Light Mode kontrast düzeltmeleri.
  - App.tsx: LibraryScreen onGoStudio ve QrStudioModal onExportBlob/defaultEcc bağlantıları tamamlandı.
  - AI Studio paketi dahil: 14 tema yenilemesi (crimson varsayılan), FFmpeg 180 sn hareketsiz watchdog + 45 dk tavan, libexpat.so.1, h264_mediacodec → libx264 yedeği, WakeLock + arka plan bildirimi, ontkit tembel yükleme ve 68/68 test.

## [1.4.9-beta.1] - Pre-release
- **Ön sürüm (deneme):** GitHub benchmark yol haritasından Aşama 1-4 maddelerinin ilk dalgası. Beğenilmezse `v1.4.7` (`e209fa8`) sürümüne dönülebilir.
  - Tema/UX: 21 tema açılış paleti eşitlendi (FOUC yok), 42 modda `--accent-text` AA kontrastı, `devOledBlack` bağlandı, 361px kırpma düzeltmeleri, Stüdyo keşif çipleri.
  - QR Stüdyo: Android PNG/SVG kayıt, paylaş, ECC seviyesi, logo, flaş/kamera, Wi-Fi/vCard/tel/mail kartları.
  - Kitaplık: klasör seçici, toplu sil/taşı/paylaş, video/ses/belge sekmeleri, A-Z sıralama, yıldız, eski kayıt temizliği.
  - Kırpma ve Görsel Stüdyo: döndür/aynala, pinch-zoom, daire kırpma, toplu işlem, damlalık, loupe.
  - Ayarlar şeması: kalıcı `exp*` ayarları normal ayarlara taşındı (eski anahtarlar korunur), ölü tercihler temizlendi.
  - Kısmi (henüz doğrulanmadı): Ses Stüdyosu, İndirici/Android native, Video Editör ve PDF/Arşiv geliştirmeleri.

## [1.4.7] - Beta
- **Zaman Çizelgesi, Kitaplık Simgeleri & Yönetici Paneli Düzeltmeleri (`MultiTrackTimeline.tsx`, `libraryFolderIcons.tsx`, `AdminPanel.tsx`, `models.ts`):**
  - Çok katmanlı zaman çizelgesinde 5. FX satırına sürüklemeyi engelleyen `Math.min(4, ...)` sınırı `MAX_FX_TRACK_ROW` ile değiştirildi (F-40).
  - Eski klasör simge kimliklerinin bozulmadan çözülmesi için 270 eski klasör simgesi eşlemesi (`LEGACY_FOLDER_ICON_ALIASES` ve `resolveFolderIconId`) eklendi (F-36).
  - `AdminPanel` boole tercih listesi `models.ts` içindeki ortak `PREF_BOOL_KEYS` ile birebir 129/129 eşitlenerek kayma riski giderildi (F-37).
- **İstemci API Yetkilendirmesi & Bağlantı İndirici / Native Android İyileştirmeleri (`LinkDownloaderPro.tsx`, `linkDownloader.ts`, `MorphEnginesPlugin.java`):**
  - İstemci tarafında `X-Morph-Token` başlık desteği ve Web IDM için `authRequired` tespiti eklendi (F-35).
  - Bağlantı İndirici Pro motor kilidi açma, açık uçlu kesit kırpma, Cobalt Web biçim seçimi ve Android Java `MediaExtractor` / `MediaStore` iyileştirmeleri tamamlandı.
- **Güvenlik, Node Sürüm Denetimi & Paket Temizliği (`.env.example`, `scripts/check-node.mjs`, `docs/reports/`):**
  - `.env.example` içindeki kullanılmayan eski ortam değişkenleri temizlendi (F-38).
  - `scripts/check-node.mjs` artık `isSupportedNodeVersion` ile tam `>= 22.12.0` (major/minor) denetimi yapar ve `22.0`–`22.11` sürümlerini reddeder (F-39).
  - Büyük PDF analiz raporları `public/reports/` dizininden `docs/reports/` dizinine taşınarak `dist/` ve Android APK paketinden çıkarıldı.

## [1.4.5] - Beta
- **Sunucu Güvenliği & Köken/Hız Sınırı Sertleştirmesi (`server.ts`):**
  - `trust proxy` yapılandırması ortam değişkeniyle (`TRUST_PROXY`) varsayılan olarak kapatıldı; sahte `X-Forwarded-For` ile hız sınırı aşımı ve `X-Forwarded-Host` / `Host` başlığı sahteciliğiyle CORS/CSRF atlatma engellendi (F-30, F-31).
  - `/api/ping` dışındaki tüm `/api/*` uç noktaları için isteğe bağlı `MORPH_API_TOKEN` koruması, `POST /api/captions/transcribe` üzerinde gerçek gövde boyutu sınırı ve güvenli istemci IP çözümlemesi eklendi (F-32, F-33, F-34).
- **Kalıcılık, Video Birleştirme & Bellek/Tanılama İyileştirmeleri (`openVersionedDb.ts`, `libraryDb.ts`, `App.tsx`, `ffmpegOps.ts`, `AdminPanel.tsx`):**
  - Kitaplık IndexedDB kayıt başarısız olduğunda hayalet öğe oluşumu engellendi ve ortak `openVersionedDb` sürüm göçü yardımcısı tüm IndexedDB mağazalarında birleştirildi (F-22, F-27).
  - `video_join` işleminde farklı FPS değerine sahip klipler için kaynak tabanlı sabit kare hızı (CFR) normalizasyonu eklendi (F-21).
  - `AdminPanel` teknik anlık görüntü (`snapshot`) çıktısı güvenli biçimde sınırlandırılıp iyileştirildi (F-29).
- **Çapraz Platform Test Koşucusu, Davranışsal Testler, Gradle & CI Kilidi (`scripts/check-node.mjs`, `scripts/run-tests.mjs`, `scripts/check-version.mjs`, `android/app/build.gradle`, `.github/workflows/build-apk.yml`, `tests/`):**
  - Node.js >= 22.12.0 denetleyicisi (`check:node`), Windows/Linux uyumlu `run-tests.mjs` test koşucusu ve gerçek HTTP/IndexedDB davranışsal test paketleri (`tests/idb-behavior.test.mjs`, `tests/server-http-behavior.test.mjs`) eklendi (F-23, F-24).
  - `android/app/build.gradle` sürümü (`versionCode 200176`, `versionName "1.4.5"`) `check-version.mjs` denetimine bağlandı; CI iş akışı lockfile ve etiket (`--require-tag`) doğrulamasıyla sıkılaştırıldı (F-25, F-28).

## [1.4.3] - Beta
- **IndexedDB Kalıcılık & Sürüm Göçü Güvenliği (`libraryDb.ts`, `App.tsx`):**
  - IndexedDB işlemlerinde `tx.onabort` hata yakalaması eklendi, sessiz hata yutan bloklar temizlendi ve şema yükseltmesinde `oldVersion` tabanlı güvenli göç sağlandı; kitaplık kayıt hataları kullanıcıya görünür hâle getirildi.
- **Native FFmpeg Ses/Video İşleme & Bellek Koruması (`ffmpegOps.ts`, `CropEditor.tsx`):**
  - `audio_speed` (`slowed`/`nightcore`) filtresi `aresample=44100` ile örnekleme hızından bağımsız hâle getirildi; `video_join` sabit `fps=30` düşürmesi kaldırıldı, boyut yoklama zaman aşımı `3500 ms`'ye çıkarıldı ve sessiz videolarda `anullsrc` ile native birleştirme korundu.
  - `audio_fade` kısa veya süresi bilinmeyen seslerde `areverse` tabanlı çift yönlü yumuşak geçiş yedeğiyle fade-out kaybını giderdi; tüm `[QA-DIAG]` tanılama günlükleri `import.meta.env.DEV` korumasına alındı.
  - `CropEditor` normal fotoğraflarda anlık `ObjectURL` yolunu korurken `12 MB` veya `16 MP` üzerindeki görsellerde `2048 px` üst sınırlı güvenli canvas çözümlemesine düşer.
- **Sunucu CORS, Node 22 Sabitlemesi & CI / Test Kapıları (`server.ts`, `package.json`, `.nvmrc`, `scripts/check-version.mjs`, `.github/workflows/build-apk.yml`, `tests/`):**
  - `/api` ara katmanı `isTrustedApiOrigin(req)` ile güvenilir kökenlere standart CORS başlıkları ekler, `OPTIONS` ön denetim isteklerini güvenilir kökenler için `204`, yetkisiz kökenler için `403` ile yanıtlar.
  - `package.json` içine `engines.node >= 22.12.0` ve kök dizine `.nvmrc` (`22`) eklendi; `check-version.mjs` artık `README.tr.md` ve isteğe bağlı `--require-tag` denetimi yapar.
  - Sıfır bağımlılıklı Node 22 birim testleri (`npm test`, `npm run qa:gate`) eklendi ve `build-apk.yml` CI akışına `check:version`, `check:i18n`, `npm test` kapıları bağlandı.

## [1.4.1] — Beta
- **Anlık Fotoğraf Kırpma & Slot 13 Temizliği (`CropEditor.tsx`, `App.tsx`, `imaging.ts`, `SettingsScreen.tsx`, `index.css`):**
  - Fotoğraf Kırp ekranı normal JPEG/PNG/WebP fotoğraflarda gereksiz canvas yeniden kodlaması olmadan doğrudan `ObjectURL` ile anında açılır; kırpma sonrası kitaplık IndexedDB kaydı arka plana alınarak `"İşleniyor"` beklemesi kaldırıldı ve geçici canvas bellek temizliği eklendi.
  - Deneysel → Diğer → Slot 13 (`expMobileTouchErgonomics`) ve tüm ilişkili CSS/DOM kuralları tamamen kaldırıldı.

## [1.3.99] — Beta
- **YouTube 403 Hızlı `yt-dlp` Yedeği, Monotonik İlerleme & `"Tamamlandı · Aç"` Düzeltmesi (`linkDownloader.ts`, `App.tsx`):**
  - `yt-dlp` indirme akışında yüzde içermeyen ara satırların ilerlemeyi geriye çekmesi ve aşamayı `Aktarılıyor` → `Hazırlanıyor` olarak zıplatması engellendi (`maxYtRatio` + `ytDownloadStarted` faz koruması).
  - İndirme tamamlandığında alttaki buton etiketi `"Tamamlandı · İndir"` yerine `"Tamamlandı · Aç"` olarak düzeltildi.
  - YouTube otomatik yedek motor zincirinde `ytdlp_native` önceliklendirilerek NewPipe/Morph HTTP 403 durumunda anında çalışan `yt-dlp` motoruna geçiş sağlandı.

## [1.3.97] — Beta
- **Faz 5 — 4K `yt-dlp` Seçici, NewPipe WebM FFmpeg Yedeği, `strictAudio`, Native Video/Ses Birleştirme, CI İmza & Wi-Fi APK Koruması (`MorphEnginesPlugin.java`, `linkDownloader.ts`, `ffmpegOps.ts`, `build-apk.yml`, `App.tsx`):**
  - **`yt-dlp` 4K Format Seçici:** `h > 1080` veya azami kalite (`h == 0`) isteklerinde `1080p MP4/AVC` dalının `2160p/1440p WebM/VP9` dalını ezmesi düzeltildi (`[height>1080]` önceliklendirildi).
  - **NewPipe 4K WebM FFmpeg Yedeği:** Ortak `muxMediaVideoAndAudioWithFfmpegFallback` yardımcısı ile NewPipe `MediaMuxer` hatasında native FFmpeg (`-c copy` → `-c:v copy -c:a libopus`/`aac`) yedeği devreye girer.
  - **Genel `downloadMuxedStreamsToMp4` Sessiz Video Koruması:** `strictMux` açıkken ses izi yoksa sessiz video döndürmek yerine hata fırlatır; `linkDownloader.ts` `pairedAudioUrl` yolunda da `strictAudio` aktif edildi.
  - **Native FFmpeg `video_join` / `audio_join` & Lazy WASM:** Android'de video ve ses birleştirme artık çok çekirdekli native FFmpeg ile çalışır; WASM yalnızca gerçekten gerektiğinde yüklenir.
  - **CI İmza Fail-Fast & Manuel APK Wi-Fi Koruması:** `main` / `v*` yayın derlemelerinde keystore secret eksikse geçici anahtar üretmek yerine derleme durdurulur; "Sadece Wi-Fi'da İndir" açıkken önbelleksiz APK indirmesi hücresel veride uyarıyla engellenir.

## [1.3.95] — Beta
- **Faz 1 — YouTube 4K Muxing, A/V Senkron & Dönüştürücü Bellek Düzeltmeleri (`MorphEnginesPlugin.java`, `mediaUrlResolver.ts`, `archiveOps.ts`, `imaging.ts`, `ffmpegOps.ts`):**
  - Android `MediaMuxer` MP4 için uyumsuz `vp9`/`vp09`/`vp8` kodek koruması eklendi; 4K WebM ve Android 8+ (API 26+) MP4 birleştirmede gereksiz sentetik DTS + ses kaydırması kaldırılarak A/V kayması ve kare takılması giderildi.
  - `yt-dlp` 4K eşlikçi ses birleştirme hatasının sessizce yutulup sessiz video kaydetmesi kaldırıldı; native FFmpeg (`-c copy` / `-c:a aac`) yedeği ve net hata bildirimi eklendi.
  - `builtin` motorda 4K/1440p isteklerinde `avc1` filtresinin gizlice 1080p'ye düşürmesi engellendi; ZIP dekompresyon öncesi boyut/zip-bomb koruması (mobilde 250 MB), DPI dönüşümünde 4096 px sınırı + canvas temizliği ve `aac`/`opus` ses dönüştürücü eşitliği eklendi.
- **Faz 2 — Video Düzenleyici Taslak, OOM, FX Sürükleme & 1 Saat+ Kararlılık (`VideoEditor.tsx`, `MultiTrackTimeline.tsx`, `StyleFxMiniTimeline.tsx`, `autoCaptionEngine.ts`, `filmstripEngine.ts`):**
  - Yerel Android dosyalarında `loadedmetadata` vs IndexedDB taslak geri yükleme yarış durumu `userEditedRef` ile giderildi.
  - Animasyonlu altyazı/metin dışa aktarımında temel animasyonlar için tek PNG + yerel FFmpeg ifadesine dönüldü ve kademeli PNG için 72 karelik küresel üst sınır eklendi (Android WebView OOM önlendi).
  - `MultiTrackTimeline` FX barlarına `touch-none` + `pointerId` kilidi + unmount temizliği eklendi; 1 saat+ videolarda `StyleFxMiniTimeline` manyetik snap yarıçapı `1.5 sn` ile sınırlandı; otomatik altyazıda `Capacitor.isNativePlatform()` ve tek-kopya RAM optimizasyonu; filmstrip için `loadedmetadata` hızlı tetikleyici eklendi.
- **Faz 3 — Güncelleme Wi-Fi Koruması, Dokunma Kararlılığı & Kontrast (`App.tsx`, `SettingsScreen.tsx`, `SettingsProTab.tsx`, `LibraryScreen.tsx`, `JobOverlay.tsx`, `DocumentViewerModal.tsx`, `QrStudioModal.tsx`, `ImageProStudioModal.tsx`, `ToolFlow.tsx`, `AdminPanel.tsx`, `morphEnginesBridge.ts`, `prepare-android.mjs`, `vite.config.ts`):**
  - Güncelleme kontrolünde onay/Wi-Fi olmadan otomatik APK indirilmesi kapatıldı; çevrimdışı üst güncelleme butonu kilitlendi; Deneysel sıfırlamaya Slot 12 (`appAutoUiScale`) eklendi.
  - Light+Monokrom ses kartı görünmez ikon kontrastı (`text-white/90`), ilerleme çubuğu `%` `transition-[clip-path]` senkronu, iptal kapsülünü sürükleme, PDF çift tıklama kilidi, QR `URL.revokeObjectURL` `finally` temizliği, dokunmatik split slider `draggingRef` ve pano kopyalama doğrulaması eklendi.
- **Faz 4 — Seçili Düzen İyileştirmeleri (#5, #6, #9, #10) & Deneysel Slot 13 (`MainWheelCustomizeModal.tsx`, `WheelCustomizeModal.tsx`, `SettingsScreen.tsx`, `PdfVisualTools.tsx`, `DocumentViewerModal.tsx`, `models.ts`, `themes.ts`, `index.css`):**
  - Çark özelleştirme kartları `grid-cols-2 min-[390px]:grid-cols-3` + `min-h`, Ayarlar `Cihaza Göre Optimize Et` / `APK İndir` metin taşma koruması, PDF Görsel Araçları `40×40px` butonlar ve Belge Görüntüleyici üst safe-area boşluğu eklendi.
  - Deneysel → Diğer bölümüne **Slot 13 (`13 · Mobil Dokunma & Boyut Ergonomisi`)** eklendi (varsayılan kapalı): açıldığında klasör simge min. `40px`, geniş `272px` yüzen kapsül, `40px` kapatma/sekme hedefleri, geniş dikey EQ ve Kırpma/Araç girdi genişletmesi etkinleşir.

## [1.3.93] — Beta
- **Üst Barla Birebir Uyumlu Alt İlerleme Barı & Kompakt İndirme Tamamlandı Bildirimi (`JobOverlay.tsx`, `App.tsx`, `ToolFlow.tsx`, `CropEditor.tsx`):**
  - İndirme veya araç işlemi başlatıldığında alttan açılan ilerleme çubuğu (Bağlantı İndirici, tüm araçlar ve Kırpma Düzenleyici), genişletilmiş penceredeki en üst ana ilerleme çubuğu tasarımına geçirildi: dolgun yuvarlak kapsül çubuğu (`26px`), üst sağda kaynak alan adı, bar içinde sağda çift katmanlı gündüz/gece kontrast korumalı yüzde göstergesi, barın altında kenarlara hizalı işlem aşaması, geçen süre ve sarı hızlandırıcı oranı (`⚡ 2×–8×`) ile sağda özel **Kapsüle Çevir** ve **İptal** düğmeleri.
  - Üstteki `"İndirme bitti · Aç"` bildirimi ile tamamlandı penceresi daha ince, kompakt kapsül boyutuna indirildi.

## [1.3.91] — Beta
- **Ana Ekranda Otomatik Yüzen Kapsül, Özel Kapsüle Çevir Tuşu & Alt Bar Çakışma Düzeltmesi (`App.tsx`, `JobOverlay.tsx`, `ToolFlow.tsx`, `SettingsScreen.tsx`):**
  - Araç ekranından veya Bağlantı İndirici'den Ana Ekran, Kitaplık ya da Ayarlar'a dönüldüğünde aktif indirme/işlem otomatik olarak taşınabilir **yüzen kapsül** görünümüne geçer; alt tam genişlikli ilerleme çubuğu artık Ana Ekran alt alanını ve hızlı çark butonunu kapatmaz.
  - Araç ekranından Ana Ekran'a geçiş sırasında kapsül varsayılan konumu hızlı çark ve alt gezinme çubuğunun üstüne otomatik hizalanır; kullanıcının sürükleyerek seçtiği konum korunur.
  - Hem alt ilerleme çubuğuna (Bağlantı İndirici ve tüm araç alt barları) hem de genişletilmiş işlem penceresinin alt aksiyon çubuğuna özel Morph tasarımlı **Kapsüle Çevir** düğmesi eklendi (aktif işlem için anında yüzen kapsüle geçiş).
  - Genişletilmiş pencerede yalnızca en üstteki ana ilerleme çubuğu daha dolgun yüksekliğe (`28px`) çıkarıldı; üst kaynak alan adı, iç yüzde göstergesi, alt durum satırı ve sarı hızlandırıcı oranı (`2×–8×`) barın iç kenar ekseninde (`px-3`) hizalandı.
  - Gündüz (Açık) ve Gece (Koyu) tema kararlılığı denetlendi: ana bar içindeki yüzde göstergesi dolgu sınırında bile tüm temalarda (Platin ve açık vurgulu temalar dâhil) otomatik `--accent-ink` / `--ink` çift katmanlı kırpma kontrastına geçirildi; hızlandırıcı metni gündüz WCAG AA (`amber-700` / `amber-400`), kapsül gölgesi ve iptal tuşu gündüz/gece semantik belirteçleriyle uyumlu hâle getirildi.
  - Video başlığı ile ana ilerleme barı arasındaki fazla dikey boşluk daraltıldı; kesit kırpma hataları artık yanlışlıkla `"YouTube sunucu doğrulamasına takıldı"` yerine doğru başlıkla sınıflandırılıyor.
  - **Hızlı Kesit İndirme & Kırpma Düzeltmesi (`MorphEnginesPlugin.java`):** Android 10+ W^X politikası nedeniyle `noBackupFilesDir` altındaki `ffmpeg` çalıştırılamadığında oluşan tam dosya indirme (6+ dk) ve `"Video kesiti kırpılamadı"` hatası giderildi: `nativeLibraryDir/libffmpeg.so` önceliklendirildi, harici FFmpeg gerektirmeyen saf Android `MediaExtractor + MediaMuxer` uzak HTTP Range kesit indirici ve doğrudan kesit-aralığı birleştirici eklendi.
  - Ayarlar → `İlerleme yerleşimi` açıklaması, araç içi alt bar ve ana ekran kapsül davranışını açıkça belirtecek şekilde güncellendi.

## [1.3.89] — Beta
- **Yönetici Paneli, Ayarlar & Tüm Uygulama Mobil Çakışma / Taşma Düzeltmeleri (`AdminPanel.tsx`, `SettingsScreen.tsx`, `SettingsProTab.tsx`, `MainWheelCustomizeModal.tsx`, `LinkDownloaderPro.tsx`, `PdfAndArchiveProModal.tsx`, `ImageProStudioModal.tsx`, `QrStudioModal.tsx`, `PdfVisualTools.tsx`, `StudioScreen.tsx`, `JobOverlay.tsx`, `ToolFlow.tsx`):**
  - `Mono` yazı tipi ve `Büyük` metin ölçeği açıkken dar mobil ekranlarda (`360px`) oluşan yatay taşma ve üst üste binmeleri önlemek için başlık-aksiyon satırlarına `flex-wrap` ve `min-w-0` koruması eklendi.
  - Yönetici Paneli'ndeki `Görsel Testler`, `Renk Görüşü`, `Ekran/Ölçek/DPR`, `Medya Motorları`, `SW/Cache`, `Yükle/JSON/İndir`, `Teknik Telemetri` ve `H ♥ S` satırları duyarlı 2 sütun veya esnek satırlara uyarlandı.
  - Ayarlar, Stüdyo, Ana Çark Özelleştirme, Bağlantı İndirici, Görsel/PDF/QR Stüdyo ve İşlem Akışı modallarındaki sıkışan 3–6 sütunlu buton şeritleri dar alanda 2 sütuna veya esnek sarma düzenine geçirildi.
- **Bağımsız Yönetici Paneli Temaları & 3 Yeni Morph Teması (`AdminPanel.tsx`, `themes.ts`, `index.html`):**
  - Yönetici Paneli içindeki `OLED Siyah` modu tamamen izole edilerek yalnızca Yönetici Paneli görünümünü etkileyecek şekilde ayrıştırıldı; Morph ana teması ve ayarları artık etkilenmez.
  - Morph tema koleksiyonuna koyu saf siyah altyapılı **Oniks** ve **Platin** ile mat koyu bordo tabanlı **Bordo** temaları eklendi.
- **Video Düzenleyici Süre Göstergesi & Alt Bar Taşma Düzeltmeleri (`PreviewMonitor.tsx`, `MultiTrackTimeline.tsx`, `VideoEditor.tsx`, `StudioDock.tsx`, `ArmadilloReelDock.tsx`, `themes.ts`):**
  - Zaman cetvelindeki `0:00:00` ve ara zaman etiketlerinin oynatma imleciyle gizlenmesi kaldırıldı; imleç kapağı etiketlerin üst şeridine alınarak çakışma önlendi ve oynatma çubuğundaki süre göstergesinin kırpılması (`truncate`) kaldırıldı.
  - Alt sistem çubuğu (`Alt Sistem Çubuğunu Gizle`) kapatıldığında veya `Büyük + Mono` ayarında dikey önizleme yüksekliği güvenli alana göre sınırlandırıldı, transport/zaman çizelgesi araç çubuğu sabit piksel boşluklarla daraltıldı ve sistem çubuğu geçişinde düzen yeniden senkronlandı.
- **Bağlantı İndirici Hızlandırıcı Barı & Ayrı Oto Klasör Kartı (`LinkDownloaderPro.tsx`):**
  - `Hızlandırıcı` seçimi tek dokunuşla seçilebilen 5 parçalı yatay bar (`Kapalı / 2× / 4× / 6× / 8×`) hâline getirildi.
  - `Oto Klasör` anahtarı hızlandırıcı bölümünden tamamen ayrılarak kendi bağımsız kartına, yanında `Oto Klasör` etiketi ve hedef klasör bilgisiyle taşındı.
- **Akış Avcısı Gel-Git & Sayfa Adı, 429 İlerleme Görünümü ve Zaman Cetveli Düzeltmeleri (`MorphEnginesPlugin.java`, `WebIdmBrowserModal.tsx`, `LinkDownloaderPro.tsx`, `linkDownloader.ts`, `JobOverlay.tsx`, `MultiTrackTimeline.tsx`):**
  - Yakalanan Akışlar penceresindeki kartların silinip baştan çizilmesinden kaynaklanan gel-git/zıplama ve takılan `"Boyut ölçülüyor"` durumu URL bazlı yerinde kart güncellemesi, probe bitiş durumu ve ağ/DOM yinelenme korumasıyla giderildi.
  - Tarayıcıda yakalanan akışlar gürültülü site ve `İzle` eklerinden arındırılmış sayfa/video başlığını taşır ve dosyalar `"Bağlantıdan indir"` yerine otomatik olarak videonun adıyla kaydedilir.
  - HTTP 429 hız sınırı beklemesinde ana ilerleme yüzdesi ve inen parça/veri miktarı korunur, canlı geri sayım saniyesi gösterilir; parça numarası (`429/539`) veya dosya boyutu (`429.9 MB`) kaynaklı sahte HTTP 429 uyarısı ve ekran zıplaması giderildi.
  - İşlem penceresinde indirilen dosya adı tam genişlikte sola yaslandı; kaynak alan adı ana ilerleme çubuğunun üst sağ tarafına, yüzde göstergesi çubuğun içine sağ tarafa ve sarı hızlandırıcı oranı (`2×–8×`) çubuğun hemen altında durum bilgisinin sağ karşısına yerleştirildi.
  - `Ayrıntılı` ve `Teknik` modda üst satırdaki yinelenen `(%...)` kaldırıldı, `Standart` modda alt aşama yüzdesi satırın en başına (`%32 · ...`) alındı.
  - HLS aktarım sonrası önce `Birleştirme (%100)` görünüp ardından `Analiz (%2)` aşamasına geri dönme hatası ile ses kanalı geçişindeki parça/hız sıçraması (`971 MB/sn` / `%100→%3`) düzeltildi.
  - Video Düzenleyici zaman cetvelindeki adım sayısı gerçek medya piksel alanına göre hesaplanarak `Mono + Büyük` yazı tipi ayarında süre etiketlerinin üst üste binmesi önlendi.

## [1.3.87] — Beta
- **Stil & FX Zaman Çizelgesi Barı, Filigran Temizliği & Türkçe Filtre Düzeltmeleri (`VideoEditor.tsx`, `MultiTrackTimeline.tsx`, `PreviewMonitor.tsx`, `StyleFxMiniTimeline.tsx`, `ClipAnimationFxPanel.tsx`):**
  - Video efektleri doğrudan V1 kanalının üstünde tutup sürüklenip kenarlarından kısaltılabilen ve üstünden tek dokunuşla silinebilen FX barı olarak yerleştirilir; klip animasyonları (İç/Dış/Karma) V1 klip üst kenarında kenarından çekilerek ayarlanabilir şerit olarak görünür.
  - Filigran köşesindeki buton kaldırılarak sade 4 köşe çerçevesi, tek parmakla taşıma, iki parmakla büyütme/küçültme ve çift dokunmayla ortalama/sıfırlama akışına geçildi.
  - Sinematik Filtreler ve geçiş etiketleri Türkçeleştirildi (`Sinema`, `Nostaljik`, `Sıcak`, `Soğuk`, `Siyah Beyaz`, `Solma`, `Eritme`, `Kaydır`, `Yakınlaş`, `Bulanık`, `Süpür`); **Orijinal** seçiliyken tüm renk ayarları sıfırlanır ve alttaki bilgi barı gizlenir.
  - Mobil `Sinematik Filtreler (LUT)` panelindeki yatay taşma ve sola kayma (`overflow-x-hidden` + ayrı tam genişlikli stil kaydet satırı), **Video Karesi** önizlemelerinin siyah görünmesi (canlı `videoRef` karesi yakalama + siyah kare denetimi) ve `Siyah & Be...` kırpılması giderildi.
- **Deneysel → Diğer (Şifre Korumalı `1–9` Kademeli Deneme Bölümü) (`SettingsScreen.tsx`, `models.ts`, `AdminPanel.tsx`, `ToolFlow.tsx`, `StyleFxMiniTimeline.tsx`):**
  - Deneysel sekmesi içine şifreyle anında açılan **Diğer** kartı ve 9 kademeli Stil & FX deneme seçeneği eklendi: **1** Sabit Yoğunluk/Süre Çubuğu, **2** Favori & Son Kullanılan Efektler, **3** Basılı Tut Önce/Sonra Kıyaslama, **4** Tüm Kliplere Animasyon Uygula, **5** Tek Tık Stil Tarifleri, **6** Filigran Güvenli Alan Rehberi, **7** Stil & FX Üst Mini Zaman Çubuğu, **8** Tut-Sürükle Bara Bırak ve **9** Barda Sürükle-Aralık Çiz.

## [1.3.85] — Beta
- **Toplu 7 Sekmeli Alt Bar (`Stil & FX` + `Hız`) (`StudioDock.tsx`, `ArmadilloReelDock.tsx`, `VideoEditor.tsx`):**
  - Dağınık duran `Renk`, `Filigran` ve `Hız/FX` sekmeleri tek ferah **`Stil & FX`** başlığı altında 4 alt sekmeye (`Efektler · Animasyon · Renk · Filigran`) toplandı; hız/rampa/akış/maske/chroma/keyframe **`Hız`** sekmesine alındı (`v1.3.73` tam panel açılış düzeni korundu, `ArmadilloReelDock` `--ve-dock-*` boyut ayarlarına bağlandı).
- **Görsel Animasyon & Efekt Önizlemeleri, Arama & FX Ekleme Yöneticisi (`ClipAnimationFxPanel.tsx`, `VideoEditor.tsx`):**
  - Klip (56 İç / 55 Dış / 53 Karma) ve Metin (32 İç / 21 Dış / 15 Döngü) animasyon kartlarına `16:10` görsel hareket önizleme sahnesi, ikon rozetleri ve arama/hızlı filtre eklendi.
  - 89 Video Efekti kartının her birine kendi filtresinin üstünde karakteristik görsel katman eklendi; **`Ekleme: Seçili Klip | 3 sn | 5 sn | Tüm Video`** seçicisi ve tıklanabilir **Aktif FX Katmanları** listesi eklendi (zamanlı FX eklenince eski global `visualFx` temizlenerek çift efekt engellendi).
- **Mobil Taşma, Cetvel, Film Şeridi & Keyframe Düzeltmeleri (`PreviewMonitor.tsx`, `MultiTrackTimeline.tsx`, `filmstripEngine.ts`, `VideoEditor.tsx`, `WatermarkPanel.tsx`):**
  - 360px–412px ekranlarda transport çubuğunda sağ kenarda yarım kesilen kamera ikonu ve uzun videolardaki zaman kodu taşması giderildi.
  - Cetvel etiketleri gerçek `tk.ratio` konumuna alındı (kenar kesilmesi ve oynatma başlığı çakışması giderildi), mor FX şeritlerine `sticky` görünür etiket eklendi, uzun videolarda film şeridi en yakın önbellek karesi yedeğiyle iyileştirildi.
  - Inspector alt kaydırma boşluğu güvenli alana göre genişletildi, Keyframe Stüdyosu oynatma başlığıyla senkronlanıp **Zoom** ve **Opaklık** kaydırıcıları eklendi, eski 5 seçenekli metin `<select>` kutusu kaldırıldı ve 360px'te sıkışan Filigran/Renk/Klip satırları düzeltildi.

## [1.3.83] — Beta
- **Genişletilmiş Klip, Efekt & Metin Animasyon Katalogları (`capcutCatalog.ts`, `textAnimationEngine.ts`, `previewEngine.ts`, `ffmpegOps.ts`, `ClipAnimationFxPanel.tsx`, `index.css`):**
  - Klip animasyonları **56 İç / 55 Dış / 53 Karma** modele çıkarıldı (`scaleX/Y`, `skewX`, 3D `rotateX/Y`, `clipPathInset`, panjur ve bölünmüş/domino/küp şablonları — 60fps önizleme ve FFmpeg dışa aktarım uyumuyla).
  - Video efektleri 28 kategoride **89 efekte** çıkarıldı (Yağmur, Kar, Ateş Parıltısı, Bokeh, Vinyet, Keskinleştir, Siyah Beyaz, Sepya, Negatif, Pırıltı, Pikselleştirme, Lens/Retro/Parti/Ekran/Hava Durumu vb. — GPU CSS katmanları + FFmpeg filtre zincirleriyle).
  - Metin ve çıkartmalar için **32 İç / 21 Dış / 15 Döngü** animasyon motoru (`textAnimationEngine.ts`) ve daktilo dâhil kademeli PNG dışa aktarım eklendi.
- **Zaman Çizelgesi FX Kanalı (`TimelineFxClip`) & Klasik Alt Dock Düzeni (`videoTimelineEngine.ts`, `MultiTrackTimeline.tsx`, `FxClipSettingsSheet.tsx`, `VideoEditor.tsx`):**
  - Video efektleri mor **FX** zaman çizelgesi satırına eklenebilir, taşınabilir, kenardan kırpılabilir, çoğaltılabilir ve üst üste bindirilebilir; eski `vfx.visualFx` projeleri otomatik göç eder ve FFmpeg dışa aktarımda `between(t,s,e)` pencereleriyle işlenir.
  - Alt buton düzeni (`StudioDock` / `ArmadilloReelDock`) ve tam açılan araç paneli davranışı `v1.3.73`'teki sorunsuz, çakışmasız ve akıcı kaydırmalı tasarımında korundu.
- **60fps Akıcı Önizleme, Uzun Video & Taslak Kaydı Düzeltmeleri (`VideoEditor.tsx`, `PreviewMonitor.tsx`, `filmstripEngine.ts`, `MultiTrackTimeline.tsx`):**
  - Canlı klip animasyonları oynatma sırasında React `setState` olmadan 60fps `rAF` + `animStageRef` üzerinden sürülür ve duraklatmada `restorePausedTransform` ile eksiksiz sıfırlanır; `MultiTrackTimeline` ve `ClipAnimationFxPanel` `React.memo` ile sarıldı.
  - 1 saat+ videolarda `00:00:00` siyah önizleme (`loadedmetadata` ilk kare yakalama + `p=0` görünürlük koruması), film şeridi siyah kareleri (1850 ms seek zaman aşımı + saf siyah kare yeniden deneme) ve cetvelin toplam süreyi aşması düzeltildi.
  - Uygulamadan çıkıp girince yapılan değişikliklerin kaybolmaması için 12 sn otomatik kaydın aktif taslağı silmesi engellendi ve IndexedDB yanında senkron `localStorage` yedeği eklendi.
- **Hız Rampası, Anahtar Kare, Sessizlik Kes & Önizleme/Dışa Aktarım Eşitliği (`videoTimelineEngine.ts`, `autoCaptionEngine.ts`, `liveAudioDsp.ts`, `ffmpegOps.ts`):**
  - 3 parçalı hız rampası zaman modeli önizleme, bölme/kırpma, PiP, otomatik altyazı ve 3 segmentli dışa aktarım sesinde birleştirildi; kübik anahtar kare yumuşatma, bölme/sol-kırpma rebase, sessizlik kesmede PiP/metin/ses/FX senkron kaydırma, `limiter` DSP, birebir maske geometrisi ve PiP görsel geçişleri eklendi.

## [1.3.73] — Beta
- **Video Düzenleyici Klip Animasyonları (`İç / Dış / Karma`) & 18 Kategorili Video Efekti (`ClipAnimationFxPanel.tsx`, `previewEngine.ts`, `PreviewMonitor.tsx`, `videoTimelineEngine.ts`, `ffmpegOps.ts`, `VideoEditor.tsx`):**
  - `Hız/FX` sekmesi **Animasyon · Efektler · Hız & Akış** alt sekmelerine ayrıldı; tüm hız, ramp, ters çevirme, bumerang, döngü, kare dondurma, anahtar kare ve chroma key kontrolleri korunurken klip bazlı **İç** (12 model), **Dış** (10 model) ve **Karma** (7 model) animasyonları süre/yoğunluk kaydırıcıları ve tek dokunuş **Önizle** düğmesiyle eklendi.
  - Video Efektleri galerisine **4K HDR**, **Flaş Strobe**, **Işık Sızıntısı**, **Radyal Odak**, **Gotik Koyu** ve **Eski Görüntü** olmak üzere 6 yeni efekt ve 6 kategori filtresi (`Tümü / Trend / Işık / Retro / Arıza / Sinema`) eklendi; hem canlı 60fps önizlemede hem tek/çoklu klip FFmpeg dışa aktarımında birebir çalışır.
- **İnce Tutulabilir Klip Kenar Tutamaçları & Kaydırma Çakışması Düzeltmesi (`MultiTrackTimeline.tsx`, `VideoEditor.tsx`):**
  - Klip kenarlarındaki kalın pembe büyüteç blokları kaldırılıp yalnızca seçili klipte görünen ince beyaz dikey tutamaç çubuklarına (Kenar Kırp açıkken turuncu) geçildi; metin, ses ve filigran kenar tutamaçları da aynı sade tasarıma uyarlandı.
  - Dokunmatik cihazlarda klip gövdelerindeki `touch-none` engeli kaldırılarak yatay/dikey zaman çizelgesi kaydırması serbest bırakıldı; klip taşıma `240 ms` basılı tutma ile başlatılır ve `scrollPanGuardRef` kaydırma bitiminde yanlış klip seçilmesini engeller.
- **İsteğe Bağlı Android Alt Sistem Çubuğu Gizleme Ayarı (`SettingsProTab.tsx`, `models.ts`, `AdminPanel.tsx`, `ToolFlow.tsx`, `VideoEditor.tsx`):**
  - Video Düzenleyici açıldığında Android alt sistem gezinme çubuğu artık varsayılan olarak görünür kalır (`videoEditorHideNavBar: false`); tam ekran gizlemek isteyenler için **Ayarlar → Stüdyo → Video Düzenleyici → Alt Sistem Çubuğunu Gizle** anahtarı eklendi ve çizgisiz alt araç çubuğu korundu.

## [1.3.71] — Beta
- **Video Düzenleyici Alt Araç Çubuğu & Tam Ekran Alt Çizgi Düzeltmesi (`VideoEditor.tsx`, `ArmadilloReelDock.tsx`, `StudioDock.tsx`, `scripts/prepare-android.mjs`):**
  - Video Düzenleyici açıkken Android alt gezinme/hareket çubuğu (`SystemBarType.NavigationBar`) `BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE` kipiyle otomatik gizlenip çıkışta geri yükleniyor; böylece alttaki gri çizgi ve gereksiz alt boşluk kalktı.
  - `ArmadilloReelDock` yüksekliği `58 px → 52 px` olarak sıkılaştırılıp düğmeler alt kenara dengeli biçimde indirildi; üstteki belirgin yatay ayırıcı çizgi (`border-t`) ve çift tonlu şerit kaldırılarak `#08080A` koyu tuvalle kesintisiz bütünleştirildi (`StudioDock` dahil).
- **Uygulama İçi Güncelleme İndirme Metin Taşması Düzeltmesi (`SettingsScreen.tsx`):**
  - Güncelleme indirilirken dosya adındaki sürüm rakamının (`9` gibi tek hanenin) alt satıra düşmesine yol açan `break-all` sınıfı kaldırılarak tek satır `min-w-0 flex-1 truncate` düzenine geçildi; boyut, yüzde (`%69`) ve sürüm etiketi alanları `whitespace-nowrap font-mono-num` ile kilitlendi.

## [1.3.69] — Beta
- **Uygulama Geneli Harf Altı (Descender) Kırpılma Düzeltmesi (`StudioDock.tsx`, `ArmadilloReelDock.tsx`, `MultiTrackTimeline.tsx`, `StudioHeader.tsx`, `PreviewMonitor.tsx`, `WheelMenu.tsx`, `MorphTabBar.tsx`, `ExperimentalToolLauncher.tsx`, `JobOverlay.tsx`, `ToolFlow.tsx`, `SettingsScreen.tsx`, `WheelCustomizeModal.tsx`, `MainWheelCustomizeModal.tsx`):**
  - Video Düzenleyici alt çubuğu (`Klip`, `Filigran`) ve döner sinema tekerleğinde `p, g, y, ç, ş, ğ` harflerinin alt kısmını kesen `truncate + leading-none` birleşimleri `leading-[1.3] py-[1px]` ile düzeltildi.
  - Hızlı Çark dilim etiketleri, sekme çubuğu (`MorphTabBar`), zaman çizelgesi araç tepsisi, proje başlığı, işlem kartları (`JobOverlay`), kademeli başlatıcı (`ExperimentalToolLauncher`) ve kompakt araç kartlarındaki benzer sıkışık satır yükseklikleri uygulama genelinde temizlendi.

## [1.3.67] — Beta
- **Uygulama İçi Güncelleyici & Public Release Koruması (`MorphEnginesPlugin.java`, `githubUpdater.ts`, `build-apk.yml`):**
  - `MorphEnginesPlugin.java` içinde `downloadAndInstallApk` bağlantıları `github.com/husedogan/morphmobile/` yerine public `github.com/husedogan/morph/` reposuna yönlendirildi.
  - `githubUpdater.ts` içine `isValidApkBlob` (`≥ 1 MB` + `PK\x03\x04` ZIP/APK başlığı) doğrulaması, `/api/download-stream` için `text/html` / `application/json` reddi ve native Android'de harici tarayıcıya düşmeden uygulama içi `phase: 'error'` dönüşü eklendi.
- **Video Düzenleyici Filigran Konumlandırma & Boyutlandırma (`PreviewMonitor.tsx`, `VideoEditor.tsx`, `WatermarkPanel.tsx`):**
  - Önizleme filigran boyutları (görsel en-boy oranı, metin puntosu, kutu dolgusu ve 3×3 döşeme koordinatları) dışa aktarım tuvali (`buildWatermarkPngDataUrl`) ile birebir (`stageShortEdge`) eşitlendi.
  - Geçersiz `z-15`/`z-16` katman sınıfları düzeltildi, `setPointerCapture` ve dinamik kenar sınırı eklendi; doğrudan tuval üzerinde sağ alt köşe boyutlandırma tutamacı, iki parmakla büyütme/küçültme, `%20–%250` hassas ölçek kaydırıcısı, `−10% / 100% / +10%` ve **Ortala** düğmeleri eklendi.
- **Büyük Video Önizleme Popup Tasarımı (`ResultView.tsx`, `LibraryScreen.tsx`):**
  - Büyük/yüksek çözünürlüklü video önizleme uyarısındaki üst başlık çubuğu ve alt Paylaş/Kapat düğmeleri kaldırıldı; kartın sağ üst köşesine temaya uyumlu çerçeveli kapatma (`X`) düğmesi eklenerek bağımsız bildirim penceresine dönüştürüldü.
- **Yönetici Paneli Giriş Ekranı Yazı Kontrolü (`AdminPanel.tsx`, `StudioScreen.tsx`, `models.ts`, `libraryDb.ts`, `App.tsx`):**
  - **Yönetici Paneli → Tema & Görünüm** altına yalnızca yöneticiye özel **Giriş Ekranı Yazıları** kartı eklendi; *Çalışma Alanı* etiketi, ana başlık ve 1–2 satırlık alt açıklama bağımsız olarak veya tek dokunuşla açılıp kapatılabiliyor.
- **Güncelleme Düğmeleri & Yüksek Çözünürlüklü Uygulama Simgesi (`i18n.ts`, `SettingsScreen.tsx`, `public/morph-icon-1024.png`, `README.md`, `README.tr.md`):**
  - Ayarlar → Sistem → Güncellemeler bölümündeki *"APK İndir"* / *"İndirilen APK'yı Kur"* etiketleri **"Uygulamayı İndir"** / **"Uygulamayı Kur"** olarak sadeleştirildi.
  - GitHub profili ve repo sayfası için `1024×1024` çözünürlükte `public/morph-icon-1024.png` oluşturuldu ve `README.md` / `README.tr.md` üst bölümüne yerleştirildi.
- **YouTube Süre Hesaplama & Kesit Seç İndirme (`server.ts`, `linkMetadata.ts`, `mediaUrlResolver.ts`, `LinkDownloaderPro.tsx`, `linkDownloader.ts`, `MorphEnginesPlugin.java`):**
  - Web ve Android tarafında YouTube video süresi artık çok aşamalı sorgu (`ANDROID_VR 1.60.19` → InnerTube arama → `watch` HTML) ile bot duvarına takılmadan güvenilir biçimde hesaplanıyor; Kesit Seç paneli toplam süreyi otomatik dolduruyor, kesit uzunluğunu ve tahmini boyutu canlı güncelliyor.
  - Kesit Seç başlangıç/bitiş kutucukları kısayol girişlerini (`12`, `90`, `130`, `1.30`, `1:5` vb.) canlı `→ 00:00` önizlemesiyle gösterip onayda/odak çıkışında otomatik `00:00` (`sa:dk:sn` saatlik videolarda `00:00:00`) biçimine uyarlıyor ve video süresine sabitliyor.
  - YouTube kesit indirmelerinde HTTP 403 veren eski istemci sürümü `ANDROID_VR 1.60.19` ile güncellendi, `1080p60` çözünürlük ayrıştırması düzeltildi; sunucu FFmpeg hızlı giriş araması (`-ss` + `-t`) ve Android NewPipe/yt-dlp yerel FFmpeg kesit kırpma yedeği eklendi.
- **Video Önizleme & Düzenleyici İyileştirmeleri (`ResultView.tsx`, `LibraryScreen.tsx`, `PreviewMonitor.tsx`):**
  - Sonuç ve Kitaplık video önizleme uyarısı daha anlaşılır teknik dile güncellendi ve çerçeveli **"Sistem Oynatıcısında Aç"** düğmesi eklendi.
  - Video Düzenleyici en alt kaydırma kilidi tek parça özel simgeyle yenilendi ve durum uyarısı eklendi.
- **Android APK Derleme Kararlılığı (`.github/workflows/build-apk.yml`, `scripts/prepare-android.mjs`):**
  - Gradle önbellekleme, Google Maven Central aynaları (US/EU) ve 3 denemeli yeniden deneme döngüsü eklenerek Maven Central HTTP 429 derleme hataları giderildi.

## [1.3.61] — Beta
- **İşlevsel Hata Düzeltmeleri (`server.ts`, `VideoEditor.tsx`, `PreviewMonitor.tsx`, `autoCaptionEngine.ts`, `CropEditor.tsx`, `WatermarkPanel.tsx`, `projectStorage.ts`, `LibraryScreen.tsx`, `SettingsScreen.tsx`, `SettingsProTab.tsx`):**
  - Web QR tarayıcısında kamera erişimini engelleyen `Permissions-Policy: camera=()` başlığı `camera=(self)` olarak düzeltildi.
  - Video Düzenleyici özel saat `rAF` döngüsünde `setPlayhead` güncelleyici içine sızan yan etkiler `playheadRef` ile dışarı taşındı.
  - SRT/VTT altyazı dışa aktarımı `saveOrDownloadBlob` köprüsüne geçirilerek Android/Capacitor uyumu sağlandı ve hata bildirimi eklendi.
  - PNG kare dizisi dışa aktarımı ayrı gizli `<video>` elemanı kullanacak şekilde yeniden yazıldı; canlı oynatmayı duraklatır, aktif klip kırpma aralığını ve filtre/döndürme/çevirme efektlerini uygular.
  - `CropEditor` kenar çubuklarına dokunmatik sürükleme desteği (serbest ve oran kilitli) eklendi.
  - Normal Ayarlar sekmelerine sızan 8 deneysel anahtar (`expSettingsSearch`, `expDlSmartDetect`, `expDlErrorAdvisor`, `expArmadillo*`, `expVideoMobile*`) yalnızca Deneysel sekmesine taşındı.
  - Filigran özel logosu `localStorage` taşmasını önlemek için `<canvas>` üzerinden maks. 512 px olarak ölçeklendirildi.
  - `duplicateNleProjectIdb` oturum `blob:` URL kaydını kirletmeden doğrudan IndexedDB içinde kopyalama yapacak şekilde düzeltildi.
  - Ayrılmış sesli kliplerin `audioDetached` sessize alma kuralı tüm geçişlerde ve canlı oynatmada tutarlı hale getirildi; önizleme ses mini çubuklarında `audioClipTimelineDuration` kullanıldı.
  - Kitaplıkta silinen klasör etiketleri temizlendi ve toplu ZIP bildiriminde gerçek eklenen/atlanan dosya sayısı gösterildi.
- **Tasarım, Onay Diyalogları & Erişilebilirlik (`ResultView.tsx`, `StudioScreen.tsx`, `ProjectsModal.tsx`, `StudioDock.tsx`, `AutoCaptionPanel.tsx`, `MultiTrackTimeline.tsx`, `AudioProStudio.tsx`, `PdfAndArchiveProModal.tsx`, `focusTrap.ts` vb.):**
  - Kenarlıksız aksiyon butonlarına tutarlı kenarlık eklendi (düğme boyutlarına dokunulmadı), yatay kırpan şeritler `flex-wrap` düzenine geçirildi ve `StudioScreen` ölü prop'ları temizlendi.
  - Kitaplık 7+ gün temizliği, İndirme geçmişi/kuyruğu temizliği ve Video Projesi silme işlemlerine onay diyaloğu eklendi.
  - Tüm `<input type="range">` kaydırıcılarına `aria-label`, modal pencerelere `useModalFocusTrap` + `aria-label`, zaman çizelgesi kliplerine ve önizleme mini çubuğuna klavye erişilebilirliği eklendi.
- **Performans & Paket Boyutu (`App.tsx`, `VideoEditor.tsx`, `PreviewMonitor.tsx`, `src/assets/images/`):**
  - Video Düzenleyici dosya değişimi/kapanışında `clearAudioClipBlobs()` ve `clearProxyCache()` çağrısı eklendi.
  - `ChromaKeyCanvasOverlay` `rAF` döngüsü ve `applyLiveAudioDsp` 60fps `playhead` bağımlılıklarından ayrıştırıldı.
  - Ağır ekranlar ve modallar `React.lazy` + `Suspense` ile bölündü, büyük referans JPG dosyaları ~2 MB'tan 87 KB'a optimize edildi.

## [1.3.59] — Beta
- **İndirme Motoru, HLS/Ses Birleştirici & Sosyal Medya Çözücüleri (`server.ts`, `mediaUrlResolver.ts`, `linkMetadata.ts`):**
  - Sunucu FFmpeg HLS/ses birleştirme hattında `httpproxy` protokol izni, `audio` modunda gerçek MP3 çıktısı, başlangıç/bitiş kesme (`-ss`/`-to`), başlık erteleme ve `aac_adtstoasc` uyumsuz akışlarda otomatik yedek deneme eklendi.
  - `/api/probe-media` Master HLS akışlarında ilk varyant listesini yoklayarak gerçek süre ve tahmini dosya boyutu hesaplaması eklendi.
  - **SoundCloud** (MP3/HLS), **Dailymotion**, **Pinterest** (video/HD görsel), **Bluesky**, **Twitch Klipleri** ve herkese açık **Facebook** videoları için yerleşik çözücüler + canlı önizleme (oEmbed/API) desteği eklendi.
  - **Reddit** videoları için sesli HLS/DASH ses birleştirme ve `vxreddit.com` yedeği, **X/Twitter** için resmi syndication yedeği ve **YouTube** için güncel `ANDROID_VR` istemci sürümü eklendi.
- **Tarayıcı Yakala İyileştirmeleri (`server.ts`):**
  - `<base href>` altındaki iç içe `<iframe>` 404 hatası mutlak güvenli proxy tabanı (`PROXY_BASE`) ile giderildi; canlı ağ kaynağı taraması, medya oynatma olayı yakalama, sayfa içi medya taraması ve `window.open` yakalama eklendi.
- **Dosya Araçları & Güvenlik Cilası (`ToolFlow.tsx`, `FileActionsModal.tsx`):**
  - AES-256 dosya şifreleme minimum parola uzunluğu 6 karaktere çıkarıldı, uzun hızlı işlem etiketleri tek satır/tam sığacak biçimde düzenlendi ve kopyala düğmesi yalın kopyala simgesine geçirildi.

## [1.3.57] — Beta
- **Çoklu Katman Video, Geçişler, Chroma Key & Canlı Ses DSP (`VideoEditor.tsx`, `PreviewMonitor.tsx`, `MultiTrackTimeline.tsx`, `ffmpegOps.ts`, `liveAudioDsp.ts`, `autoCaptionEngine.ts`):**
  - `origin/main` üzerindeki çoklu katman ses yönlendirmesi, responsive düzen, geçiş alt-kare katmanı, canlı Chroma Key, canlı Web Audio DSP ve Android/çevrimdışı Otomatik Altyazı iyileştirmeleri `v1.3.57-beta` sürümünde birleştirildi.
- **Derleme, i18n & Önbellek İyileştirmeleri (`i18n.ts`, `audioEngine.ts`, `proxyEngine.ts`, `vite.config.ts`):**
  - Eksik `LinkDownloadTitle` ve `CustomizeWheel` TR/EN i18n anahtarları eklendi.
  - `clearAudioClipBlobs()` ve `clearProxyCache()` bellek temizleme yardımcıları eklendi.
  - `vite.config.ts` `__dirname` → `import.meta.dirname` geçişi yapıldı ve büyük referans JPG'ler PWA precache dışına alındı.

## [1.3.55] — Beta
- **Video Editörü Kapsamlı Düzeltmeleri (37 İşlevsel Hata · 11 UX/Erişilebilirlik İyileştirmesi):**
  - Atomik `{entries, index}` Geri Al / İleri Al (`Undo/Redo`), duraklatma anında canlı `playhead` senkronu, varsayılan dışa aktarımda `JobOverlay` ilerleme/iptal + doğrudan `ResultView` açılışı.
  - FFmpeg WASM 5 dk watchdog, çok aşamalı export'ta 3× RAM kopyasının kaldırılması, MP4/MOV `-movflags +faststart`, tek klip GIF `palettegen`/`paletteuse`, zaman çizelgesi miksli MP3 ayıklama, tam efektli Snapshot, MKV'de `hvc1` engeli ve `[QA-DIAG]` temizliği.
  - `.morph` kaynak video bağlama, `<4sn` scrub tabanı, ters klip kenar kırpma, V1 korumalı `syncAudioForVideoTrim`, birleşik `canDeleteVideoClip`, `playbackRate` destekli ses ayırma, 3D `.cube` LUT gri köşegen örneklemesi, `blur`/`crop`/`orig` kırpma WYSIWYG önizlemesi, Fade In/Out + T1 metin animasyon/hizalama önizlemesi, hız ripple + birleşik Reverse, `2×/3×/4×` loop seçici, `StudioHeader` kısa kenar `resTag`, `proxyEngine` LRU + `revokeObjectURL`, `sessionDraftDb` `onblocked`/timeout.
  - 360px/yatay min `36px`/`44px` dokunma hedefleri, `text-white/65+` kontrast, `Armadillo` `9px` mikro etiketler, klip sıralama (`Önceye/Sonraya Al`), T1 hizalama & süre kontrolleri, ARIA + odak halkaları ve `.morph-scroll-fade-x`.
- **Ayarlar Sekmesi İşlevsel, Ölü Kontrol & Tasarım Düzeltmeleri (`SettingsScreen.tsx`, `SettingsProTab.tsx`, `MorphTabBar.tsx`, `themes.ts`, `AdminPanel.tsx`, `LinkDownloaderPro.tsx`):**
  - Ölü `quickEnginePicker`, `expSnifferInAppBrowser` ve `expSnifferMiniPreview` anahtarları kaldırıldı; `dlTokenRefresh`, `expSnifferNativeFetch`, `expSnifferHlsMux` ve boş SponsorBlock `[]` gerçek tüketici davranışına bağlandı.
  - Normal Sistem sekmesine Depolama / Kitaplık / Video Projeleri eklendi; Sunucu rozeti gerçek test durumuna bağlandı; Admin/Deneysel şifre kapısı hatalı girişte açık Deneysel sekmesini kilitlemiyor ve kilitlenme süresini kontrol ediyor; Deneysel Sıfırla ve Arama dizini eksikleri giderildi; Basit Mod güncelleme kilidi ve Kitaplık Temizleme onayı + `await` eklendi.
  - `AdminPanel` JSON içe aktarma tüm geçerli `Prefs` anahtarlarını koruyacak şekilde genişletildi (`concurrentFragments` `1..8`).
  - `Dark + Monokrom` temada `--accent-ink` / `--accent-single-ink` `#09090B` kontrastına düzeltildi; masaüstü `MorphTabBar` pasif sekme etiketleri ve odak halkası düzeltildi; 5 slider `--slider-pct` yapısına geçirildi; eksik `aria-label`, `role="switch"` ve `36px+` dokunma hedefleri tamamlandı.

## [1.3.53] — Beta
- **Yönetici Paneli Cihaz Yeterliliği & Tanılama (`AdminPanel.tsx`, `serverApi.ts`, `projectStorage.ts`):**
  - `checkServerHealth` isteğine `AbortController` zaman aşımı, `openNleDatabase()` içine `onblocked`/timeout koruması, tüm tanılama adımlarına adım bazlı timeout ve `runEightDiagnostics` fonksiyonuna `try/finally` eklendi; Tanı sekmesine geçildiğinde cihaz yeterliliği analizi otomatik başlatılıyor.
- **Büyük Video Oynatma & Android WebView Bellek/Çözücü Koruması (`prepare-android.mjs`, `filmstripEngine.ts`, `VideoEditor.tsx`, `PreviewMonitor.tsx`, `ToolFlow.tsx`, `LibraryScreen.tsx`, `ResultView.tsx`, `App.tsx`, `sessionDraftDb.ts`):**
  - Android manifest'e `largeHeap="true"` + `hardwareAccelerated="true"`, WebView'e `setMediaPlaybackRequiresUserGesture(false)` eklendi.
  - Filmstrip eşzamanlı çözücü sayısı `1`'e indirildi (`preload="metadata"`), büyük video oynatılırken arka plan filmstrip çözümlemesi duraklatıldı ve ikincil poster/thumbnail çözücüleri hafifletildi/devre dışı bırakıldı.
  - Video Düzenleyici önizlemesine hata yakalama + tek dokunuşla **Hızlı Proxy Oluştur & Oynat** kurtarma ekranı; Kitaplık ve Sonuç ekranlarına native `file://` Range önceliği + **Cihaz Oynatıcısında Aç** butonu eklendi; taslak IndexedDB sınırı `120 MB` / `256 MB` olarak dengelendi.
- **Tüm Ekranlarda Sayfa Genişleme / Pinch-Zoom Kilidi (`index.html`, `src/index.css`, `prepare-android.mjs`):**
  - `viewport` (`maximum-scale=1.0, user-scalable=no`), `html, body` (`touch-action: manipulation`) ve Android WebView (`setSupportZoom(false)`, `setBuiltInZoomControls(false)`, `setDisplayZoomControls(false)`) ile iki parmakla sayfa büyümesi engellendi.

## [1.3.51] — Beta
- **53 Maddelik Mobil Öncelikli Tasarım & UI/UX Cilası (7 Kritik · 23 Yüksek · 17 Orta · 6 Düşük):**
  - **Video & Ses Stüdyosu:** Renk araç çubuğu ve Kesme menüsü 360px taşmaları giderildi; tüm `<24px` zaman çizelgesi/önizleme tutamaçlarına geniş dokunmatik alan eklendi; `StudioHeader` butonları ve `ArmadilloReelDock` alt safe-area zemini eşitlendi; çelişkili çift Lift/Gamma/Gain kaldırıldı; `AudioProStudio` `.morph-studio-dark`, `touch-action: none` dikey EQ ve `pb-safe` footer ile yenilendi; `--ve-dock-icon` & `--ve-dock-font` `StudioDock`'a bağlandı.
  - **Çekirdek, Kitaplık & Çarklar:** 360px çoklu dosya satırı, Kitaplık 6'lı ızgara ve renk noktaları, Yelpaze etiket taşması, Çark modal alt butonları, `JobOverlay` kapsül iptali, Toast/ErrorView katman sırası, yatay safe-area koruması ve tam ekran PDF modal sarıcıları düzeltildi.
  - **Görsel, PDF & Belge Modalları:** Koyu temada görünmez imza silme `×` butonu, 200 KB kırpma uyarı kontrastı, PDF çizim çubuğu taşması, `ImageDevelopPanel` %50 donuk slider dolguları, `CropEditor` & `ToolFlow` klavye/safe-area uyumu, `ImageProStudioModal` kaydırılabilir 5 sekme + Açık Tema dama tahtası ve `DocumentViewerModal` sarılabilir `Kaydet` çubuğu tamamlandı.
  - **Ayarlar, İndirici, Admin & CSS:** Tüm alt pencereler `var(--morph-safe-*)`'a geçirildi; Açık Tema & Monokrom Koyu kontrast hataları (`var(--accent-single-ink)`, `dark:` tonları) giderildi; global `.morph-slider` dokunmatik alanı `36px`'e genişletildi; 360px Türkçe segman/ızgara taşmaları ve tek dokunuş Pro switch ergonomisi düzeltildi.

## [1.3.49] — Beta
- **Video Düzenleyici Ekran Kırpma & 21 Video/Ses Stüdyosu Düzeltmesi (`VideoEditor.tsx`, `PreviewMonitor.tsx`, `MultiTrackTimeline.tsx`, `AudioProStudio.tsx`, `ffmpegOps.ts`, `videoTimelineEngine.ts`, `mediaLibraryEngine.ts`):**
  - Ekran üstü kırpma katmanı `z-25` seviyesine çıkarıldı, `44×44px` köşe ve `36px` kenar dokunmatik tutamaçları (`touch-none`, `setPointerCapture`, `pointercancel`), canlı `clipPath` önizlemesi ve tek/çoklu klip FFmpeg export uyumu eklendi.
  - Çoklu-video/PiP proje yüklemesinde ikincil medya blob'larının silinmesi, `<video onPause>` kaynaklı boşluk/ters/bumerang oynatma durması, tek-klip export'ta `muted`/`audioDetached`/`volume`/`reversed` yok sayılması, sessiz videoya kısa ses ekleyince videonun kesilmesi (`apad`), ters `fitMode='crop'` çözünürlük hesabı, Undo/Redo ref senkronizasyonu ve `AudioProStudio` `AudioContext`/rAF sızıntıları giderildi.
- **16 Çekirdek, Gezinme & Ayarlar Düzeltmesi (`App.tsx`, `JobOverlay.tsx`, `SettingsScreen.tsx`, `LibraryScreen.tsx`, `ResultView.tsx`, `ExperimentalToolLauncher.tsx`):**
  - `JobOverlay` Geri tuşundan sonra tekrar genişletilememe hatası, aktif iş sayaç sıfırlanması / Wake Lock çırpınması, 13 İndirme Kalkanı modülünün 4. fazının (`11–13`) görünmemesi, Deneysel mod açıkken Admin Panel'in boş açılması, donanım Geri tuşu modal öncelikleri ve Android `nativeUri` Kitaplık/ResultView desteği düzeltildi.
- **18 Görsel, PDF, Belge & ToolFlow Düzeltmesi (`PdfAndArchiveProModal.tsx`, `PdfCanvasViewer.tsx`, `DocumentViewerModal.tsx`, `CropEditor.tsx`, `ImageProStudioModal.tsx`, `ImageDevelopPanel.tsx`, `ToolFlow.tsx`, `imaging.ts`, `processor.ts`, `pdfProExtras.ts`, `officeOps.ts`, `sessionDraftDb.ts`):**
  - PDF Filigran Türkçe/Unicode çökmesi `DejaVuSans.ttf` + `fontkit` ile düzeltildi; `PdfCanvasViewer` $O(N^2)$ küçük resim döngüsü ve >60 sayfalık PDF kesilmesi giderildi; `CropEditor` serbest piksel girişi + 4096px uyumu, `ImageProStudioModal` önbellek temizliği, `DocumentViewerModal` >200 KB kırpma koruması ve `sessionDraftDb` `onabort`/`db.close()` güvenliği eklendi.
- **22 İndirici, Android Native Köprü & Güvenlik Düzeltmesi (`MorphEnginesPlugin.java`, `prepare-android.mjs`, `linkDownloader.ts`, `morphEnginesBridge.ts`, `nativeBridge.ts`, `LinkDownloaderPro.tsx`, `AdminPanel.tsx`):**
  - Geçerli `.morphpart` devam noktalarının silinmesi önlendi; `yt-dlp` SponsorBlock/Altyazı string aktarımı, çok parçalı HTTP `206` doğrulaması, gerçek `hlsResume`, anında soket/havuz iptali, cross-origin hassas header temizliği, `prepare-android.mjs` Groovy şifre kaçışı, `MorphDownloadService` `stopSelf()`, ve `AdminPanel` `proDlDebridApiKey` maskelemesi tamamlandı.

## [1.3.47] — Beta
- **Video Düzenleyici — Armadillo Çark + Kademeli Başlatıcı Uyumu, Bağlı Ses Makası & Kompakt Boyutlandırma (`VideoEditor.tsx`, `MultiTrackTimeline.tsx`, `PreviewMonitor.tsx`, `StudioHeader.tsx`, `models.ts`, `themes.ts`):**
  - Kademeli Başlatıcı açıkken Video Düzenleyici'nin normal 8 sekmeli alt araç çubuğu artık 2 butonlu şeride dönüşmüyor ve Armadillo çarkı pasife düşmüyor; Kademeli Başlatıcı yalnızca Armadillo çarkı devreye girip dokunulduğunda (ve Video Düzenleyici kapsamı aktifse) açılıyor.
  - Bağlı ses uyarısı `"Ses videoya bağlı"` şeklinde kısaltıldı; uyarı göründüğünde zaman çizelgesi araç çubuğunda diğer butonlarla aynı boyutta, özel ses dalgası + makas SVG simgeli bağlamsal **Sesi Ayır** butonu beliriyor (kullanılmazsa otomatik kayboluyor).
  - Kontrol düğmeleri, alt sekme yüksekliği, renk kutucukları ve filigran ızgarası için daha kompakt alt sınırlar (`26px` / `32px` / `24px` / `28px`) tanımlanıp CSS değişkenleriyle (`--ve-tl-btn`, `--ve-tl-bar-h`, `--ve-tl-inner`) tüm editör bileşenlerine bağlandı.
- **Kademeli Başlatıcı — Titremesiz Yelpaze, Kırpılmayan Akordeon & Araç İkonları (`ExperimentalToolLauncher.tsx`, `models.ts`, `App.tsx`, `ToolFlow.tsx`):**
  - Çift Katmanlı Yelpaze'de sabit yükseklikle titreşim giderildi, dikey boşluk sıkılaştırıldı, araç açıklaması alt şerit üzerinde kaymasız yerinde gösterildi ve tüm etiket modları korundu.
  - Mobil pencere yüksekliği (`92dvh`) ve iç boşluklar dengelenip uzun video aracı açıklamaları kısaltılarak **Kademeli Akordeon** açılışında en alttaki **Dosya & Tüm Araçlar** kartının kırpılması önlendi.
  - Tüm sunucu araçlarına özgün simgeler atandı (`Videoyu Böl` için `SquareSplitHorizontal`), ölü `video_to_gif` / `video_frames` kimlikleri `video_convert` / `video_snapshots` olarak düzeltildi.
- **Açılır Çark Tasarımı — Akıllı Bilgi Notu & Blurlu Ortalanmış Uyarı (`SettingsScreen.tsx`, `MainWheelCustomizeModal.tsx`, `WheelCustomizeModal.tsx`, `App.tsx`):**
  - Kademeli Başlatıcı yalnızca bazı menülerde aktifken klasik çarkın açık kaldığı alanları gösteren dinamik tek satırlık bilgi notu eklendi.
  - Tüm menüler Kademeli Başlatıcı ile değiştirildiğinde (Ayarlar ve özelleştirme pencerelerinde) tasarım kartlarının üzeri bulanıklaştırılıp pasifleşiyor ve uyarı doğrudan tam ortada gösteriliyor; Kademeli Başlatıcı kapalıyken hiçbir not görünmüyor.
- **Ayarlar, Toplu Yeniden Adlandırma & Native Kayıt Cilası (`SettingsScreen.tsx`, `ToolFlow.tsx`, `ResultView.tsx`, `LibraryScreen.tsx`):**
  - İndirme Kalkanı ve Deneysel İndirici modül başlıklarının sağ üstüne tek dokunuşla **Tümünü Seç** (`ListChecks`) ikon butonu eklendi.
  - Toplu Yeniden Adlandırma **Harf Düzeni** modern 4 bölmeli tek satır segmente (`Aa | aa | AA | a-b`) geçirildi, seçenek ızgaraları simetrik hale getirildi ve 11 araçtaki kullanılmayan `[ T ]` etiket düğmesi kaldırıldı.
  - Native Android kayıt etiketleri **`Klasöre Kaydet`** / **`ZIP Kaydet`** ve `FolderDown` simgesiyle güncellendi.

## [1.3.45] — Beta
- **Yönetici Paneli 2 Aşamalı Doğrudan Giriş & Tema Sadık Bildirimler (`SettingsScreen.tsx`, `AdminSunsetVault.tsx`):**
  - Yönetici Paneli artık **Ayarlar → Sistem → `Morph` sürüm satırına 2 sn uzun basma** → `PIN` → `ikinci anahtar` ile 16 haneli kod kopyala/yapıştır adımı olmadan doğrudan açılıyor.
  - Geri sayım bildirim çubuğu sabit renk yerine tema değişkenlerine (`--surface` / `--ink` / `--line`) geçirildi.
- **Video Editör `··· → Sesi Ayır`, Kesilmeyen Toast & Dar Ses Kartı Cilası (`VideoEditor.tsx`, `EditorPopups.tsx`, `PreviewMonitor.tsx`, `MultiTrackTimeline.tsx`):**
  - Klip / bağlı ses `···` hızlı menüsüne doğrudan **"Sesi Ayır (Bağımsız Ses Kartı)"** aksiyonu eklendi; üst bildirim çubuğundaki `truncate` (`...`) kesilmesi kaldırıldı.
  - Çok dar (`< 104 px`) ses kartlarında trim tutamaçları `6 px` genişliğe indirilip `< 84 px` kartlarda `···` düğmesi gizlenerek gövde sürüklemesinin her genişlikte güvenle taşıma yapması sağlandı.
  - Dışa Aktarma alt penceresinin `z-index`'i (`z-[110]`) ve alt safe-area boşluğu artırılarak alt araç çubuğuyla dokunma çakışması giderildi.

## [1.3.43] — Beta
- **Native FFmpeg Köprüsü (`H-1` · `prepare-android.mjs`, `MorphEnginesPlugin.java`, `morphEnginesBridge.ts`, `nativeBridge.ts`, `ffmpegOps.ts`, `AdminPanel.tsx`):**
  - `io.github.junkfood02.youtubedl-android:ffmpeg:0.18.1` + ProGuard keep kuralları Android yapısına eklendi; `MorphEnginesPlugin` içine `getNativeFfmpegStatus`, `ffmpegRun` (gerçek OS süreci `ProcessBuilder`, `LD_LIBRARY_PATH`, satır satır `ffmpegProgress` akışı) ve `ffmpegCancel` eklendi.
  - `execSingle` Android cihazda native FFmpeg köprüsünü önceliklendiriyor, web/desteklenmeyen durumlarda WASM yedeğine sorunsuz düşüyor; native yolda 350 MB WASM bellek sınırı kaldırıldı.
  - Yönetici Paneli → Tanı kartına canlı **`native hızlandırma: aktif/pasif`** göstergesi eklendi.
- **Instagram Reels Video Çözümleme (`U-1` · `mediaUrlResolver.ts`, `linkDownloader.ts`):**
  - Reels + video/ses modunda kapak görseline (`.jpg` / `display_url`) düşülmesi engellendi; dahili motor yalnızca kapak bulursa yerel `yt-dlp` motoruna devrediyor.
  - Android'de Instagram bağlantıları için motor sırası `ytdlp_native → builtin` olarak önceliklendirildi ve `getWebViewCookie` çerezi `downloadWithYtDlp`'ye güvenli biçimde (loglamadan) aktarılıyor.
- **Timeline Dikiş Geçiş Rozeti (`U-2` · `MultiTrackTimeline.tsx`):**
  - V1/V2 klip dikişlerindeki geçiş rozetleri `z-30` trim tutamaçlarının üstüne (`z-40`) çıkarıldı, `onPointerDown`/`onTouchStart` izolasyonu ve `44×44 px` genişletilmiş dokunma alanı eklendi.
- **Bağlı Video Sesi Senkronu & Dar Ses Kartı Sürükleme Koruması (`U-3`, `U-4` · `VideoEditor.tsx`, `MultiTrackTimeline.tsx`):**
  - `orig:` bağlı video sesi üzerindeki trim/taşıma/menü etkileşimlerinde sessiz otomatik koparma (auto-detach) kaldırıldı; ses yalnızca bilinçli **"Sesi Ayır"** aksiyonuyla ayrılıyor.
  - Dar ses kliplerinde (`< 96 px`) trim tutamaçları daraltılıp `< 64 px` seçili olmayan kartlarda gizlenerek gövde sürüklemesinin her zaman kırpma yerine taşıma yapması sağlandı.

## [1.3.41] — Beta
- **Seçilebilir PDF & Tüm Blob İndirmeleri İçin Native Kayıt (`L-5` · `DocumentViewerModal.tsx`, `PdfCanvasViewer.tsx`, `VideoEditor.tsx`, `AdminPanel.tsx`):**
  - Android WebView'da sessizce dosya yazmayan ham `<a download>` + `blob:` indirmeleri kaldırılıp tüm çıkışlar `saveOrDownloadBlob` (native `Download/Morph` → `Documents/Morph` → app-External yazıcı) yoluna bağlandı; başarı bildirimi yalnızca gerçek disk yazımı tamamlandığında gösteriliyor.
- **NLE Zaman Çizelgesi Taslak Ezilme Düzeltmesi (`C-1` · `VideoEditor.tsx`):**
  - `handleLoadedMetadata` içinde `<video>` metadata yüklendiğinde geri yüklenmiş IndexedDB taslağının `createInitialNleProject` ile tek klibe ezilmesini engelleyen `draftRestoredRef` koruması eklendi; bölünmüş klipler ve V2/PiP katmanları `force-stop` sonrası korunuyor.
- **Android WebView COOP/COEP Zamanlama Düzeltmesi & Tanı Telemetrisi (`H-1` · `prepare-android.mjs`, `AdminPanel.tsx`):**
  - `MainActivity.onCreate` içinde `this.bridge.setWebViewClient(isolatedClient)` sonrası ilk `https://localhost` yüklemesi durdurulup izole istemci üzerinden yeniden yüklenerek top-level dokümanın COOP/COEP başlıklarıyla gelmesi hedeflendi; Yönetici Paneli Tanı çıktısına canlı `COI` / `SAB` bayrakları eklendi. *(Not: Gerçek cihaz ölçümü yapılana kadar kesin hızlanma katsayısı iddia edilmez.)*

## [1.3.39] — Beta
- **Android WebView & Web COOP/COEP + Çok İş Parçacıklı FFmpeg (`R-1 / H-1` · `prepare-android.mjs`, `server.ts`, `ffmpegOps.ts`):**
  - Android `MainActivity` `BridgeWebViewClient` katmanında `https://localhost` yanıtlarına `Cross-Origin-Opener-Policy: same-origin` ve `Cross-Origin-Embedder-Policy: credentialless` başlıkları enjekte edilerek cihaz WebView'ında `crossOriginIsolated` + `SharedArrayBuffer` → `@ffmpeg/core-mt` etkinleştirildi.
  - Express SPA sunucusunda (`/api/*` hariç) aynı COOP/COEP başlıkları eklendi.
- **Markdown→PDF Seçilebilir Türkçe Unicode Metin (`L-5` · `pdfProExtras.ts`, `DocumentViewerModal.tsx`, `public/fonts/DejaVuSans.ttf`, `vite.config.ts`):**
  - Gömülü OFL `DejaVuSans.ttf` + `@pdf-lib/fontkit` ile Markdown→PDF çıktıları artık gerçek **seçilebilir ve aranabilir vektörel metin** (`ğ, Ğ, ü, Ü, ş, Ş, ı, İ, ö, Ö, ç, Ç` tam destekli) olarak üretiliyor; yükleme hatası durumunda bellek sınırlı sayfa-sayfa tuval yedeği korunuyor.
- **Oturum & NLE Taslağı Sağlamlaştırma (`C-1` · `sessionDraftDb.ts`, `VideoEditor.tsx`):**
  - Taslak boyut sınırları 500 MB tekil / 1 GB toplam olarak genişletildi, `break` → `continue` ve `navigator.storage.persist()` eklendi.
  - Aktif NLE zaman çizelgesi taslağı IndexedDB'ye 1.5 sn debounce + `visibilitychange`/`pagehide` flush ile kaydedilip soğuk başlangıçta geri yükleniyor; kullanıcı *"Kaydetmeden Çık"* veya *"Kaydet & Çık"* seçtiğinde taslak temizleniyor.
- **Video Ters Çevirme (`L-13` · `ffmpegOps.ts`):** 20 sn üzerindeki kliplerde sessiz kırpma yerine çıktı adı `-reversed-20s.mp4` olarak işaretleniyor.
- **Depo Temizliği:** Birleştirilmiş 4 eski uzak dal (`fix/qa-regressions-v1.3.37`, `feat/c1-nle-draft-recovery`, `fix/qa-open-findings`, `qa/video-fixes`) temizlendi.

## [1.3.37] — Beta
- **Kalıcı Oturum Taslağı & Bellek Koruması (`C-1` · `sessionDraftDb.ts`, `App.tsx`, `filmstripEngine.ts`, `ffmpegOps.ts`):**
  - Seçili dosyalar IndexedDB (`morph_session_draft_v1`) üzerine otomatik kaydedilip arka plana geçişte (`visibilitychange`/`pagehide`) anında flush edilir; süreç öldürülüp yeniden açıldığında seçili dosyalar geri yüklenir ve *"Kurtarılan taslak yüklendi"* bildirimi gösterilir.
  - Filmstrip önbellek sınırı (`260 → 120`) ve ölçeği düşürüldü; FFmpeg WASM işçisi 45 sn boşta kaldığında otomatik sonlandırılarak RAM serbest bırakılır.
- **FFmpeg Çok İş Parçacıklı Yükseltme & Hızlı Ses Ayıklama (`H-1` · `ffmpegOps.ts`, `vite.config.ts`):**
  - `SharedArrayBuffer` + `crossOriginIsolated` ortamlarında `@ffmpeg/core-mt` otomatik yüklenir (`COOP/COEP credentialless` başlıkları eklendi).
  - Video→ses çıkarımında `-discard:v all` ile video karelerinin gereksiz çözülmesi atlanır.
- **QA Audit Kapanışları (`M-2..M-12`, `L-2..L-13`, `O-1`/`O-2`):**
  - **Ses & Video:** `audio_join` sample-rate/kanal normalizasyonu, `video_join` ortak çözünürlük/fps + sessiz klip ses kanalı, `audio_normalize` `loudnorm=I=-14` + giriş biçimini koruma, `audio_speed` gerçek örnekleme hızı tespiti, `audio_channels` geçersiz değer reddi, ID3 kapak `URL.revokeObjectURL` sızıntı temizliği, TR/EN FFmpeg hata mesajları, `video_mute` güvenli kodlama, `video_reverse` bellek koruması, `video_boomerang` özel süre desteği, `estimateOutputFileSizeBytes` çözünürlük ölçekleme düzeltmesi.
  - **PDF & Ofis:** Döndürülmüş PDF sayfalarında doğru açılı annotasyon yakımı + gerçek hata raporlama, Markdown→PDF Türkçe karakter (`ğ, ş, ı, İ, ö, ü, ç`) koruması, `PDF_SPLIT` ardışık numaralandırma, PDF form dropdown/radio + `flatten` hata raporlama, metinsiz XLSX/ODS/PPTX mojibake koruması, `doc_to_html` ODS/XLS tablo desteği, XLSX boolean/error hücre koruması, 15+ haneli kimliklerin string korunması, küçülmeyen çıktılarda `-unchanged` etiketleme.
  - **UI & Native:** Tüm arama alanlarında tek `×`, Ayarlar aramasında sonuç sayısı + `"Git"` CTA + `Enter` desteği, `44×44 px` erişilebilir dokunma hedefleri, `POST_NOTIFICATIONS` isteminin oturumlar arası kalıcı tek seferlik kontrolü ve çakışan indirmelerde okunabilir `(2)` adlandırması.

## [1.3.35] — Beta
- **Video Editör Gerçek Kırpma Kilidi, Bağlı Ses & Akıcı Zaman Çizelgesi Zoom (`VideoEditor.tsx`, `MultiTrackTimeline.tsx`, `videoTimelineEngine.ts`):**
  - Bölünen/kırpılan kliplerin sınırları kilitlenerek dışa sürüklemede kesilen sahnelerin geri gelmesi tamamen önlendi; oynatma kırpılmış klip bitiminde 60fps `rAF` korumasıyla tam duruyor ve ses klibi ayrıca seçilmediği sürece video ile senkron kırpılıyor.
  - Video klibin sol/sağ tutamaçları kırpma yerine **`%25 – %800` (`0.25×`–`8×`)** akıcı zaman çizelgesi yakınlaştırma/uzaklaştırma kontrolüne bağlandı; üst süre cetveli uzaklaştırmada dahi ekranın tam genişliğinde ve sabit (`sticky`) kalarak mevcut zoom'a göre `HH:MM:SS` → `MM:SS` → salise → milisaniye (`MM:SS.mmm`) hassasiyetinde güncelleniyor.
- **Teknik Telemetri Yeniden Tasarımı (`JobOverlay.tsx`):**
  - Yönetici panelinden açılan teknik telemetri görünümü sadeleştirildi: hız, veri boyutu, geçen süre ve kalan süre tek düzenli özet kartında; motor, aşama kodu, HTTP durumu ve işlem kayıtları ise varsayılan kapalı, isteğe bağlı açılır **Teknik Ayrıntılar** bölümünde sunuluyor.
- **Çift Katmanlı Yelpaze & Çark/Ayarlar Cilalaması (`ExperimentalToolLauncher.tsx`, `SettingsScreen.tsx`, `SettingsProTab.tsx`, `StudioScreen.tsx`, `wheelShapeGeometry.tsx`, `models.ts`):**
  - Çift Katmanlı Yelpaze başlatıcıdaki `< 1/2 >` ikinci sayfa bölünmesi kaldırıldı; tüm alt araçlar tek yay üzerinde çakışmadan gösteriliyor.
  - Dil seçici `TR / EN` olarak kısaltıldı; çark dış/iç ızgaraları 12 dengeli seçeneğe indirildi, yeni **Pusula** iç tasarımı eklendi ve Auto eşleşmeleri aktif ikonlarla güncellendi.
  - **Ayarlarda Arama** varsayılan açık yapıldı; *Ortam Işığı (Aurora)*, *İşlem Penceresi Detayı*, *Platform Tanıma* ve *Hata & Yedek Motor Danışmanı* ilgili sekmelere taşındı, Deneysel'deki çift kapsül kopyası ile ana ekrandaki yedek Entegre Motorlar kartı kaldırıldı.
- **Dokümantasyon:** `README.md` güncel İngilizce sürüme yenilendi, Türkçe `README.tr.md` eklendi ve geçici `GITHUB_AKTARIM.md` kaldırıldı.

## [1.3.33] — Beta
- **Video Editör QA Düzeltmeleri (qa9 → qa20, `VideoEditor.tsx`, `PreviewMonitor.tsx`, `MultiTrackTimeline.tsx`, `ffmpegOps.ts`, `textFonts.ts`, `App.tsx`):**
  - **Geometri & Sündürme:** Kırp/uzat ve dışa aktarmada anamorf esneme giderildi (`scale=decrease + pad + setsar=1`, önizleme ve export ortak geometri/çözünürlük sınırı).
  - **Zaman Çizelgesi & V2:** Trim sırasında süre büyümesi durduruldu (`canvasDuration` kuralı), V2 satır yüksekliği V1 ile eşitlendi (52 px) ve gerçek zaman ölçeği korundu.
  - **Çevrimdışı Gömülü Fontlar & WYSIWYG Alt Yazı:** Google Fonts bağımlılığı kaldırılıp 16 `.woff2` font APK içine gömüldü (`public/fonts/`), alt yazı ölçek/dolgu/kontur oranları önizleme ve dışa aktarma ile eşitlendi.
  - **Kadraj Karartma & Proje Medya Bağlama:** 9999 px gölge yerine 4 dikdörtgen kadraj karartması eklendi; kayıtlı proje açılınca export, snapshot ve autosave artık açılış dosyasını değil **açık projenin kendi medyasını** kullanıyor (`projectSourceFileRef`).
  - **Kare Yakala (1080×1920 OOM) & Hata Sonrası Proje Koruma:** Snapshot için hafif geometri grafiği + sıfır wasm bellekli `<video>` → `<canvas>` yedeği eklendi; hata diyalogu kapatıldığında `<VideoEditor>` unmount edilmeden açık proje birebir korunur ve gerçek worker hata mesajı (`errorText()`) gösterilir.

## [1.3.31] — Beta
- **Aşama A — Akıllı Bağlantı Türü, Post/Shorts Metadata & `.morphpart` Temizliği (`Y15`, `Y2`, `Y16`, `Y1`, `Y7`):**
  - `resolveLinkKind(url)` + `LinkKind` eklendi; bilinen sosyal/video platformları doğrudan dosya uzantısı kontrolünden önce tanınır (`Y2`), `youtube.com/post/*` bağlantıları **"Gönderi"** olarak algılanıp yalnız **Kapak Görseli** moduna kilitlenir (`Y15`), URL değişince eski metadata anında sıfırlanır.
  - Shorts için `youtube.com/oembed` + `noembed` + `NewPipe`, Post için `og:title`/`og:image` ayrıştırma eklendi; metadata alınamazsa ham URL başlık yerine yazılmaz ve `"süre bekleniyor"` asılı kalmaz (`Y16`).
  - Başarılı indirme/mux tamamlanınca ve uygulama açılışında öksüz `.morphpart` / `morphpart-*.json` dosyaları otomatik temizlenir (`Y1`, `Y7`).
- **Aşama B & C — Çark Özelleştirme İzolasyonu, Halka Taşması & Aura → 8gen (`C1`, `C2`, `C3`, `C4`, `C5`, `C9`, `C10`):**
  - Görünüm modu (`modeConvert`/`modeTools`/`modeActions`) ve çark tasarımı (`styleConvert`/`styleTools`/`styleActions`/`styleMain`) her çark için izole edildi + **"Tümüne Uygula"** kısayolu eklendi (`C2`, `C3`); `Araçlar` sekmesine Hızlı Araçlar çarkı öğeleri eklendi (`C1`).
  - **"Öne Çıkardıklarım"** modunda işaretli öğeler artık yalnız parlak çizilir, pasif/çizgili çizim kaldırıldı (`C4`); **"Tümünü Çarka Ekle"** modunda gereksiz seçim listesi gizlendi (`C5`).
  - `Tümü` modunda ve tüm stillerde halka başına üst sınır (altıgen 6, sekizgen/daire 8) + sayfalama (`1 / 2 ▸`), opak dilimler ve alt gezinme çubuğu üstünde güvenli yarıçap eklendi (`C9`, `B5`, `B12`, `B13`).
  - **Aura kaldırıldı → 8gen eklendi (`C10`):** Sekizgen iç halka, düz kenarlar, açılı kılavuzlar ve sekizgen kontur ikonu; mevcut Aura kullanıcıları tek seferlik bildirimle otomatik `8gen`'e geçirilir.
- **Aşama D & E — Arayüz Ölçüleri, Gezinme & Dönüştürme Düzeltmeleri (`B1`, `B2`, `B4`, `B6`, `B7`, `B8`, `B9`, `B10`, `B11`, `C6`, `C7`, `C17`, `C18`, `Y4`, `Y5`, `Y6`, `Y8`, `Y12`, `Y13`):**
  - `Dışa Aktar` düğmesine 24dp yatay boşluk (`px-6`), 50dp yükseklik ve işlem sırasında `disabled + spinner` eklendi (`B1`, `B10`); `Özelleştir` düğmesi 48dp, özelleştirme listesi alt boşluğu genişletildi (`B2`, `B4`).
  - Basit Mod alt dock'u eşit `weight=1` ve 52dp yapıldı (`B6`), Basit Mod tema kartına aktif tema rozeti eklendi (`C17`); Kitaplık eylem ikonları 44dp'ye çıkarıldı (`B7`); Ayarlar tema şeridi 3 kart/sayfa + `snap-mandatory` oldu (`B8`) ve hedefler 48dp'ye yükseltildi (`B9`, `C18`).
  - `MorphTabBar` sekmeleri 2–4 sekmede kalıcı etiketli ve eşit genişlikli (`C6`, `C7`); geçmişte görsel formatı `GÖRSEL` (`Y5`), kalite tercihi URL değişiminde hatırlanıyor (`Y6`); export sonrası Geri tuşu ana listeye döner (`Y4`, `Y8`, `B11`); Video→GIF varsayılan ilk 5 sn + `10fps/400px` (`Y12`); `.mov` için `-movflags +faststart` ve kaydetme hata tostu eklendi (`Y13`).

## [1.3.29] — Beta
- **YouTube Çözücü & Hata Arayüzü İyileştirmeleri (`mediaUrlResolver.ts`, `server.ts`, `linkDownloader.ts`, `LinkDownloaderPro.tsx`, `JobOverlay.tsx`, `App.tsx`):**
  - YouTube Innertube istemcilerine (`ANDROID_VR`, `IOS`, `ANDROID`) doğru `X-YouTube-Client-Name/Version` başlıkları eklendi, hatalı `Origin` başlığı kaldırıldı; `720p/1080p` adaptif MP4 + M4A (`ffmpeg` mux) ve `hlsManifestUrl` desteği ile `isBotBlocked` algılaması eklendi.
  - Bağlantı İndirici açıkken hata danışman kartının (`#morph-link-error-card`) üzerine binen çakışan **"İndirme Başarısız"** kapsülü ve Web/PWA'da gösterilen devre dışı `yt-dlp` düğmesi kaldırıldı; Web/PWA hata metni Cobalt / Kapak Görseli / Android APK yönlendirmesiyle netleştirildi.
- **Android ADB Kararlılık, Bildirim İlerlemesi & Motor Düzeltmeleri (`MorphEnginesPlugin.java`, `prepare-android.mjs`, `JobOverlay.tsx`, `LinkDownloaderPro.tsx`, `SettingsScreen.tsx`, `StudioScreen.tsx`):**
  - `NewPipe`, disk indirme, HLS, Muxed ve DASH akışlarında ön plan bildirim çubuğu canlı yüzde ilerlemesi senkronize edildi; ADB hata raporunda tespit edilen tüm indirme/oturum kararlılık düzeltmeleri tamamlandı.

## [1.3.27] — Beta
- **Instagram "Erişim Doğrulaması" Çözümü (`mediaUrlResolver.ts`, `linkDownloader.ts`, `MorphEnginesPlugin.java`):**
  - Eski/kapatılan Instagram `query_hash` sorgusu yerine oturumsuz çalışan güncel **Polaris GraphQL POST (`doc_id`)** çözücüsü (`xdt_shortcode_media` + `video_versions` + karusel/sidecar desteği) ve masaüstü Chrome başlıklarıyla `/embed/captioned/` + `vxinstagram` yedeği eklendi.
  - **Otomatik WebView Çerez Köprüsü (`getWebViewCookie`) & `.instagram.com` Alt Alan Adı Çerez Düzeltmesi:** Akış Avcısı (Tarayıcıda Aç) içinde Instagram oturumu açıldıysa, hem Morph Dahili motoru hem de `yt-dlp` artık çerezleri `www.instagram.com`, `i.instagram.com` ve `graph.instagram.com` dahil tüm alt alan adlarına otomatik olarak iletir; `yt-dlp` Instagram'da mobil oturum duvarına takılan generic mobil UA'yı göndermeyi bıraktı.
- **Android APK YouTube İndirme Düzeltmesi (`MorphEnginesPlugin.java`):**
  - `yt-dlp` motorunun YouTube bağlantılarında `player_client=android_vr,android,tv,web` istemcisini kullanması, generic `--user-agent` ile YouTube bot kontrolüne takılmaması ve `-S "lang:orig,+tbr"` ile hem hatasız hem orijinal dilde (dublajsız) indirme yapması sağlandı.
  - `NewPipe` `googlevideo.com` akış indirmelerine `Origin` ve `Referer: https://www.youtube.com/` başlıkları eklendi.
- **Web/PWA Doğrudan Medya (`.mp4`/`.mp3`) İndirme Düzeltmesi (`linkDownloader.ts`):**
  - Statik Web/PWA ortamında CORS uyumlu doğrudan `.mp4`/`.webm`/`.mp3` linklerinin `/api/download-link` `404` rotasına takılmadan doğrudan tarayıcıdan indirilmesi sağlandı.

## [1.3.25] — Beta
- **YouTube Otomatik Dublaj (İngilizceye Çevirme) Hatasının Giderilmesi (`MorphEnginesPlugin.java`):**
  - Hem `NewPipe` (`pickBestAudioStream` → `AudioTrackType.ORIGINAL` önceliği) hem `yt-dlp` (`format_note*=original` önceliği & `dubbed` dışlama) motorları artık YouTube'un yapay zeka dublajlı ses izlerini değil, videonun **orijinal dilindeki ses izini** seçiyor (Türkçe video/MP3 Türkçe, İngilizce video İngilizce iner).
- **Açılır Çark — "Yörünge" Yerine Yeni Estetik "Aura" Tasarımı (`WheelMenu.tsx`, `models.ts`):**
  - Kesik çizgili ayrık `Yörünge` tasarımı kaldırılarak yerine çift kenarlı mat cam zeminli, yumuşak iç ışımalı ve zarif kısa radyal çentikli **`Aura`** çark tasarımı eklendi.

## [1.3.23] — Beta
- **Akış Avcısı & İndirme Kalkanı — 13 Bağımsız Aç/Kapa Modülü (`MorphEnginesPlugin.java`, `linkDownloader.ts`, `morphEnginesBridge.ts`, `LinkDownloaderPro.tsx`, `models.ts`, `SettingsScreen.tsx`):**
  - Mevcut arayüz, ana ekran ve ayar tasarımlarına dokunmadan **Ayarlar → İndirme Motorları** altına tek açılır kart içinde, her biri açıklamalı ve bağımsız kapatılabilir **13 koruma/yakalama modülü** eklendi:
    1. **Tam Başlık Klonlayıcı:** WebView'den `Authorization`, `X-Auth-Token`, `X-Signature` ve özel başlıkları yerel motorlara ve `yt-dlp`'ye aktarır.
    2. **Çift Alan Adı Çerez Köprüsü:** Sayfa ve video CDN alan adlarının çerezlerini birleştirir.
    3. **Reklam & Pop-up WebView Kalkanı:** Reklam/tracker alt isteklerini boş yanıtla baştan keser.
    4. **Oynatmadan Yakalama (DOM/Meta):** `<video>`, `<source>`, `og:video` ve `JSON-LD contentUrl` linklerini oynatmadan tarar.
    5. **Akıllı Reklam & Sessiz Akış Filtresi:** Küçük reklam kliplerini alta iter, ayrı ses akışlarını eşleştirir.
    6. **fMP4 (`EXT-X-MAP`) & `AES-128` HLS Çözücü:** Parçalı MP4 başlatma segmentleri ve şifreli HLS akışlarını yerel çözer.
    7. **Tek Kullanımlık Manifest Önbelleği:** `.m3u8` ve `.mpd` ham gövdelerini (256 KB) önbellekte tutar.
    8. **HLS Kaldığı Yerden Devam Kasası:** İnen HLS parçalarını kalıcı önbellekte saklayıp kopma/`429` sonrası kaldığı parçadan devam eder.
    9. **Yerel DASH (`.mpd`) Akış Motoru:** `.mpd` manifestlerini `yt-dlp` olmadan da yerel motorla ayrıştırıp video + ses indirir ve MP4 olarak birleştirir.
    10. **Süresi Dolan Link Yenileyici & Çerezli `yt-dlp` Devri**, **11. Ağ Geçişinde Otomatik Devam**, **12. Bozuk / Sahte HTML Dosya Kontrolü (Integrity Guard)** ve **13. Akıllı Yedek Motor Zinciri**.

## [1.3.21] — Beta
- **Açılır Çark Tasarımı & Tipografi İyileştirmeleri (`WheelMenu.tsx`, `models.ts`):**
  - `Ayrık Dilim` ve `Yörünge` çark tasarımları kaldırıldı (eski kayıtlar otomatik `Klasik`'e geçer).
  - `Geometrik` çarkın merkez çokgeni artık dilim sayısıyla birebir eşleşip paralel hizalanıyor, etiketler poligon düz duvarlarına değmeden tam ortalanıyor ve tüm çark stillerinde metin taşmaları/sıkışmaları giderildi.
- **Yerel Uygulama Hissi, Dikey/Yatay Eşit Üst Çubuk & 318 Kitaplık Simgesi (`index.css`, `prepare-android.mjs`, `App.tsx`, `StudioScreen.tsx`, `LibraryScreen.tsx`, `libraryFolderIcons.tsx`):**
  - Tüm ekranlarda CSS ve Android yerel WebView kaydırma çizgileri tamamen kaldırıldı; arayüz yazılarının yanlışlıkla kopyalanması engellendi (giriş/kod alanları hariç).
  - Üst çubuk dikey ve yatay modda birebir aynı boyutta (`56px`) sabitlendi, ana ekran kutucuk ve yazı boyutları dengelendi; çark kapalıyken çıkan alt Stüdyo/Kitaplık çubuğundaki kaba düğme çerçeveleri kaldırılarak sade çerçevesiz yerel sekme görünümüne geçirildi.
  - Kitaplık klasör simge değiştirme basılı tutma süresi `0.85 sn` yapıldı ve 18 sosyal medya simgesi dahil **318 simge** (tam 6'nın katı — 53×6) eklendi.
- **Video Editör — Keskin Film Şeridi, Canlı Önizleme Penceresi & Mat Stüdyo (`filmstripEngine.ts`, `MultiTrackTimeline.tsx`, `StudioHeader.tsx`, `PreviewMonitor.tsx`, `StudioDock.tsx`, `VideoEditor.tsx`, `AutoCaptionPanel.tsx`, `projectStorage.ts`):**
  - Yüksek DPI (`144–160 px`, WebP/JPEG `0.82`) keskin film şeridi kareleri, cetvel/iğne sürüklerken açılan canlı kare önizleme pop-up'ı, mat `#09090B` stüdyo arayüzü ve tek `Dışa Aktar` düğmesi eklendi.
  - `.VTT` altyazı dışa aktarımı, Slip & Roll trim, tıklanabilir görsel işlem geçmişi, 3-yönlü ton dengesi (Lift/Gamma/Gain), PNG kare dizisi (`.ZIP`), Dışa Aktarım Ön Denetimi (Preflight) ve `.morph` `schemaVersion: 2` eklendi.
- **Ses, PDF & Fotoğraf Pro Stüdyo Yenilikleri (`AudioProStudio.tsx`, `audioProOps.ts`, `PdfAndArchiveProModal.tsx`, `pdfProExtras.ts`, `DocumentViewerModal.tsx`, `ImageDevelopPanel.tsx`, `ImageProStudioModal.tsx`, `SettingsScreen.tsx`):**
  - **Ses:** Gerçek `LUFS` ölçer, platform ses ön ayarları (`-14/-16/-12 LUFS`), kayıpsız `FLAC` dışa aktarım, 16-bit `TPDF Dither` ve `Auto-Ducking` zarfı.
  - **PDF & Belge:** Kayıtlı imzalar (4 adede kadar), PDF Alan Denetçisi, AcroForm form doldurma & düzleştirme, sarı fosforlu vurgulama (Highlight) ve Markdown/TXT → seçilebilir PDF.
  - **Fotoğraf:** Pro Geliştir sekmesi (Beyaz Dengesi damlalığı, Leke Silme fırçası, canlı RGB Histogram + kırpılma uyarısı, Ufuk düzeltme, doğal vinyet ve tarif kopyala/yapıştır).
  - **Ayarlar & Kalite:** Tek satırlı Motor & Modül Durumu tablosu ve otomatik TR/EN çeviri denetimi (`npm run check:i18n`).

## [1.3.9] — Beta
- **İndirme Klasörü `Download/Morph` & `yt-dlp` Arka Plan Koruması (`MorphEnginesPlugin.java`, `linkDownloader.ts`, `nativeBridge.ts`):**
  - Android'de tüm indirilen videolar, HLS birleştirmeleri ve dışa aktarılan dosyalar artık `Documents/Morph` yerine doğrudan **`Download/Morph`** (İndirilenler → Morph) klasörüne kaydediliyor; `openDownloadsFolder` ("Klasörü Aç") düğmesi de doğrudan `Download/Morph` klasörünü açıyor.
  - `downloadWithYtDlp` motoruna `PowerManager.WakeLock` ve `MorphDownloadService` ön plan koruması eklendi; uzun `yt-dlp` indirmelerinde ekran kilitlense de aktarım kesilmez.
- **Akış Avcısı Deneysel Anahtar Tutarlılığı & Kart Sadeleştirmesi (`LinkDownloaderPro.tsx`):**
  - `expSnifferIframeFollow`, `expSnifferNativeFetch`, `expSnifferHlsMux`, `expSnifferSizeProbe` ve `expSnifferCustomHeaders` kontrolleri `DEFAULT_PREFS` (`false`) ile birebir uyumlu hale getirildi (`Özel Başlıklar` yalnızca ilgili deneysel anahtar açıkken görünür).
  - Yakalanan akışlar alt bilgi satırı artık gerçek aktif hız modunu dinamik gösterir (`Çoklu Parça (4×)` vs `Tekli Akış (1×)`) ve hata danışman kartı dar ekranlarda en fazla 2 yedek motor düğmesi gösterir.

## [1.3.5] — Beta
- **Açık "İndirmeyi İptal Et / Durdur" Çubuğu & Anında Yerel Soket İptali (`JobOverlay.tsx`, `MorphEnginesPlugin.java`):**
  - İşlem penceresinde yalnızca kapatma simgesi gibi duran üstteki `[X]` düğmesi kaldırılarak her detay seviyesinin (Standart / Ayrıntılı / Teknik) en altına belirgin **"Kapsüle Küçült"** ve **"İndirmeyi İptal Et"** / **"İşlemi Durdur"** düğme çubuğu eklendi.
  - Yerel Android HLS indirmelerinde iptal komutu geldiğinde açık `HttpURLConnection` bağlantılarının ve segment havuzunun (`ExecutorService`) anında kesilmesi sağlanarak iptal sonrası arka planda süren istekler tamamen durduruldu.
- **`HTTP 429` Çift Bekleme Hatasının Giderilmesi & Uyarlamalı Hız Dengeleme (`MorphEnginesPlugin.java`, `JobOverlay.tsx`):**
  - Segment yeniden denemelerinde `sequentialGate` kilidi tutulurken bekleme uyutması yapılması nedeniyle `429` gecikmelerinin üst üste binip akışı dakikalarca kilitlemesi düzeltildi; `HlsRateLimiter` uyarlamalı aralık (AIMD), uzun filmler (`120+` parça) için baştan dengeli `2×` eşzamanlılık ve kesintisiz yüzde ilerleme raporlamasıyla yenilendi.
  - Hız dengeleme duraklamalarında Kalan Süre alanında `"Ölçülüyor…"` yanıp sönmesi yerine tutarlı tahmin / `"Hız dengeleniyor…"` bilgisi gösterildi.

## [1.3.3] — Beta
- **HLS & `yt-dlp` HTTP 429 Hız Sınırı Koruması, WebView Liste Önbelleği & Netscape Çerez Aktarımı (`MorphEnginesPlugin.java`, `morphEnginesBridge.ts`, `linkDownloader.ts`):**
  - Canlı tarayıcıdaki `JS-Spy` (`fetch`/`XHR`) ve HTTP yoklamalarıyla alınan `#EXTM3U` oynatma listeleri sınırlı bellek önbelleğine alındı ve yoklama istekleri `2` iş parçacığı + `220 ms` aralıkla sınırlandırıldı; böylece indirme başlatıldığında aynı şifreli/süreli URL sunucudan tekrar istenip `HTTP 429` tetiklemesi engellendi.
  - Yerel HLS motoruna `Accept-Language`, `Sec-Fetch-*` ve otomatik `Origin` başlıkları, `Retry-After` destekli üstel yeniden deneme ve ilk `429` uyarısında segment indirimini otomatik `1×` ardışık yavaş moda düşüren dinamik hız dengeleyici (`HlsRateLimiter`) eklendi.
  - Native HLS → `yt-dlp` otomatik yedeğine `2.5 sn` soğuma süresi ve `1×` yavaş mod aktarımı eklendi; `yt-dlp` artık çerezleri başlık (`Cookie:`) yerine geçici Netscape `cookies.txt` (`--cookies`) üzerinden iletiyor ve ham `--ffmpeg-location` uyarılarını gizliyor.
- **Akış Avcısı & Kuyruk Hata Kartı Görünürlüğü + Akıllı Yeniden Deneme (`LinkDownloaderPro.tsx`, `App.tsx`):**
  - İndirme başarısız olduğunda kapsülün sessizce kaybolması giderildi: artık hem anlık üst bildirim gösteriliyor hem de hata danışman kartı **Akış Avcısı** ve **Kuyruk** sekmelerinde doğrudan görünüyor.
  - Hata kartındaki yeniden deneme ve yedek motor düğmeleri hatalı kalan asıl akış URL’sini ve yakalanan başlıkları (`Referer`, `Origin`, `Cookie`, `User-Agent`, HLS bayrakları) koruyacak şekilde düzeltildi; `HTTP 429` hataları için özel **"1× Yavaş Modda Tekrar Dene"** düğmesi eklendi.

## [1.3.1] — Beta
- **Yüzen İşlem Kapsülü, Özel Aşama Simgeleri, Modern 4 Aşamalı İzleyici & Teknik Telemetri (`JobOverlay.tsx`, `AdminPanel.tsx`, `SettingsScreen.tsx`, `models.ts`, `libraryDb.ts`, `App.tsx`):**
  - Kenardaki yüzen kapsül derinlikli buzlu cam gövdesi, sıfırdan tasarlanmış özel SVG aşama simgeleri, çift halkalı ilerleme göstergesi, ışıltılı gradyan ilerleme çubuğu ve yuvarlatılmış genişletme düğmesiyle yenilendi.
  - Genişletilmiş penceredeki 4 düğümlü yatay aşama çizgisi (`Hazırlık`, `Aktarım/İşleme`, `Analiz`, `Birleştir/Sonlandır`) opak düğüm maskeleri, çok duraklı gradyan bağlantı hattı ve 2×2 metrik kartlarıyla sadeleştirildi.
  - Detay kademeleri **Standart** ve **Ayrıntılı** olarak düzenlendi; **Teknik Telemetri** görünümü yalnızca **Yönetici Paneli → Sistem** altındaki **Teknik Telemetri** düğmesinden açılıp kapatılacak şekilde gizlendi.
- **Bağlantı İndirici İndirilenler Kısayolu, Son Bağlantılar Senkronu & Çark Yanması Koruması (`LinkDownloaderPro.tsx`, `linkMetadata.ts`, `WheelMenu.tsx`):**
  - Bağlantı İndirici üst çubuğuna doğrudan Kitaplık / İndirilenler ekranına geçiş sağlayan **İndirilenler** (`FolderDown`) kısayolu eklendi ve tüm indirme akışları (Akış Avcısı, Canlı Tarayıcı, Kuyruk, Yarım Kalanlar) anlık olarak **Son İndirilen Bağlantılar** listesine kaydedilmeye başlandı.
  - Çark merkeze çekilip 30 saniye sonunda küle dönüştüğünde parmak basılı kalsa bile aktif sürükleme dinleyicileri sonlandırılarak çarkın yeniden parmak altına sıçraması giderildi.

## [1.2.93] — Beta
- **Aşama Odaklı Geri Bildirim Simgeleri & Zengin Ayrıntılı İlerleme (`JobOverlay.tsx`, `MorphEnginesPlugin.java`, `SettingsScreen.tsx`):**
  - Analiz ediliyor (`ScanSearch`), birleştiriliyor (`Combine`), sonlandırılıyor (`FileCheck2`), indiriliyor (`ArrowDownToLine`), işleniyor (`RefreshCw`) ve hazırlanıyor (`SlidersHorizontal`) aşamaları için hem yüzen kapsül üzerinde hem de genişletilmiş pencere rozetinde ayrık simgeli ve renk vurgulu görsel geri bildirim eklendi.
  - Android yerel `scanTrackSampleTimes`, `muxMp4VideoAndAudio` ve `remuxTsToMp4` adımları analiz ve sonlandırma yüzdelerini (`%`) canlı yayınlayacak şekilde güncellendi.
  - **Ayrıntılı** işlem penceresi; her aşama için mini ilerleme çubuğu içeren 4 aşamalı süreç ızgarası (`Hazırlık`, `Aktarım/İşleme`, `Analiz`, `Birleştirme/Sonlandır`), bağımsız **Aktif Aşama İlerlemesi** çubuğu, gerçek hız/parça/veri/süre telemetri kartları ve tamamlanan adım iziyle güçlendirildi.
- **Bağlantı İndirmelerinde Mevcut Ekranı Koruyan Tıklanabilir Tamamlandı Bildirimi (`App.tsx`):**
  - Bağlantı indirmesi bittiğinde kullanıcı bulunduğu ekrandan (Stüdyo, Kitaplık, Akış Avcısı veya düzenleyici) koparılmadan işlem kapsülü kapanır; üstte dosya adı ve boyutunu gösteren tıklanabilir **"İndirme bitti · Sonuç →"** bildirimi çıkar ve yalnızca bildirime dokunulduğunda Sonuç ekranına geçilir.

## [1.2.91] — Beta
- **Hızlı Sayfa & iframe Tarama Tek Dokunuşla İptal & Zaman Aşımı Koruması (`LinkDownloaderPro.tsx`, `linkMetadata.ts`, `server.ts`):**
  - `static.cloudflareinsights.com` gibi izleyici/analitik komut dosyaları ve medya dışı kaynaklar iframe tarama filtresinden dışlandı; tüm tarama isteklerine sıkı zaman aşımı ve `AbortSignal` yarış koruması eklendi.
  - Tarama sürerken düğme kilitlenmek yerine doğrudan tek dokunuşla iptal edilebilir hale getirildi ve üzerinde net `"İptal etmek için dokunun"` uyarısı eklendi.
- **Kapsül Yüzen İndirme Simgesi, Üst Konum & Kademeli Detay (`JobOverlay.tsx`, `SettingsScreen.tsx`, `models.ts`, `libraryDb.ts`, `App.tsx`):**
  - Küçültülmüş yüzen indirme göstergesi serbestçe sürüklenebilir kapsül biçimine geçirildi; üst satırda ilerleme halkası ile yüzdeyi, hemen altında ise aktif işlem adımını (`İndiriliyor`, `Birleştiriliyor`, vb.) gösteriyor.
  - Genişletilmiş işlem penceresi alt kenardan ekranın üst kısmına taşındı; **Ayarlar → Deneysel → Bağlantı İndirici → Görünüm** altına 3 kademeli **İşlem Penceresi Detayı** (`Temel` / `Standart` / `Ayrıntılı`) seçicisi ve pencere içi kademe geçişi eklendi.
- **MP4 Birleştirme Aşaması İlerleme, ETA & Klasörde Aç Simgesi (`MorphEnginesPlugin.java`, `linkDownloader.ts`, `JobOverlay.tsx`, `ResultView.tsx`, `LibraryScreen.tsx`):**
  - Android yerel HLS/akış birleştirme (`remuxTsToMp4`, `muxMp4VideoAndAudio`, `scanTrackSampleTimes`) sırasında donan `%92` beklemesi yerine örnek bazlı gerçek ilerleme (`80% → 99%`) yayınlanarak akıcı birleştirme takibi sağlandı; aşama değiştikçe tersine artan ETA hatası ve `-` işareti gibi görünen `~` öneki düzeltildi.
  - Sonuç ve Kitaplık kartlarındaki dışa aç simgesi `FolderOpen` (klasörde aç) simgesiyle güncellendi.

## [1.2.85] — Beta
- **Yüzen İndirme Çubuğu 60fps Animasyon & Arka Plan Sürekliliği (`JobOverlay.tsx`, `App.tsx`):**
  - Android / MIUI WebView üzerinde pil tasarrufu ve sistem animasyon ölçeğinden etkilenen CSS döndürme yerine `requestAnimationFrame` tabanlı döndürme sürücüsüne geçildi.
  - İndirme ekranından çıkıldığında, sekmeler arasında geçildiğinde veya çark menüsünden ekran değiştirildiğinde etkin indirme durumu korunacak şekilde gezinti sıfırlaması ayrıştırıldı; çöken arka plan indirmeleri sessizce kaybolmak yerine hata durumunu bildirir ve yüzen çubuk küçültülmüşken sayfa kaydırma, hızlı çark ve alt gezinme açık kalır.
- **Ayarlar & Akış Avcısı Etiket / Simge Düzenlemesi (`SettingsScreen.tsx`, `WebIdmBrowserModal.tsx`, `LinkDownloaderPro.tsx`, `MorphEnginesPlugin.java`):**
  - Ayarlar’daki görünür `Pro` ifadeleri (`Tam Pro` → `Tümü`) kaldırılarak deneysel indirme metinleri sadeleştirildi.
  - Canlı yakalama ve Akış Avcısı ekranlarında `Video+Ses` / `Ses + video birleştirildi` metinleri `Akış` olarak güncellendi; her yakalanan medya kartında yan yana medya + ses (`Film` + `Volume2` / `🎬🔊`), video-özel (`Film` / `🎬`) veya yalnızca ses (`Volume2` / `🔊`) simge göstergeleri eklendi.

## [1.2.81] — Beta
- **Yüzen İndirme Çubuğu Animasyon & Buton Onarımı (`JobOverlay.tsx`, `index.css`):**
  - Android / MIUI pil tasarrufu ve sistem `prefers-reduced-motion` kuralının `Loader2` döndürme animasyonunu dondurması (dönen halkanın sabit `C` harfi gibi kalması) giderildi; özel `.morph-live-spin` dairesel ilerleme halkası ve `.morph-progress-sheen` akıcı ilerleme ışığı yalnızca Morph içi "Hareketi Azalt" seçeneği kapalıyken aktif kalacak şekilde ayrıştırıldı.
  - Dar mobil ekranlarda sıkışan/bozulan yüzen çubuk kartı, iç içe `<button>` yapısı yerine bağımsız genişletme (`Maximize2`/`Minimize2`) ve iptal (`X`) düğmeleri (`44×44px`) ile yeniden düzenlendi.
- **Video Kare Donması / Ses Kayması B-Frame DTS & `ctts` Düzeltmesi (`MorphEnginesPlugin.java`):**
  - Android `MediaMuxer` (`muxMp4VideoAndAudio`, `remuxTsToMp4`) üzerinde B-frame içeren akışlarda ham PTS değerlerinin `stts` kutusunda işaret taşmasına yol açıp görüntünün bir karede takılı kalmasına (ses akarken videonun donmasına) neden olan zaman damgası sorunu giderildi: video kareleri ön-taranıp tekdüze sıralı DTS (`dtsUs`) çizelgesine alındı, ses zaman damgası `+ctsShiftUs` ile hizalandı ve çıktı MP4 dosyasının video `stbl` kutusuna RLE sıkıştırmalı standart ISO BMFF `ctts` (v0) atomu enjekte edildi.
- **Deneysel → Bağlantı İndirici Simge Öncelikli Yeniden Düzenleme (`SettingsScreen.tsx`):**
  - Dağınık ayar grupları simge-öncelikli, 3'lü hızlı profil çubuğu (`Sade`, `Avcı`, `Tam Pro`) ve simetrik 4 sekmeli (`Görünüm`, `Motor`, `Avcı`, `Araçlar`) düzenli kart yapısına dönüştürüldü.

## [1.2.79] — Beta
- **Yüzen İndirme / İşlem Çubuğu & Simge Öncelikli Tasarım (`JobOverlay.tsx`, `SettingsScreen.tsx`, `models.ts`, `libraryDb.ts`, `App.tsx`):**
  - İndirme ve dönüştürme işlemleri artık ekranı kilitlemeyen kompakt **yüzen çubuk** olarak başlar; isteyen kartın üzerine veya genişlet simgesine dokunarak detay penceresini açabilir.
  - Süre/kalan süre metinleri (`Geçen:`/`Kalan:`) yerine tek satırlı simge + sayısal gösterge (`Clock` / `Hourglass`) ve `42px` simge aksiyon butonları kullanılarak alt satıra taşma sorunu tamamen giderildi; **Ayarlar → Deneysel → Bağlantı İndirici → Temel** bölümüne `Yüzen İndirme / İşlem Çubuğu` ve `Yüzen Çubukta Süre & Adım Detayı` seçenekleri eklendi.
- **Akış Sayacı Tutarlılığı & Video B-Frame PTS Akıcılık Düzeltmesi (`MorphEnginesPlugin.java`, `WebIdmBrowserModal.tsx`, `LinkDownloaderPro.tsx`, `ffmpegOps.ts`, `server.ts`):**
  - Canlı tarayıcı düğmesi, alt bilgi şeridi ve akış listesi başlığı artık birleştirilmiş/görünür akış sayısıyla birebir eşleşir ve ayrık izler birleştirildiğinde **Ses + video birleştirildi** bilgisini gösterir.
  - Android `MediaMuxer` (`muxMp4VideoAndAudio`, `remuxTsToMp4`) üzerindeki B-frame zaman damgası sıkıştırması (`+1µs` mikro atlama) ve HLS segment kesinti senkron hatası düzeltilerek gerçek B-frame `presentationTimeUs` değerleri korundu; Web/Sunucu FFmpeg birleştirmelerine `-fflags +genpts` ve `-avoid_negative_ts make_zero` eklendi.

## [1.2.77] — Beta
- **Tam Video + Ses Birleştirme (Muxing) & Akış Avcısı İyileştirmeleri (`MorphEnginesPlugin.java`, `ffmpegOps.ts`, `linkDownloader.ts`, `linkMetadata.ts`, `server.ts`, `WebIdmBrowserModal.tsx`, `LinkDownloaderPro.tsx`):**
  - Android yerel akış avcısı, Web canlı tarayıcı ve HLS/DASH ayrıştırıcılarında yalnızca ses veya yalnızca görüntü indiren ayrık akışlar (`#EXT-X-MEDIA:TYPE=AUDIO`, eşleşen ayrık `.mp4`/`.m4a` video+ses çiftleri, `.mpd` DASH ve `yt-dlp` tekil formatları) otomatik tespit edilip birleştirilerek eksiksiz **Video + Ses** MP4 çıktısı üretilir hale getirildi; alt kalite seçiciler `3` sütunlu ızgara ve öncelikli sıralamayla (`Master HLS → HLS → Video → Dosya → Ses`) düzenlendi.
- **İndirme Sonu Ekran & Buton Taşması Düzeltmeleri (`ResultView.tsx`, `LinkDownloaderPro.tsx`, `WebIdmBrowserModal.tsx`, `MorphEnginesPlugin.java`):**
  - Sonuç, Hata, Bağlantı İndirici ve Canlı Akış Avcısı ekranlarındaki aksiyon butonları, dosya adı satırları, özet/teşhis kartları ve alt çubuk düğmeleri dar mobil ekranlarda sağa taşmayacak ve `42px+` dokunma hedefiyle kırpılmadan alt satıra sığacak biçimde (`overflow-x-hidden`, `min-w-0`, duyarlı ızgara) yeniden düzenlendi.

## [1.2.75] — Beta
- **Tarayıcı Akış Avcısı & Hızlı İndir Çökme Düzeltmeleri (`MorphEnginesPlugin.java`, `prepare-android.mjs`, `LinkDownloaderPro.tsx`, `linkDownloader.ts`, `linkMetadata.ts`):**
  - `MorphDownloadService` bildirim simgesinde `<adaptive-icon>` (`ic_launcher`) kullanımının Android 14/15 ve Xiaomi HyperOS üzerinde `startForeground` sırasında yol açtığı `BadNotificationException` çökmesi giderildi (`android.R.drawable.stat_sys_download` ile düzeltildi).
  - İndirme başlat/durdur yarışından doğan `ForegroundServiceDidNotStartInTimeException` engellendi (`activeFgDownloads` sayacı, gecikmeli durdurma ve `STOP_DOWNLOAD` öncesi güvenli `startForeground`).
  - `openMediaSnifferBrowser` kapatılırken (`⬇ Hızlı İndir`) aktif video oynatıcılı `WebView`'ın diyalog kapanmadan ve üst kapsayıcıdan ayrılmadan `destroy()` edilmesi nedeniyle oluşan RenderThread/Chromium çökmesi giderildi; `onRenderProcessGone` kurtarma işleyicisi eklendi ve kapanış sonrası arka plan yoklama thread'leri durduruldu.
  - Yakalanan medya akışlarında (`skipHtmlSniff`) gereksiz `CapacitorHttp` metin indirmesi atlandı ve `HEAD` içerik-türü/boyut (4 MB) korumasıyla büyük ikili akışların Java RAM'i doldurup `OutOfMemoryError` üretmesi önlendi.

## [1.2.73] — Beta
- **Android `.morphpart` Yarım Kalan İndirme Yöneticisi (`MorphEnginesPlugin.java`, `morphEnginesBridge.ts`, `LinkDownloaderPro.tsx`):** Android disk indiricisi artık aktif ve yarım kalan çoklu parça / sıralı indirmelerin tam metadata kaydını (`morphpart-*.json`) tutar; **Yarım Kalan İndirmeler** kartından ilerleme çubuğuyla kaldığı yerden **Devam Et** veya güvenli **Sil** işlemi yapılabilir. Yönlendirmelerde çapraz alan (`cross-host`) `Authorization`/`Cookie` sızıntısı engellendi ve `extraHeaders` güvenli biçimde aktarıldı.
- **Doğrudan Bulut Dosya Çözücüleri & `Dosya` İndirme Modu (`mediaUrlResolver.ts`, `linkDownloader.ts`, `server.ts`, `linkMetadata.ts`):** Harici sunucu gerekmeden **Pixeldrain**, **Gofile**, **MediaFire**, **Yandex Disk** ve **Buzzheavier** bağlantıları doğrudan çözümlenir. Bağlantı İndirici ve sunucu/yerel doğrulayıcıya sıkı HTML/Cloudflare koruması korunduğu halde `Dosya` (`file`) modu eklendi.
- **Tüm Dosya Akış Yakalayıcısı & Eşzamanlı (`1× / 2× / 3×`) Kuyruk Motoru (`LinkDownloaderPro.tsx`, `App.tsx`, `ToolFlow.tsx`, `models.ts`):** Akış Avcısı artık video/ses yanında doğrudan doküman/arşiv/APK dosyalarını da yakalar (`Dosya (N)` süzgeci), çoklu seçimle **Tümünü Seç / Seçimi Kaldır** ve **Seçilenleri Kuyruğa Ekle** sunar. Kuyruk sekmesine akıllı toplu URL ayrıştırma, `1× / 2× / 3×` paralel indirme havuzu, engellenmeyen **Duraklat / Durdur** kontrolleri ve **Hatalıları Tekrar Dene** eklendi.

## [1.2.71] — Beta
- **Tüm Ayarlar Modern Arayüz Yenilemesi & Tema Renk Jetonları (`SettingsScreen.tsx`, `SettingsProTab.tsx`, `themes.ts`, `index.css`):** `Görünüm`, `Stüdyo`, `İndirmeler`, `İzinler`, `Depolama`, `Deneysel`, `Sistem` ve `Basit Mod` ekranları ince ayırıcı çizgili tek seviye listeler, renkli simge rozetleri, bütünleşik seçici çubuklar ve kenarlıklı `42px+` dokunma hedefleriyle yenilendi. Tüm temalar için `--accent-soft` ve `--accent-end-soft` renk jetonları tanımlanarak aktif satır/simge vurguları netleştirildi, `overflow-hidden` kapsayıcılardaki odak halkası taşma/kırpılma sorunu giderildi ve `Bağlantı İndirici → Temel` altındaki `Giriş & Başlık Öğeleri` bölümü iki renkli simgeli modern listeye dönüştürüldü.

## [1.2.69] — Beta
- **Modüler ve Dallandırılmış Bağlantı İndirici Ayarları (`SettingsScreen.tsx`, `LinkDownloaderPro.tsx`, `models.ts`):** `Ayarlar → Deneysel` altındaki Bağlantı İndirici bölümü **Hızlı Profil** (`Sade`, `Avcı & Hız`, `Gelişmiş`) ve 4 dallı kategori çubuğu (`Temel`, `Modüller`, `Araçlar`, `Avcı`) ile yeniden düzenlendi. Kuyruk, Akış Avcısı, Stüdyo Kısayolları, Motor Çubuğu, Hız & Oto-Klasör, Kesit Seç, SponsorBlock ve Altyazı & Çerez özellikleri artık birbirinden bağımsız kompakt seçenek kutucuklarıyla açılıp kapatılabiliyor; Paralel Hızlandırıcı (`Kapalı`–`8×`), Varsayılan Motor ve Varsayılan Altyazı barları doğrudan aynı panelden yönetiliyor ve Türkçe ifadeler (`Hızlı İndir`, `Oto-Klasör`) sadeleştirildi.

## [1.2.67] — Beta
- **Bağlantı İndirici Baştan Sona Yenilemesi (`LinkDownloaderPro.tsx`):** Birleşik bağlantı girişi + yapıştır çubuğu, basıldığında tam etiketle genişleyip diğerlerini kırpılmasız simgeye daraltan mod/format/araç şeritleri, ilk ekranda ana **İndir** ve Video Editör/Ses Stüdyosu geçiş düğmeleri, taşmasız 4 sütunlu motor seçici (`Morph`, `NewPipe`, `yt-dlp`, `Cobalt`) ve dengeli Hızlandırıcı / Oto-Kategori kutuları eklendi.
- **Canlı Akış Yakalama Tarayıcısı & Doğrulama Yönetimi (`WebIdmBrowserModal.tsx`, `server.ts`, `linkMetadata.ts`, `SettingsScreen.tsx`):** Adres çubuğunda DuckDuckGo arama ve form yönlendirmesi, satır içi yenile/git düğmesi, HTTP 200/403/503 insan doğrulaması uyarı ekranı (**Akış / cURL Yapıştır**, **Tarayıcıda Aç**, **Tekrar Dene**), tek satırlı simgeli **Yakalanan Medya** penceresi, `&quot;` HTML kaçışlı reklam URL temizliği ve **Deneysel** içinden genişleyen/daralan tarayıcı araç çubuğu özelleştirme seçenekleri eklendi.

## [1.2.65] — Beta
- **Kitaplık Simge Boyutu Ayar Barı (`LibraryScreen.tsx`):** Kitaplık klasör veya `Tümü` simgesine **3 saniye** basılı tutulduğunda açılan düzenleyici açılır kartının içine aktif Morph temasıyla (`--accent` / `--accent-end`) uyumlu **Simge Boyutu (`28px`–`52px`, varsayılan `36px`)** kaydırma barı, `-`/`+` ince ayar düğmeleri ve tek dokunuşta **Sıfırla** düğmesi eklendi; klasör düğmeleri ile `+` ekleme düğmesi canlı ölçeklenerek `localStorage` üzerinde kalıcı kaydedilir.

## [1.2.63] — Beta
- **Kitaplık Klasör & Tümü Simgelerini 3 Saniye Basılı Tutarak Değiştirme (`LibraryScreen.tsx`):** Kitaplık klasör şeridindeki mevcut klasör düğmelerinin (`İş`, `Sosyal`, `Müzik`, `Belgeler` ve özel/otomatik klasörler) ile `Tümü` simgesinin üzerine **3 saniye (3000 ms)** basılı tutulduğunda alt ilerleme çizgisi ve titreşim geri bildirimiyle **Simge, Renk ve Klasör Adı** düzenleyici açılır; özel klasörler (`fld_*`) düzenleyici üzerinden silinebilir ve tüm değişiklikler kalıcı kaydedilir.

## [1.2.59] — Beta
- **IDM Tarzı Native Disk İndirici & 80 MB RAM Sınırının Kaldırılması (`MorphEnginesPlugin.java`, `morphEnginesBridge.ts`, `linkDownloader.ts`):** Android APK üzerinde doğrudan akış indirmeleri artık `Base64` veya RAM tamponu yerine çok bağlantılı HTTP `Range` + `RandomAccessFile` (`.morphpart` devam önbelleği) ile doğrudan `Morph/` klasörüne yazılır. `diskProgress` canlı hız/ETA olayları, iptal desteği (`cancelDiskDownload`), katı HTML/Cloudflare challenge reddi ve `MediaScanner` kaydı eklendi.
- **Sniffer Çerez, Alt-Çerçeve `Referer` & HLS Mux Düzeltmeleri (`MorphEnginesPlugin.java`, `mediaUrlResolver.ts`, `linkMetadata.ts`, `LinkDownloaderPro.tsx`):** `openMediaSnifferBrowser` çerez yönetimi (`CookieManager` + üçüncü taraf çerezleri) ve alt-çerçeve (`frameUrl`) `Referer` aktarımını destekler; uzantısız `/hls`/`playlist`/`manifest`/`master.txt` akışlarını yakalar. `#EXT-X-BYTERANGE`, ayrı `#EXT-X-MEDIA:TYPE=AUDIO` ses izi, dinamik `MediaMuxer` tampon büyümesi ve açık hata raporlaması eklendi.
- **Ön Plan Servisi (`MorphDownloadService`) & Yaşam Döngüsü Temizliği (`prepare-android.mjs`, `MorphEnginesPlugin.java`):** Uzun disk/HLS indirmeleri için `FOREGROUND_SERVICE_DATA_SYNC` bildirimi, `PARTIAL_WAKE_LOCK` yönetimi ve `handleOnDestroy()` diyalog/WebView temizliği eklendi; `--check` kontrol kipi ve ProGuard kuralları tanımlandı.
- **Hata Kurtarma Düğmeleri, Sunucu HLS Proxy & Release Meta (`LinkDownloaderPro.tsx`, `server.ts`, `.github/workflows/build-apk.yml`):** Basit/Gelişmiş indirme hata kutularına **Akış Avcısı (Tarayıcıda Aç & Yakala)** ve **yt-dlp Yerel Motor** düğmeleri eklendi; `server.ts` `/api/download-link` sistem `ffmpeg` üzerinden HLS → MP4 akışını destekler. CI APK yayın başlığı ve `prerelease`/`make_latest` bayrakları sürüm kanalına göre düzeltildi.
- **Anayasa & UI Cilası (`models.ts`, `i18n.ts`, `SettingsScreen.tsx`, `ExperimentalToolLauncher.tsx`, `AdminPanel.tsx`, `index.css`, `scripts/check-version.mjs`):** `.ts`/`video/mp2t` desteği eklendi, belirsiz `'Fark'` etiketi `'Değişim'` olarak düzeltildi, deneysel kilit `localStorage`'a taşındı, kademeli başlatıcı çip kırpılması (`flex-wrap`) ve kalan eski ölü CSS/anahtar izleri temizlendi.
