# MorphMobile — Birleşik Geliştirme Raporu, Kod Envanteri ve Antigravity Denetim Promptu

> **Tarihsel Rapor (Oluşturulduğu Sürüm: `v1.4.9-beta.2`) · Güncel Sürüm: `v1.4.9-beta.5` (`141/141` test, `npm run check:version` temiz)**
> **Tarih:** 2026-12-20
> **Kapsam:** Rakip fark araştırmasından (`MORPH_RAKIP_GAP_AND_DESIGN_PLAN`) itibaren konuşulan **tüm uygulanabilir maddeler** (Dalga 1 P0 düzeltmeleri, **PDF-11 Doğrudan PDF Düzenleyici + 5 PDF aracı**, İndirici Kurtarma & Çerez Kasası, Medya/Altyazı/Veri/Görüntü/Video/Ses/Ofis/Gizlilik motorları, Global Arama `Ctrl+K`, Çöp Kutusu & Yinelenen Bulucu, Formüllü Tablo Düzenleyici `OF-02` ve 20 Şablonlu Katmanlı Tasarım Stüdyosu `DS-01..07`).
> **Yedek / Tek Komutta Geri Alma:**
> ```bash
> bash docs/backups/2026-12-20-unified/rollback.sh
> ```

---

## 1. Sert Kısıtlar ve Doğrulama Özeti

| Kontrol | Sonuç | Kanıt |
|---|---|---|
| **Sürüm Kilidi (`package.json`)** | ✅ `1.4.9-beta.2` korundu | `npm run check:version` → `0` |
| **Yeni npm Paketi** | ✅ **0** yeni bağımlılık | `package.json` değişmedi |
| **Mevcut Tasarım / px Kilidi** | ✅ Sıfır piksel değişiklik | Yeni UI'lar yalnızca tembel (`React.lazy`) modal/çekmece |
| **Kural #37 (Video Editör Transport Bar)** | ✅ Dokunulmadı | `PreviewMonitor.tsx` ve `StudioBottomBar.tsx` el değmedi |
| **Fontkit İlk Yükleme Koruması** | ✅ `0` preload | `grep -c fontkit dist/index.html` → `0` |
| **XSS / Raw HTML Güvenliği (`I-09`)** | ✅ `0` gerçek kullanım | `src/` içinde JSX `dangerouslySetInnerHTML` yok |
| **TR / EN Eşitliği** | ✅ Temiz | `npm run check:i18n` → `0` |
| **TypeScript Tip Kontrolü** | ✅ `0` hata | `npx tsc --noEmit` → `0` |
| **Otomatik Test Paketi** | ✅ **101 / 101 geçti** | `npm run qa:gate` → `101 pass, 0 fail` |
| **Üretim Derlemesi (`vite build`)** | ✅ Başarılı (4.42s) | Tüm yeni modüller ayrı lazy chunk'larda |

### Üretilen Lazy Chunk Boyutları (`vite build`)
- `deviceGuard` → `1.39 kB` (`gzip 0.74 kB`)
- `audioExtras` → `3.82 kB` (`gzip 1.63 kB`)
- `GlobalSearchOverlay` → `6.43 kB` (`gzip 2.32 kB`)
- `docOfficeExtras` → `6.48 kB` (`gzip 2.99 kB`)
- `pdfPostProcess` → `7.07 kB` (`gzip 2.82 kB`)
- `pdfTextEdit` → `9.02 kB` (`gzip 3.80 kB`)
- `VideoExtrasDrawer` → `15.50 kB` (`gzip 3.95 kB`)
- `LibrarySmartDrawer` → `16.12 kB` (`gzip 4.14 kB`)
- `SpreadsheetEditorModal` → `16.87 kB` (`gzip 5.34 kB`)
- `PdfDirectEditModal` → `23.03 kB` (`gzip 6.12 kB`)
- `PdfAdvancedToolsPanel` → `23.74 kB` (`gzip 5.50 kB`)
- `DownloaderExtrasDrawer` → `28.30 kB` (`gzip 7.91 kB`)
- `MediaConvertersDrawer` → `28.75 kB` (`gzip 7.17 kB`)
- `DesignStudioModal` → `30.67 kB` (`gzip 8.54 kB`)

---

## 2. Bilinçli Olarak Dokunulmayan / Kapsam Dışı Maddeler (Antigravity Boşa Uğraşmasın)

