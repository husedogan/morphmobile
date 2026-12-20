# Morph Mobile — Antigravity Değişiklik Kaydı (`1.4.9-beta.1` dönemi — tarihsel kayıt)

**Son Güncelleme:** 2026-12-20  
**Taban Commit:** `b64bf8a` (AI Studio çıktıları `docs/AI_STUDIO_CHANGE_LOG.md` içinde ayrı tutulur)  
**Doğrulanan Durum:** `npm run qa:gate` (**68/68** test geçti, `tsc --noEmit` 0 hata, `check:i18n` **593/593**, `check:version` `v1.4.9-beta.1`) · `npm run build` (✓ `1.97s`, PWA `85` precache girişi)

---

## 1. Uygulanan Değişiklikler

### A. Ayar Güvenliği & Yeni Kontroller (`src/components/SettingsScreen.tsx`)
- **`SET-01`:** Ayarlar JSON yedeği dışa aktarmada hassas anahtarlar (`serverToken`, `cobaltApiKey`, `proDlDebridApiKey`) gizlendi; içe aktarmada `PREF_BOOL_KEYS` + izinli anahtar beyaz listesi doğrulaması eklendi.
- **`SET-03`:** Depolama sekmesi kategori "Temizle" düğmesine onay diyaloğu eklendi.
- **`SET-04`:** `system-storage` kaydı `expDedicatedStorageTab` kapalıyken de Ayarlar aramasında bulunur hale getirildi.
- **`SET-05`:** Normal kullanıcı için **"Ayarları Varsayılana Sıfırla"** düğmesi (onaylı; kitaplık dosyaları ve video projeleri korunur) eklendi.
- **`SET-07`–`SET-10`:**
  - İndirmeler sekmesi: **Hız Limiti** (`dlRateLimitKbps`: Sınırsız / 512 KB/s / 1 / 2 / 5 MB/s), **`yt-dlp` Kanalı** (`stable` / `nightly`), **Disk Alt Klasörü** (`dlAutoSubFolder`), **Tekrar İndirmeyi Atla** (`dlSkipDuplicates`), **Dosya Adı Şablonu** (`dlFilenameTemplate`).
  - Sistem sekmesi: **Çıktıda EXIF/GPS Temizle** (`autoStripExifOnExport`), **Kitaplık Oto Temizle** (`libraryAutoCleanDays`: Kapalı / 7 / 14 / 30 gün), **Varsayılan OCR Dili** (`defaultOcrLang`), **QR Hata Düzeltme** (`qrDefaultEcc`: `L/M/Q/H`).
- **`SET-11`:** Light Mode `amber-500`/`rose-500` kontrast sızıntıları düzeltildi.

### B. Ana Uygulama Bağlantıları (`src/App.tsx`)
- **`SET-06`:** `LibraryScreen`'e `onGoStudio`, `QrStudioModal`'a `onExportBlob` (Kitaplık kaydı + native indirme) ve `defaultEcc` bağlandı.

### C. Bağlantı İndirici (`src/components/LinkDownloaderPro.tsx`)
- **`DL-01`:** Ekrandan çıkınca (unmount) aktif kuyruk indirmesinin iptal edilmesi kaldırıldı.
- **`DL-11`:** Kuyruk satırlarına **yukarı/aşağı sıralama** düğmeleri eklendi; hata metnindeki `truncate` kaldırıldı.
- **`DL-13`:** Light Mode kontrast sızıntıları (`emerald-400`, `rose-500`) ve `break-all` düzeltildi.

### D. Test Uyumu (`tests/v3-safe-package.test.mjs`)
- Windows `\r\n` satır sonu uyumu eklendi (`ffSrc.replace(/\r\n/g, '\n')`).

---

