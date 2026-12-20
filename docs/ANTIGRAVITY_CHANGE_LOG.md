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