| Madde | Gerçek Durum / Neden Dokunulmadı? |
|---|---|
| **`I-09` (`dangerouslySetInnerHTML`)** | Araştırma belgesinde yanlış alarmdı. `src/` genelinde **0** gerçek JSX kullanımı var (yalnızca `DocumentViewerModal.tsx:62`'de "no raw HTML injection" açıklaması). |
| **`StudioBottomBar.tsx` / Video Editör Transport Bar** | **Kural #37 kilidi**: Video Editör oynatma çubuğuna dokunulmadı; yetim `StudioBottomBar.tsx` bilinçli olarak bırakıldı. |
| **`PDF-10` (PKCS#7 / PAdES kriptografik sertifikalı imza)** | Yerel WebCrypto ile X.509/ASN.1 PKCS#7 gömümü yeni ağır kütüphane (`node-forge`/`pkijs`) gerektirir; sıfır yeni paket kuralı gereği ertelendi. |
| **`DL-10` (Native 8-parçalı Kotlin indirici) & RAR/7z native WASM** | Android Kotlin/Gradle native katmanı veya ek WASM bağımlılığı gerektirir; mevcut web/JS katmanını riske atmadan ayrı native PR'a bırakıldı. |
| **Bulut hesap / sunucu zorunlu işler (AI dublaj, bulut OCR, ekip senkronizasyonu)** | MorphMobile yerel-öncelikli ve hesapsız mimari kuralı gereği kapsam dışı. |
| **`N-04` (Dosya Hash Hesaplayıcı UI)** | `src/components/FileActionsModal.tsx` içinde zaten satır içi MD5/SHA-1/SHA-256/SHA-512 + karşılaştırıcı mevcut; bu turda eksik olan `Copy` i18n anahtarı (`I-04`) ve ortak `downloadIntegrity.ts` motoru eklendi. |

---

## 3. Uygulanan Tüm Maddelerin Kodlu ve Dosyalı Envanteri

### A. Dalga 1 — P0 Hata Düzeltmeleri, Güvenlik ve Temel Altyapı

| Kod | Özet | Dosyalar | Doğrulama Testi |
|---|---|---|---|
| **I-01** | `libraryAutoCleanDays` ayarı artık gerçekten çalışıyor (yıldızlı öğeler korunur, `0` kapalı) | `src/engine/libraryDb.ts` (`selectAutoCleanCandidates`, `autoCleanLibrary`), `src/App.tsx` (açılışta sessiz tetikleme) | `tests/unified-wave1-and-integrity.test.mjs` |
| **I-03** | `videoTimelineEngine.ts` içindeki eski `'1.4.9-beta.1'` sürümü `'1.4.9-beta.2'` yapıldı; `check-version.mjs` bu dosyayı da denetliyor | `src/engine/videoTimelineEngine.ts`, `scripts/check-version.mjs` | `tests/unified-wave1-and-integrity.test.mjs` |
| **I-04** | Eksik `Copy` anahtarı + yeni özelliklerin tüm TR/EN anahtarları eklendi | `src/data/i18n.ts` | `tests/unified-wave1-and-integrity.test.mjs` + `npm run check:i18n` |
| **I-06** | `README.md` ve `README.tr.md` satır 9'daki literal PowerShell `` `n> `` kaçış bozulması temizlendi | `README.md`, `README.tr.md` | `tests/unified-wave1-and-integrity.test.mjs` |
| **I-07** | Değişiklik günlüğü belgelerine tarihsel snapshot üst bilgisi eklendi | `docs/ANTIGRAVITY_CHANGE_LOG.md`, `docs/OPTIONAL_ITEMS_AND_CONSULTATION.md`, `docs/AI_STUDIO_CHANGE_LOG.md` | Manuel / doküman denetimi |
| **I-08 / DL-04 / EX-03** | RFC 1321 saf JS MD5 + WebCrypto SHA-256/SHA-512, HTTP header digest ayrıştırma, GitHub release `digest` doğrulaması ve `verified / mismatch / unverified` rozeti | `src/engine/downloadIntegrity.ts`, `src/engine/githubUpdater.ts` | `tests/unified-wave1-and-integrity.test.mjs` |
| **I-10** | `scripts/qa-web.mjs` puppeteer eksikliğinde sahte `exit 0` yerine belirgin `exit 2` verir | `scripts/qa-web.mjs` | Kod kontratı |
| **I-11** | `tests/v3-safe-package.test.mjs` içindeki kırılgan regex esnek ve güvenli hale getirildi | `tests/v3-safe-package.test.mjs` | `npm run qa:gate` |
| **DL-01** | Yetim `downloadQueueStore.ts` `LinkDownloaderPro.tsx` kuyruğuna bağlandı | `src/engine/downloadQueueStore.ts`, `src/components/LinkDownloaderPro.tsx` | `tests/downloader-and-media-extras.test.mjs` |
| **DL-08** | Android `ACTION_SEND` / `ACTION_SEND_MULTIPLE` çoklu URL ayrıştırıcı + güvenli şema filtresi (`http`/`https`) | `src/engine/shareIntentParser.ts` (`extractSharedUrls`) | `tests/unified-wave1-and-integrity.test.mjs` |
| **EX-01** | Düşük RAM + 4K WASM OOM risk koruyucu (`1080p` / `720p` önerisi) | `src/engine/deviceGuard.ts` (`checkExportMemoryRisk`) | `tests/unified-wave1-and-integrity.test.mjs` |

#### Önemli Kod Sözleşmeleri (Dalga 1)
```ts
// src/engine/libraryDb.ts (I-01)
export function selectAutoCleanCandidates<T extends {id: string; createdAt: number; starred?: boolean; deletedAt?: number}>(
  items: T[],
  autoCleanDays: number,
  now = Date.now()
): string[] {
  if (!Number.isFinite(autoCleanDays) || autoCleanDays <= 0) return [];
  const cutoff = now - Math.floor(autoCleanDays) * 86_400_000;
  return items
    .filter((it) => !it.starred && !it.deletedAt && it.createdAt > 0 && it.createdAt < cutoff)
    .map((it) => it.id);
}

// src/engine/downloadIntegrity.ts (DL-04 / I-08 / EX-03)
export async function verifyDownloadedBlob(
  blob: Blob,
  expected: {sha256?: string; sha512?: string; md5?: string; expectedSize?: number}
): Promise<IntegrityVerificationResult>;
export function getIntegrityBadgeState(res: IntegrityVerificationResult, lang: 'tr' | 'en'): {tone: 'ok' | 'warn' | 'error'; label: string};
```

---

### B. PDF-11 Doğrudan PDF Düzenleyici + Gelişmiş PDF Araçları

**Kullanıcı talebi:** *"Ben direkt mevcut PDF düzeltiliyor olabilmek istiyorum — sıfır bozulmayla."*

#### Mimari Tasarım (Hibrit Vektör Koruma + Sıfır Bozulma)
1. **Dokunulmayan sayfalar %100 orijinal vektör kalır** — `pdf-lib` tüm belgeyi yeniden rasterize etmez; yalnızca kullanıcının değiştirdiği satır/katman üzerine hassas maskeleme (`maskColor`) + yeni metin/şekil/damga uygular.
2. **Türkçe ve Unicode tam desteği** — `Ş, ş, Ğ, ğ, İ, ı, Ç, ç, Ö, ö, Ü, ü` tespit edildiğinde `@pdf-lib/fontkit` yalnızca o an dinamik `import()` ile yüklenir (`dist/index.html` preload = `0`).
3. **Taranmış / metin katmansız PDF fallback** — `pdfjs-dist` metin katmanı boş dönerse kullanıcıya tek tıkla yerleşik `Tesseract.js` OCR önerisi sunulur.
4. **Hafif giriş kancaları** — `PdfCanvasViewer.tsx` ve `PdfAndArchiveProModal.tsx` içine yalnızca tembel (`React.lazy`) modal tetikleyicileri eklendi; mevcut PDF görüntüleyici/araç çubuğu düzeni bozulmadı.

| Kod | Özellik | Dosyalar | Doğrulama Testi |
|---|---|---|---|
| **PDF-11** | Doğrudan Metin Düzenleme + 5 Araç: **1) Doğrudan Metin** (satır tıklayıp değiştirme, punto/renk/maske), **2) Yeni Metin Kutusu**, **3) Şekil/Vurgu** (dikdörtgen/çizgi/ok/fosforlu), **4) Damga** (ONAYLANDI, GİZLİ, TASLAK, ÖDENDİ, ÖZEL), **5) Sayfa Yönetimi** (döndür/çoğalt/boş sayfa ekle/sil) + Undo/Redo | `src/engine/pdfTextEdit.ts`, `src/components/PdfDirectEditModal.tsx`, `src/components/PdfCanvasViewer.tsx`, `src/components/PdfAndArchiveProModal.tsx` | `tests/pdf-direct-edit-and-tools.test.mjs` |
| **PDF-02** | **Güvenli Redaksiyon** — yalnızca sansür kutusu olan sayfaları PNG olarak yakıp yeniden gömer (altındaki metin katmanı %100 kopyalanamaz olur; diğer sayfalar vektör kalır) | `src/engine/pdfPostProcess.ts` (`burnRedactionsSafely`), `src/components/PdfCanvasViewer.tsx` (`safeBurnRedact` geçişi) | `tests/pdf-direct-edit-and-tools.test.mjs` |
| **PDF-04** | **Sayfa Kırpma (CropBox), Bates Numaralandırma, Üst/Alt Bilgi** | `src/engine/pdfPostProcess.ts` (`cropPdfPages`, `addBatesNumbers`, `addPdfHeaderFooter`), `src/components/PdfAdvancedToolsPanel.tsx` | `tests/pdf-direct-edit-and-tools.test.mjs` |
| **PDF-05** | **PDF Metadata Düzenleyici** (Başlık, Yazar, Konu, Anahtar Kelimeler, Oluşturan, Üretici) | `src/engine/pdfPostProcess.ts` (`getPdfMetadata`, `setPdfMetadata`), `src/components/PdfAdvancedToolsPanel.tsx` | `tests/pdf-direct-edit-and-tools.test.mjs` |
| **PDF-06** | **PDF Ek Dosya Gömme & Listeleme** (`PDFHexString`/`PDFString` UTF-16BE `decodeText()` ile Türkçe dosya adı uyumlu) | `src/engine/pdfPostProcess.ts` (`attachFilesToPdf`, `listPdfAttachments`), `src/components/PdfAdvancedToolsPanel.tsx` | `tests/pdf-direct-edit-and-tools.test.mjs` |
| **PDF-01** | **İki PDF Karşılaştırma** (sayfa bazlı metin farkı + piksel fark yüzdesi) | `src/engine/pdfPostProcess.ts` (`comparePdfTextPages`, `computeImagePixelDiffPercent`), `src/components/PdfAdvancedToolsPanel.tsx` | `tests/pdf-direct-edit-and-tools.test.mjs` |
| **PDF-08** | **Son Okuma Konumu & Yer İmleri** (IndexedDB v2 `reader_state` deposu; belge açılışında otomatik sayfa/zoom geri yükler) | `src/engine/libraryDb.ts` (`buildReaderDocKey`, `getPdfReaderState`, `savePdfReaderState`), `src/components/PdfCanvasViewer.tsx` | `tests/search-trash-spreadsheet-design.test.mjs` |
| **N-08** | **A4 Kitapçık Düzeni (Saddle-Stitch Imposition)** | `src/engine/pdfPostProcess.ts` (`computeBookletPageOrder`, `createBookletPdf`), `src/components/PdfAdvancedToolsPanel.tsx` | `tests/pdf-direct-edit-and-tools.test.mjs` |