## 2. Kalan İsteğe Bağlı UI Maddeleri
- **`DL-03`:** Alan adı bazlı WebView Çerez Kasası ekranı
- **`DL-04`:** Yarım kalan `.morphpart` kartında **"Yeni Bağlantı ile Devam Et"** düğmesi
- **`DL-05`:** Paylaşım gelince açılan **Kompakt Hızlı İndirme Alt Sayfası**

---

## 3. `v1.4.9-beta.2` (`deaafce`) Kapsamlı Denetim ve Düzeltmeler

**Tarih:** 2026-12-20  
**Sürüm:** `v1.4.9-beta.2` (artırılmadı — Özel Talimat 11, 35)  
**Ayrı Kayıt:** AI Studio değişiklikleri `docs/AI_STUDIO_CHANGE_LOG.md` içinde ayrı tutuldu, dokunulmadı.

### Uygulanan Düzeltmeler
1. **Yardım Merkezi Tasarım Yenilemesi (`src/components/SystemGuideFaqPanel.tsx`):** İç içe kart yığılması kaldırıldı; `Ayarlar → Sistem` içinde tek satırlık kompakt giriş kartına ve tıklandığında açılan sade Yardım Merkezi alt sayfasına (`Özellikler` / `Sınırlar` / `SSS` sekmeleri + SSS içi arama) dönüştürüldü. Teknik jargon temizlendi; açık/koyu tema kontrastı (`--accent-text`, `--warn-text`) düzeltildi.
2. **Multicam Örnekleme Hızı Sapması (`src/engine/videoTrackSync.ts`):** `computeAudioSyncOffset` içine `targetSampleRate` eklendi; `syncMulticamTracks` artık referans klibin hızını iki klibe birden uygulamak yerine her klibin kendi `track.sampleRate` değerini kullanıyor (44.1 kHz vs 48 kHz ~%8.8 kayma giderildi).
3. **Hareket Takibi Seek Kilitlenmesi (`src/components/VideoExtrasDrawer.tsx`):** `runMotionTrack` içinde `Math.abs(video.currentTime - t) >= 0.01` kontrolü, 1500ms zaman aşımı ve `error` dinleyicisi eklendi; `trackBusy` sonsuza dek takılı kalamaz.
4. **Üst Bar Sürükle-Bırak (`src/components/VideoEditor/MultiTrackTimeline.tsx`):** `pointercancel` ve pencere `blur` olayları artık yarım sürüklemeyi kaydetmek yerine iptal ediyor; `Sil` gizleme uyarısı tetiklendiğinde liste başa kaydırılıyor.
5. **Yerel AI Model Yöneticisi (`src/engine/localAiManager.ts`, `src/components/LocalAiModelsPanel.tsx`):** `lama-inpaint-q8` yanıltıcı etiketi/boyutu gerçek `lama_fp32.onnx` (~208 MB FP32) olarak düzeltildi; `QuotaExceededError` yakalama eklendi; açık tema kontrastı düzeltildi ve modellerin şu an yalnızca önbellekte tutulduğu (henüz araçlara ONNX runtime bağlantısı olmadığı) dürüstçe not düşüldü.
6. **Hızlı Arama Klavye Kaydırma (`src/components/GlobalSearchOverlay.tsx`):** `ArrowUp` / `ArrowDown` seçimlerinde aktif sonuç `scrollIntoView({block: 'nearest'})` ile görünür alanda tutuluyor.
7. **Eksik Bağımlılıklar (`npm install`):** `node-unrar-js`, `7z-wasm`, `node-forge` kuruldu; `dist/assets/unrar-De7VYsPt.wasm` (207.59 kB) ve `dist/assets/7zz-CgkXYLdN.wasm` (1,651.93 kB) derlemeye dahil edildi. `dist/index.html` içinde `fontkit`, `node-forge`, `unrar`, `7z` preload sayısı **0**.
8. **Test Güncellemesi (`tests/phase1-2-and-settings.test.mjs`):** Yeni `SystemGuideFaqPanel` başlıklarına (`Özellikler`, `Sınırlar`, `FAQ_ROWS`) uyarlandı.