#### Önemli Kod Sözleşmesi (`pdfTextEdit.ts` & `pdfPostProcess.ts`)
```ts
// src/engine/pdfTextEdit.ts (PDF-11)
export function extractEditableTextLines(items: RawPdfTextItem[], pageWidth: number, pageHeight: number, pageNumber: number): EditablePdfTextLine[];
export async function applyPdfTextAndOverlayEdits(
  sourcePdfBytes: Uint8Array | ArrayBuffer,
  ops: PdfDirectEditPayload
): Promise<{bytes: Uint8Array; modifiedPages: number[]; totalPages: number; usedUnicodeFont: boolean}>;

// src/engine/pdfPostProcess.ts (PDF-02 / PDF-06)
export async function burnRedactionsSafely(
  pdfBytes: Uint8Array | ArrayBuffer,
  boxesByPage: Record<number, RedactionBox[]>,
  opts: SafeRedactionOptions
): Promise<{bytes: Uint8Array; burnedPages: number[]; untouchedPages: number[]}>;
```

---

### C. İndirici Kurtarma, Çerez Kasası ve Kuyruk Araçları

| Kod | Özellik | Dosyalar | Doğrulama Testi |
|---|---|---|---|
| **DL-07** | **`.morphpart` Süresi Dolmuş Bağlantı Yenileme + 64 KB / ETag / Last-Modified Doğrulama** (`validateResumeCompatibility`, `compareProbeSamples`) | `src/engine/resumeValidator.ts` | `tests/downloader-and-media-extras.test.mjs` |
| **DL-07** | **Yerel Şifreli Çerez / Site Header Kasası** (AES-GCM 256-bit cihaz-lokal anahtar + Netscape `cookies.txt` ayrıştırıcı + `SettingsScreen` gizli alan kilidi) | `src/engine/cookieVault.ts`, `src/components/SettingsScreen.tsx` (`secretKeys`), `src/data/models.ts` | `tests/downloader-and-media-extras.test.mjs` |
| **DL-02** | **İndirme Zaman Penceresi** (`HH:MM–HH:MM`, gece yarısı taşması destekli `isWithinScheduleWindow`) | `src/engine/downloadQueueStore.ts`, `src/data/models.ts`, `src/engine/libraryDb.ts` | `tests/downloader-and-media-extras.test.mjs` |
| **DL-03** | **Seri / Aralık URL Üretici** (`img_[001-050].jpg`, `[a-z]` ve adım desteği; `LinkDownloaderPro` toplu kutusuna bağlı) | `src/engine/urlBatchGenerator.ts` (`expandUrlPattern`), `src/components/LinkDownloaderPro.tsx` | `tests/downloader-and-media-extras.test.mjs` |
| **DL-05** | **Ayna (Mirror) URL Otomatik Yedekleme** (`mirrorUrls` alanı ve `failoverToNextMirror` kuyruk geçişi) | `src/engine/downloadQueueStore.ts` | `tests/downloader-and-media-extras.test.mjs` |
| **DL-06** | **Dosya Adı Şablonu + Çakışma Politikası** (`{title}`, `{date}`, `{quality}`, `{ext}`, `{index}` + `rename / overwrite / skip`) | `src/engine/urlBatchGenerator.ts` (`formatDownloadFilename`, `resolveFilenameConflict`) | `tests/downloader-and-media-extras.test.mjs` |

---

### D. Medya, Altyazı, Veri, Görüntü, Video, Ses, Ofis ve Gizlilik Motorları

Tümü **sıfır yeni npm paketiyle**, tarayıcı WebCrypto / Canvas / WebAudio / JSZip / FFmpeg argüman üretimi üzerine kurulmuş saf TypeScript motorlarıdır:

| Kod | Modül | Öne Çıkan İhraç Edilen Fonksiyonlar |
|---|---|---|
| **CV-01** | `src/engine/subtitleToolkit.ts` | `parseSubtitles`, `serializeSubtitles` (`SRT ↔ VTT ↔ ASS ↔ SBV`), `shiftSubtitleTiming` (ms kaydırma + hız ölçeği), `mergeDuplicateSubtitles`, `findSubtitleOverlapIssues` |
| **CV-04** | `src/engine/dataConvert.ts` | `convertStructuredData` (`JSON ↔ CSV ↔ TSV ↔ XML ↔ YAML`), `parseYamlLite`, `toYamlLite`, `xmlToObjectLite`, `objectToXmlLite` |
| **AI-04 / AI-05 / AI-06** | `src/engine/imageEnhanceOps.ts` | `autoEnhanceImageData` (yerel histogram germe + gray-world beyaz dengesi), `applyCloneStamp` (yumuşak fırça klonlama), `applySpotHeal` (komşu doku harmanlama), `upscaleImageData2x` (unsharp + 4096 px güvenli bellek sınırı) |
| **VE-01 / VE-02 / VE-04 / VE-06 / VE-07 / VE-13 / VE-14 / N-01 / N-02** | `src/engine/videoMediaExtras.ts` | `computeAutoReframeCrop` (`16:9 ↔ 9:16 ↔ 1:1 ↔ 4:5`), `KINETIC_CAPTION_STYLES` (12 stil) + `buildKineticAssScript`, `detectBeatTimestamps` (vuruşla montaj), `buildAutoDuckingFilter` (ses eğme), `buildSlideshowFilterArgs` (fotoğraf→video), `SYNTH_SFX_PRESETS` + `synthesizeSfxWav` (10 yerel sentez SFX), `extractChapterMarkersFromText`, `generateThumbnailSheetLayout`, `buildSilenceRemoveFilter` |
| **CV-02 / CV-08 / N-07** | `src/engine/audioExtras.ts` | `buildAudioConvertArgs` (`FLAC`, `Opus`, `ALAC`, `MP3`, `WAV`, `M4A`), `parseLoudnormStats` + `buildTwoPassLoudnormArgs` (`-14 / -16 / -23 LUFS`), `analyzeAudioClippingAndSpectrum` (tepe/RMS/clipping/bant enerjisi) |
| **OF-01 / OF-03 / OF-04 / N-03 / N-05 / N-06** | `src/engine/docOfficeExtras.ts` | `findAndReplaceText` (regex/harf duyarlılığı + önizleme), `extractOrderedPptxSlides` (`ppt/slides/slideN.xml` sırası), `scanDocumentPrivacy` (TCKN, IBAN, kredi kartı Luhn, e-posta, telefon tespiti & maskeleme), `encryptMorphLock` / `decryptMorphLock` (AES-256-GCM + PBKDF2 `.morphlock` zarfı), `buildBatchQrZipPlan` (toplu QR ZIP planı) |