### Doğrulanan Eksikler (Düzeltilmedi / Raporlandı)
- **Android Native Köprüsü:** `hashFile`, `saveVaultSecret`, `loadVaultSecret`, `deleteVaultSecret` metodları `scripts/android-plugin/MorphEnginesPlugin.java` içinde henüz mevcut değil; Android'de JS/plaintext `localStorage` fallback çalışıyor.
- **Yerel AI ONNX Çalıştırma:** `onnxruntime-web` kurulu değil; `LocalAiModelsPanel` şu an yalnızca indirme/önbellek yöneticisi düzeyinde.
- **2D Hareket Takibi:** Üretilen keyframe'ler doğrudan Video Editörü zaman çizelgesine uygulanmıyor; yalnızca JSON ve FFmpeg `overlay` filtresi olarak dışa aktarılıyor.

---

## 4. `v1.4.9-beta.3` Kapanış — Native Köprü & 2D Hareket Takibi

**Tarih:** 2026-12-20  
**Sürüm:** `v1.4.9-beta.3` (tüm sürüm referansları ve `package-lock.json` senkronize edildi; `onnxruntime-web` eklenmedi, `v1.5.0`'a ertelendi)

### Uygulanan Değişiklikler
1. **AndroidKeyStore AES/GCM Kasa & Akışkan `hashFile` (`scripts/android-plugin/MorphEnginesPlugin.java`):**
   - Sıfır ekstra Gradle bağımlılığıyla (`EncryptedSharedPreferences` kullanılmadan) `AndroidKeyStore` + `AES/GCM/NoPadding` (`morph_vault_aes_v1`, 12 bayt rastgele IV, `SharedPreferences("morph_secure_vault", MODE_PRIVATE)`) tabanlı `saveVaultSecret`, `loadVaultSecret`, `deleteVaultSecret` metodları eklendi. `AEADBadTagException` / `KeyPermanentlyInvalidatedException` durumunda bozuk kayıt güvenle temizlenip `null` dönülür.
   - Arka plan `ExecutorService` üzerinde 1 MB `BufferedInputStream` ile akışkan `hashFile` (`SHA-256`, `SHA-512`, `MD5`) eklendi (`content://` URI desteği + `getCanonicalPath()` dizin sınırı koruması).
2. **Köprü ve Çerez Kasası (`src/engine/morphEnginesBridge.ts`, `src/engine/cookieVault.ts`, `src/components/DownloaderExtrasDrawer.tsx`):**
   - `deleteNativeVaultSecret` sarmalayıcısı eklendi; `clearCookieVaultStorage` yardımcısıyla çerez temizleme akışına bağlandı.
3. **Arşiv Savunma Cilası (`src/engine/archiveExtras.ts`):**
   - `createSevenZipInstance` içine `locateFile: (p: string) => p` eklendi.
4. **2D Hareket Takibi → Video Editörü Katman Bağlantısı (`videoTimelineEngine.ts`, `PreviewMonitor.tsx`, `VideoExtrasDrawer.tsx`, `VideoEditor.tsx`):**
   - PiP video/görsel katmanları: sıfır şema değişikliğiyle `buildPipKeyframesFromTrack` üzerinden mevcut `ClipKeyframe[]` (`posX/posY` yüzde ofseti) dizisine aktarılır.
   - Metin ve şekil katmanları: opsiyonel `motionKeyframes` alanı, `interpolateMotionKeyframes` ve `rebaseMotionKeyframes` eklendi; `splitTextClipAtPlayhead` bölme sonrası keyframe'leri doğru kaydırır; `PreviewMonitor` oynatma anında uygular.
   - Kural #37 korundu: yalnızca `VideoExtrasDrawer` `Takip` sekmesine **"Seçili Katmana Uygula"** butonu eklendi.
5. **Testler & Sürüm Senkronu:**
   - `tests/beta3-native-and-tracking.test.mjs` eklendi.
   - `package.json`, `package-lock.json`, `src/engine/githubUpdater.ts`, `src/engine/mediaUrlResolver.ts`, `src/engine/videoTimelineEngine.ts`, `README.md`, `README.tr.md`, `CHANGELOG.md` ve `tests/unified-wave1-and-integrity.test.mjs` `1.4.9-beta.3` sürümüne senkronize edildi.

---

## 5. Round 8.1 / 8.2 Düzeltmeleri + PDF Düzenleyici İyileştirmeleri (`v1.4.9-beta.3` devamı)

**Tarih:** 2026-12-20  
**Kapsam:** OpenCode Round 8.1 + Codex Round 8.2 bulguları (F-42, F-44..F-56) ve PDF düzenleyici iyileştirmeleri (kullanıcı talebi: 1-2-3-4).

### Uygulanan Düzeltmeler
1. **F-49 (`README.md`, `README.tr.md`, `scripts/check-version.mjs`):** Sürüm rozetleri `Morph-1.4.9--beta.3` olarak güncellendi; `check-version.mjs` artık rozet kalıbını zorunlu denetliyor.
2. **F-42 & F-50 (`SystemGuideFaqPanel.tsx`):** `useModalFocusTrap(dialogRef, open)` bağlandı; `queryCollapsedIds` ile arama doluyken de SSS satırları açılıp kapanabiliyor.
3. **F-52 (`GlobalSearchOverlay.tsx`):** `combobox` / `listbox` / `option` / `aria-activedescendant` / `aria-selected` semantiği eklendi.
4. **F-48 (`MorphTabBar.tsx`):** Opsiyonel `idPrefix` + `aria-controls` + roving `tabIndex` + `ArrowLeft`/`ArrowRight`/`Home`/`End` klavye gezinmesi eklendi.
5. **F-54 (`DownloaderExtrasDrawer.tsx`):** Android (`isNativeApp()`) üzerinde düz metin `localStorage` fallback kapatıldı; başarılı native kayıt sonrası eski düz metin anahtarı siliniyor.
6. **F-44, F-45, F-46, F-47, F-53, F-55, F-56 (`videoTimelineEngine.ts`, `PreviewMonitor.tsx`, `VideoExtrasDrawer.tsx`, `VideoEditor.tsx`):**
   - Bayat `selectedShapeId` dört seçim işleyicisinde temizlendi.
   - `buildPipKeyframesFromTrack` ROI sol-üstü → merkez dönüşümü yapıyor ve mevcut `rotation` kanalını koruyor.
   - `PreviewMonitor` PiP konumlandırması `translate(%)` yerine sahne yüzdesi (`rect.x * 100 + pipKf.posX`) olarak düzeltildi (2.94× ölçek farkı giderildi).
   - Takipli şekil sürüklemesinde `shiftMotionKeyframes` ile tüm keyframe'ler kaydırılıyor.
   - `VideoExtrasDrawer`: Çoklu Kamera sekmesindeki sessiz no-op "Uygula" butonu kaldırıldı; `Takip` sekmesine `Hedef: <katman>`, kalıcı `aria-live` uyarısı ve `"İlk 20 sn analiz edildi"` göstergesi eklendi.
7. **F-51 (`MultiTrackTimeline.tsx`):** Anahtar kare, şekil klibi, klip animasyon kenarı ve FX sürükleme kollarında `pointercancel` artık commit yapmak yerine iptal edip eski değere döndürüyor.
8. **PDF Düzenleyici (`PdfDirectEditModal.tsx`, `PdfAdvancedToolsPanel.tsx`):**
   - Yüksek DPR (`devicePixelRatio`, `targetWidth` up to 2000px) keskin render.
   - Gerçek `ResizeObserver` sahne genişliğine göre doğru yazı punto ölçeklemesi.
   - Şekil/daksil/metin kutusu çiziminde `touch-none` + `pointercancel` koruması.
   - Mod şeridinde `flex-wrap` (sağ kenardan kesilme yok), sade hover-tabanlı metin kutusu çerçeveleri, `text-[var(--accent-text)]` kontrastı.
   - Her iki modala `useModalFocusTrap` + `Escape` kapatma; `"Bates"` sekme adı Türkçe'de sade `"Numara"` yapıldı (`idPrefix="pdf-adv"`).

### Açık Kalan (Büyük / Sonraki Tur)
- **F-43 (Metin/şekil `motionKeyframes` FFmpeg export paritesi):** FFmpeg `overlay` ifade hattının genişletilmesi bir sonraki tur (`Round 9`) kapsamına bırakıldı.

---

## 6. Round 9.3 Düzeltmeleri + PDF Düzenleyici Yükseltmesi (`v1.4.9-beta.3`)

**Tarih:** 2026-12-20  
**Kapsam:** OpenCode Round 9.1 + Codex Round 9.2 bulguları (`F-42` regresyonu, `F-44/45/46/51/54/55/56` kısmi düzeltmeleri ve `F-67..F-71` PDF Düzenleyici sorunları).

### Uygulanan Düzeltmeler
1. **`F-42` (Kritik regresyon — `src/utils/focusTrap.ts`):** `getFocusableElements` içine `el.tabIndex >= 0` filtresi eklendi; `tabindex="-1"` pasif sekmeler artık Tab döngüsüne girip arka plana kaçmıyor.
2. **`F-54` (`DownloaderExtrasDrawer.tsx`):** Android açılışında eski düz metin `localStorage` kaydı yalnızca tek seferlik `AndroidKeyStore` migrasyonu için okunup başarılı kayıt sonrası siliniyor.
3. **`F-44` (`VideoEditor.tsx`):** `onOpenItemPopup` ve `onOpenSeamTransition` içinde `setSelectedShapeId(null)` eklendi; `targetLayerLabel` artık `selectedLayerType` ile birebir eşleşiyor.
4. **`F-45` & `F-56` (`videoTimelineEngine.ts`):** `buildPipKeyframesFromTrack` ilk kareye göre **göreli offset (`cx - firstCx`)** üretiyor (başlangıç sıçraması bitti) ve mevcut **`zoom`, `opacity`, `rotation`** keyframe eğrilerini zaman bazında enterpole edip koruyor.
5. **`F-55` (`videoTimelineEngine.ts`):** `shiftMotionKeyframes` artık tüm noktaları **ortak grup clamp** deltasıyla kaydırıyor (sınırda göreli hareket bozulmuyor).
6. **`F-46` (`VideoExtrasDrawer.tsx`):** Uygulama başarı/hata mesajı `z-50` drawer içindeki `role="status" aria-live="polite"` satırında kalıcı gösteriliyor.
7. **`F-51` (`MultiTrackTimeline.tsx`):** `fxDrag` `onCancel` artık `moved` ise `initStart`/`initFxRow`/`initEnd` değerlerini geri yüklüyor.
8. **`F-67`–`F-71` (`PdfDirectEditModal.tsx`, `pdfTextEdit.ts`):**
   - `F-67`: `whiteSpace: 'pre-wrap'`, `wordBreak: 'break-word'`, `lineHeight: 1.22` ve sistem fontuyla çok satırlı metin önizleme düzeni iyileştirildi.
   - `F-68`: Yerleştirilen yeni metin kutusu ve kaşelere dokunmatik sürükleyip taşıma (`draggingOverlay`) eklendi.
   - `F-69`: Silgi moduna şekil hit-test (`distToSegment` / kutu sınırı) eklendi.
   - `F-70`: PDF sahnesine sade `− / % / + / Sığdır` yakınlaştırma (`75%–250%`) eklendi.
   - `F-71`: `formatStampDisplayText` ortak yardımcısıyla tarihli kaşe önizlemesi ve PDF çıktısı eşitlendi.

### Açık Kalan
- **`F-43` (Büyük):** Metin/şekil `motionKeyframes` FFmpeg export paritesi → **`v1.4.9-beta.5` ile kapatıldı (`S1-05`).**

---

## 7. Round 10.3 Düzeltmeleri (`F-67`, `F-72`–`F-82`, `v1.4.9-beta.3`)

**Tarih:** 2026-12-20  
**Kapsam:** OpenCode Round 10 + Codex Round 10.2 kalan tüm pürüzler (sürüm `v1.4.9-beta.3` sabit, henüz commit/push edilmedi).

### Uygulanan Düzeltmeler
1. **`F-77` (`ffmpegOps.ts`):** PiP keyframe `posX/posY` ayrıştırıcı kırpması `±50` → **`±100`** yapıldı; küçük hareket eşiği `0.3` → **`0.05`** yapıldı (önizlemeyle tam uyum).
2. **`F-74` (`VideoEditor.tsx`):** `onQuickAddText`, `onQuickAddAudio`, `onOpenWatermarkTab` içinde `setSelectedShapeId(null)` eklendi.
3. **`F-76` & `F-82` (`VideoEditor.tsx`):** Önizleme şekil sürüklemesi `pointercancel` olayında `init` snapshot'ına geri dönüyor; şekil gövdesi ve `motionKeyframes` grubu aynı ortak clamp deltasını kullanıyor.
4. **`F-81` (`videoTimelineEngine.ts`):** `buildPipKeyframesFromTrack` ilk mevcut keyframe'in `easing` değerini koruyor.
5. **`F-75` (`VideoExtrasDrawer.tsx`):** Hedef katman değiştiğinde `drawerNotice` sıfırlanıyor ve `!targetLayerLabel` durumunda `"Hedef yok"` mesajı önceliklendiriliyor.
6. **`F-78` (`DownloaderExtrasDrawer.tsx`):** Android çerez migrasyon `async` bloğu `try/catch` ile sarıldı; başarısız migrasyonda kullanıcıya toast bildirimi veriliyor.
7. **`F-67` (`pdfTextEdit.ts`):** Çok satırlı PDF metin export zemin yüksekliği `Math.max(boxH + 3, lines.length * lineStep + 4)` ve satır kırma genişliği `boxW` olarak düzeltildi.
8. **`F-72`, `F-73`, `F-79`, `F-80` (`PdfDirectEditModal.tsx`):**
   - `F-72`: `4px` sürükleme eşiği ve `suppressNextClickRef` ile sürükle-bırak sonrası yanlışlıkla metin editörü açılması engellendi.
   - `F-73`: `setPointerCapture` + `onLostPointerCapture` ile sahne dışı bırakmada takılma önlendi.
   - `F-79`: Silgi modunda metin/damga `onPointerDown` `e.stopPropagation()` çağırıyor (altındaki şekil aynı olayda silinmiyor).
   - `F-80`: Zoom kontrol çubuğu `overflow-auto` kapsayıcısının dışına sabitlendi.

### Açık Kalan
- **`F-43` (Büyük):** Metin/şekil `motionKeyframes` FFmpeg export paritesi → **`v1.4.9-beta.5` ile kapatıldı (`S1-05`).**

---

## 8. `v1.4.9-beta.5` Tam Kapsamlı Swarm Denetimi & Düzeltmeleri (Dalga 1–4 + 4 Yeni Özellik)

**Tarih:** 2026-12-20  
**Taban:** `v1.4.9-beta.4` (`2d76d82`) → **Hedef:** `v1.4.9-beta.5`  
**Özet:** 4 paralel Swarm alanı üzerinden toplam **69 bulgu** (`4 P0`, `26 P1`, `24 P2`, `15 P3`) tarandı; **68/69 bulgu düzeltildi** (`S1-19` güvenlik gereği `F-31` & Özel Talimat 17 ile bilinçli korundu) + **4 yüksek değerli özellik** eklendi.

### Öne Çıkanlar
- **P0 (4/4):** `server.ts` `/api/idm-proxy` `CSP: sandbox` (`S1-01`), FFmpeg `-protocol_whitelist` üzerinden `file`/`httpproxy` kaldırılması + `-follow_redirects 0` + HLS URL doğrulama (`S1-02`), Design Studio 2x offscreen canvas PNG→PDF Unicode/`★`/`₺` desteği (`S1-03`), PDF Pro `signStageRef` letterbox koordinat düzeltmesi (`S1-04`).
- **P1 (25/26):** **`F-43`** (`S1-05`) metin/şekil `motionKeyframes` FFmpeg video & snapshot export paritesi; şekil PNG raster (`S1-06`), PiP `rotateDeg`/`flipH`/`flipV`/merkez zoom/opaklık/`blendMode` (`S1-07`), ses volume keyframe `atempo`/`areverse` sonrası (`S1-08`); Kırpma Flip+Eğim & toplu kırpma (`S1-09/10`), 2-Pass LUFS (`S1-11`), 7z isim tekilleştirme (`S1-12`), `ToolFlow`/`ResultView` `catch` (`S1-13`); Android Çift Dosya `blob.size > 0` + `hashNativeFileStreaming` (`S1-14`), tekil asenkron Çerez Kasası (`S1-15`), APK SHA-256 doğrulama (`S1-16`), CI `main`/`v*` koruması (`S1-17`), `/api/sniff-page` aynı-origin çerez sınırı (`S1-18`); PDF/XLSX/QR yüksek öncelikli düzeltmeleri (`S1-20..30`).
- **P2 (24/24) & P3 (15/15):** Timeline drag undo commit/`pointerId`, `%0` opaklık keyframe, `AudioContext`/canvas/`loadingTask` temizlikleri, `libraryDb` paylaşımlı/kapanan bağlantı + `tx.onabort` + `skipPreviewUrl`, `dlSiteHeaders`, `.morphpart` `resumeHashKey`, `mirrorUrls` & `downloadQueueStore`, Basit Mod `expGlobalSearch` kilidi, Çöp Kutusu manuel silme + dinamik saklama süresi, `AndroidKeyStore v2` (`setRandomizedEncryptionRequired(true)` + alias reset), `expSystemGuideFaq`/`expLocalAiModels` sıfırlama, CI `CHANNEL` uyumu, `useModalFocusTrap`/a11y/TR-EN/361px cilaları.
- **Yeni Özellikler (4):** (1) `ZIP_EXTRACT` dinamik `.rar`/`.7z`, (2) `ImageDevelopPanel` "Tümüne Uygula / Apply Recipe to All", (3) PDF Pro `W×H pt · Rotation°` sayfa rozeti, (4) Kitaplık Çöp Kutusu "Tümünü Geri Yükle / Restore All".
- **Yeni Test Paketleri (4):** `tests/stage2-core-media.test.mjs`, `tests/stage2-video-export.test.mjs`, `tests/stage2-pdf-docs.test.mjs`, `tests/stage2-net-sys-android.test.mjs`.

### Bilinen Önceden Mevcut Not
- `SettingsScreen.tsx` (satır `1894`, `8628`) içinde 2 adet önceden mevcut `window.confirm` çağrısı sonraki turda özel onay modalına taşınabilir.

### QA Kapısı Sonuçları
- `npm run qa:gate` → **141/141 test** (0 fail), `tsc --noEmit` **0 hata**, `check:i18n` **607/607**, `check:version` **`v1.4.9-beta.5`**.
- `npm run build` → ✓, `dist/index.html` ağır preload (`fontkit`, `node-forge`, `unrar`, `7z`) = **0**.
- `npm ci --legacy-peer-deps --dry-run` → temiz.