---

### E. Global Arama, Kütüphane Zekâsı, Formüllü Tablo ve Katmanlı Tasarım Stüdyosu

| Kod | Özellik | Dosyalar | Doğrulama Testi |
|---|---|---|---|
| **UX-01** | **Global Arama (`Ctrl/Cmd+K`)** — Türkçe `İ/ı/Ş/Ğ/Ü/Ö/Ç` normalize araması; araçlar, kütüphane dosyaları, ayarlar ve hızlı eylemler tek tuşla aranır | `src/engine/globalSearch.ts`, `src/components/GlobalSearchOverlay.tsx`, `src/App.tsx` | `tests/search-trash-spreadsheet-design.test.mjs` |
| **UX-02** | **Etiketler & Akıllı Albümler** (IndexedDB v2 `item_meta` + `albums` depoları) | `src/engine/libraryDb.ts` (`normalizeTagList`, `filterItemsBySmartAlbum`, `setItemTags`, `listSmartAlbums`, `saveSmartAlbum`) | `tests/search-trash-spreadsheet-design.test.mjs` |
| **UX-03** | **30 Günlük Çöp Kutusu (Soft-Delete)** (`trashExportItem`, `restoreTrashedItem`, `purgeExpiredTrash` açılışta otomatik temizlenir) | `src/engine/libraryDb.ts`, `src/App.tsx` | `tests/search-trash-spreadsheet-design.test.mjs` |
| **UX-04** | **Yinelenen Dosya Bulucu** (önce boyut gruplama, sonra SHA-256 doğrulama + kazanılacak bayt hesabı) | `src/engine/duplicateFinder.ts` (`findDuplicateFiles`) | `tests/search-trash-spreadsheet-design.test.mjs` |
| **UX-06** | **Depolama Dağılım Analizi** (kategori bazlı boyut/yüzde raporu) | `src/engine/storageMetrics.ts` (`computeStorageBreakdown`) | `tests/search-trash-spreadsheet-design.test.mjs` |
| **UX-08** | **Klavye Odak & Azaltılmış Hareket Erişilebilirliği** (`:focus-visible` tema halkası + `prefers-reduced-motion: reduce`) | `src/index.css` | CSS doğrulaması |
| **OF-02** | **Formüllü Tablo Düzenleyici (`CSV / TSV / XLSX`)** — `SUM, AVERAGE, MIN, MAX, COUNT, IF, ROUND, ABS, CONCAT, UPPER, LOWER, LEN` + döngüsel başvuru koruması (`#CYCLE!`) + saf JSZip XLSX okuma/yazma + `DocumentViewerModal` içinden tembel açılış | `src/engine/spreadsheetEngine.ts`, `src/components/SpreadsheetEditorModal.tsx`, `src/components/DocumentViewerModal.tsx`, `src/App.tsx` | `tests/search-trash-spreadsheet-design.test.mjs` |
| **DS-01..07 / EX-02** | **Katmanlı Tasarım Stüdyosu** — 20 çevrimdışı şablon (Instagram, Reels/TikTok, YouTube Kapak, A4 Poster, Kartvizit, CV, Fatura, Sunum), katman sıralama/kilitleme/gizleme, manyetik hizalama rehberleri, Marka Kiti (renk/font), Magic Resize, PNG/PDF dışa aktarım ve `.morphdesign.json` proje kaydı | `src/engine/designEngine.ts`, `src/data/designTemplates.ts`, `src/components/DesignStudioModal.tsx`, `src/App.tsx` | `tests/search-trash-spreadsheet-design.test.mjs` |

---

### F. Tamamlama Dalgası — Tüm Motorların UI Bağlantısı, Sunucu Sertleştirme ve Taslak Kurtarma

İlk birleşik dalgada motor+test olarak eklenen tüm eksikler, mevcut tasarım ve Kural #37'ye dokunmadan tembel (`React.lazy`) çekmeceler ve satır içi kompakt kancalarla doğrudan kullanıcı arayüzüne bağlandı:

| Kod | Tamamlanan UI / Davranış | Dosyalar | Doğrulama Testi |
|---|---|---|---|
| **DL-06 (Sunucu)** | `POST /api/download-range` yasaklı başlıkları (`host`, `cookie`, `authorization`, `proxy-authorization`, `x-forwarded-for`, `x-real-ip`, `connection`, `transfer-encoding`, `te`) açık **HTTP 400** ile reddeder; yalnızca güvenli allowlist (`User-Agent`, `Referer`, `Origin`, `Accept-Language`) iletir | `server.ts` | `tests/completion-gap-fixes.test.mjs` |
| **DL-08 (Çoklu Paylaşım)** | `ACTION_SEND / ACTION_SEND_MULTIPLE` paylaşım yakalayıcı tüm paylaşılan bağlantıları `extractSharedUrls` ile çıkarıp `addQueueItems` üzerinden kuyruğa ekler | `src/App.tsx` | `tests/completion-gap-fixes.test.mjs` |
| **DL-02 / 05 / 06 / 07 UI** | **İndirici Ekstraları Çekmecesi** (`.morphpart` yeni URL doğrulama, yapılandırılmış `cookies.txt` Kasası, indirme zaman penceresi `HH:MM–HH:MM`, ayna URL'ler, site bazlı güvenli başlıklar) | `src/components/DownloaderExtrasDrawer.tsx`, `src/components/LinkDownloaderPro.tsx` | `tests/completion-gap-fixes.test.mjs` |
| **PDF-06 (Gömülü Görseller)** | PDF içindeki gömülü XObject görselleri (`.jpg`, `.jp2` vb.) yeniden sıkıştırmadan tek tıkla / ZIP olarak çıkarma | `src/engine/pdfPostProcess.ts` (`extractPdfEmbeddedImages`), `src/components/PdfAdvancedToolsPanel.tsx` | `tests/completion-gap-fixes.test.mjs` |
| **PDF-07 (Tuval Silgi & Taşı)** | PDF tuvalinde tek çizgi/not/redaksiyon silgisi (`eraser`) ve sürükle-taşı (`move`) araçları | `src/components/PdfCanvasViewer.tsx` | `tests/completion-gap-fixes.test.mjs` |
| **UX-02 / 03 / 04 / 06 UI** | **Kütüphane Akıllı Çekmecesi** (30 günlük Çöp Kutusu geri yükle/boşalt, SHA-256 Yinelenen Dosya Bulucu ve tek tık temizleme, Etiketler & Akıllı Albümler) + mevcut Depolama kartı içinde canlı kota/SW önbellek dağılımı | `src/components/LibrarySmartDrawer.tsx`, `src/components/LibraryScreen.tsx` | `tests/completion-gap-fixes.test.mjs` |
| **UX-01 (Mobil Arama)** | Üst başlığa Ayarlar yanına tek dairesel Arama (`Ctrl+K`) butonu eklendi; mobil kullanıcılar tüm yeni stüdyo ve dönüştürücülere tek dokunuşla ulaşır | `src/App.tsx`, `src/components/GlobalSearchOverlay.tsx` | `tests/completion-gap-fixes.test.mjs` |
| **OF-01 / 03 / 04 UI** | `DocumentViewerModal` düzenleme modunda Bul & Değiştir + canlı kelime/satır/okuma süresi istatistiği; Hızlı Görünümde sırası korunmuş PPTX slayt kartları | `src/engine/officeOps.ts`, `src/components/DocumentViewerModal.tsx` | `tests/completion-gap-fixes.test.mjs` |
| **N-03 / N-05 / N-06 UI** | `FileActionsModal` içinde Gizlilik Ön-Taraması (`scanPrivacyMetadata`) + Çoklu Dosya Şifreli `.morphlock` AES-256-GCM Kapsülü; `QrStudioModal` içinde Toplu QR ZIP (`batch` modu) | `src/components/FileActionsModal.tsx`, `src/components/QrStudioModal.tsx` | `tests/completion-gap-fixes.test.mjs` |
| **AI-04 / 05 / 06 UI** | `ImageDevelopPanel` içinde Tek Tık Oto İyileştirme, Harmonik Leke Silici, Klon Damgası (`Clone`) ve 4096px korumalı 2× Büyüt & Keskinleştir | `src/components/ImageDevelopPanel.tsx` | `tests/completion-gap-fixes.test.mjs` |
| **N-07 UI** | `AudioProStudio` dalga formu altında canlı Tepe/RMS dBFS, Kırpılma (Clipping) rozeti ve 24-bant spektrum şeridi | `src/components/AudioProStudio.tsx` | `tests/completion-gap-fixes.test.mjs` |
| **VE-01/02/04/06/07/13/14 + EX-01** | `StudioHeader` üzerinden (Kural #37 bozulmadan) açılan **Video Ekstraları Çekmecesi** (12 Kinetik `.ass`, 15 sentez SFX WAV, Beat-Sync & Ducking filtresi, Auto-Reframe / Arka Plan, Foto→Video Ken Burns planı) + `ExportConfirmPopup` içinde `EX-01` OOM bellek uyarısı ve tek tık **1080p Güvenli Modu** | `src/components/VideoExtrasDrawer.tsx`, `src/components/VideoEditor/StudioHeader.tsx`, `src/components/VideoEditor/EditorPopups.tsx`, `src/components/VideoEditor.tsx` | `tests/completion-gap-fixes.test.mjs` |
| **CV-01/02/04/08 + N-01/02 UI** | **Medya & Veri Dönüştürücü Çekmecesi** (`SRT/VTT/ASS/SBV` + ms kaydırma, `JSON/CSV/XML/YAML`, FLAC/Opus/ALAC + 2-Pass LUFS, Kayıpsız `-c copy` Hızlı Kes & A/V Senkron `±ms`) | `src/components/MediaConvertersDrawer.tsx`, `src/App.tsx` | `tests/completion-gap-fixes.test.mjs` |
| **N-10 (Taslak Kurtarma)** | Kaydedilmemiş belge metin düzenlemeleri için 48 saat ömürlü taslak kaydı + uygulama açılışında tek satırlık **"Kaldığın Yerden Devam Et"** kurtarma çubuğu | `src/engine/workDraftStore.ts`, `src/engine/sessionDraftDb.ts`, `src/components/DocumentViewerModal.tsx`, `src/App.tsx` | `tests/completion-gap-fixes.test.mjs` |
| **Android Köprü Kancaları** | `MorphEnginesPlugin` içine `hashFile`, `saveVaultSecret`, `loadVaultSecret`, `deleteVaultSecret` native köprü tanımları ve otomatik WebCrypto yedek sarmalayıcıları eklendi | `src/engine/morphEnginesBridge.ts` | `tests/completion-gap-fixes.test.mjs` |

---

### G. Android Native Repo Tamamlayıcı Notu (`android/` Klasörü Dışarıda)

Bu web çalışma alanında `android/` klasörü yer almadığından, JS/Capacitor köprüsü (`src/engine/morphEnginesBridge.ts` ve `src/App.tsx`) tam olarak bağlandı ve native eklenti yokken otomatik WebCrypto yedek yoluna düşecek şekilde korundu. Android APK derleme reposunda (`android/`) yalnızca şu iki küçük native ekleme yeterlidir:
1. **`AndroidManifest.xml`**: Mevcut `ACTION_SEND` `intent-filter` bloğunun yanına `android.intent.action.SEND_MULTIPLE` (`text/plain` + `*/*`) eklenerek çoklu paylaşılan URL/dosyaların `MainActivity` üzerinden `urls[]` olarak geçirilmesi.
2. **`MorphEnginesPlugin.java`**:
   - `@PluginMethod public void hashFile(PluginCall call)` — `java.security.MessageDigest` (`SHA-256` / `SHA-512` / `MD5`) ile 64 KB akış tamponu üzerinden OOM olmadan özet üretip `{hash, algorithm, size}` döndürmesi.
   - `@PluginMethod public void saveVaultSecret / loadVaultSecret / deleteVaultSecret` — Android `EncryptedSharedPreferences` / `AndroidKeyStore` (AES256-GCM) ile şifreli çerez anahtarını saklaması.

---

## 4. Antigravity İçin Doğrulama & Tartma Promptu

Aşağıdaki bloğu doğrudan Antigravity'ye yapıştırarak tüm değişiklikleri gerçek kod üzerinde madde madde **`DOĞRU / DÜZELTİLMELİ / RİSKLİ`** olarak denetletebilirsin:

```markdown
MorphMobile (`husedogan/morphmobile`, v1.4.9-beta.2) deposunda AI Studio tarafından yapılan birleşik geliştirmeyi (bkz. `docs/AI_STUDIO_UNIFIED_AUDIT_REPORT.md` ve `docs/AI_STUDIO_CHANGE_LOG.md` Bölüm I) gerçek kod dosyalarını okuyarak teknik olarak tartmanı istiyorum.

### Denetim Kuralları
1. **Henüz hiçbir kodu değiştirme** — önce rapor çıkar.
2. Her maddeyi şu 3 etiketten biriyle sınıflandır:
   - `DOĞRU`: Sözleşme, güvenlik, performans, tasarım kilidi ve test kapsamı temiz.
   - `DÜZELTİLMELİ`: Mantık/kenar durum/i18n/UI bağlama eksiği var (dosya + satır + somut düzeltme önerisi yaz).
   - `RİSKLİ`: Regresyon, bellek/WASM OOM, bundle şişmesi veya güvenlik riski taşıyor (nedenini ve geri alma/iyileştirme yolunu yaz).
3. Özellikle şu 8 kritik noktayı satır satır kontrol et:
   - **Sürüm & Paket Kilidi:** Güncel sürüm `v1.4.9-beta.5`, 0 yeni npm paketi, `npm run qa:gate` (**141/141** test) ve `npm run build` geçiyor mu?
   - **Fontkit Preload Kilidi:** `grep -c fontkit dist/index.html` kesin `0` mı? `pdfTextEdit.ts` içinde `@pdf-lib/fontkit` yalnızca dinamik `import()` ile mi yükleniyor?
   - **Kural #37 & Mevcut Tasarım Kilidi:** `PreviewMonitor.tsx`, `StudioBottomBar.tsx`, mevcut tema CSS tokenları ve 361px dar ekran yerleşimi bozulmuş mu?
   - **PDF-11 Doğrudan Düzenleyici (`pdfTextEdit.ts` + `PdfDirectEditModal.tsx`) & PDF-06/07:** Dokunulmayan sayfalar gerçekten %100 vektör kalıyor mu? `extractPdfEmbeddedImages` ve `PdfCanvasViewer` `eraser`/`move` araçları mevcut PDF akışlarını bozuyor mu?
   - **PDF-02 Güvenli Redaksiyon & PDF-06 Ekler (`pdfPostProcess.ts`):** `burnRedactionsSafely` yalnızca redaksiyonlu sayfayı mı rasterize ediyor? `listPdfAttachments` UTF-16BE (`PDFHexString`) dosya adlarını doğru çözüyor mu?
   - **IndexedDB v2 Migrasyonu (`libraryDb.ts`) & `LibrarySmartDrawer`:** Mevcut v1 kullanıcı verisi (exports, starred) veri kaybı olmadan v2'ye geçiyor mu? `autoCleanLibrary` (I-01) ve `purgeExpiredTrash` (UX-03) yıldızlı dosyaları kesin koruyor mu?
   - **Sunucu & İndirici Güvenliği (`server.ts`, `DownloaderExtrasDrawer.tsx`, `downloadIntegrity.ts`, `cookieVault.ts`, `resumeValidator.ts`, `shareIntentParser.ts`):** `/api/download-range` yasaklı başlıkları (`host`, `cookie`, `authorization` vb.) HTTP 400 ile reddediyor mu? `secretKeys` dışa aktarımda çerez/token sızmasını engelliyor mu? `javascript:` / `file:` URL'leri engelleniyor mu?
   - **Yeni UI Çekmeceleri & Taslak Kurtarma (`VideoExtrasDrawer`, `MediaConvertersDrawer`, `ImageDevelopPanel`, `AudioProStudio`, `EditorPopups` EX-01, `FileActionsModal` N-03/05, `QrStudioModal` N-06, `workDraftStore` N-10):** Tümü tembel (`React.lazy`) veya hafif satır içi kanca olarak mı çalışıyor, bellek/performans veya regresyon riski var mı?

### Çıktı Biçimi
1. Özet Karar Tablosu (`Madde | Durum (DOĞRU/DÜZELTİLMELİ/RİSKLİ) | Dosya:Satır | Kısa Gerekçe`)
2. Eğer varsa `DÜZELTİLMELİ` ve `RİSKLİ` maddeler için önceliklendirilmiş minimum müdahale listesi
3. Tek satırlık genel onay / geri alma tavsiyesi (gerektiğinde `bash docs/backups/2026-12-20-unified/rollback.sh` kullanılabilir).
```
