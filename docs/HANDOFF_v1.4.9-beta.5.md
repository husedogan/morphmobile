# MorphMobile Devir Dosyası — `v1.4.9-beta.5`

**Tarih:** 2026-12-20  
**Sürüm:** `v1.4.9-beta.5` (ön sürüm / pre-release; geri dönüş noktası: `v1.4.7`)  
**Taban Commit:** `2d76d82` (`v1.4.9-beta.4`)  
**AI Studio Kaydı:** `docs/AI_STUDIO_CHANGE_LOG.md` (dokunulmadı)  
**Antigravity Kaydı:** `docs/ANTIGRAVITY_CHANGE_LOG.md` (Bölüm 8)

---

## 1. QA Kapısı Metrikleri
- `npm run check:node`: `v26.15.1` (≥ `22.12.0`) ✅
- `npm run check:version`: `v1.4.9-beta.5` (tüm referanslar ve README rozetleri senkron) ✅
- `npm run check:i18n`: `607/607` TR & EN anahtar eşliği ✅
- `npm run lint` (`tsc --noEmit`): `0` hata ✅
- `npm test`: **`141/141`** geçti (`113` → `141`, +`28` yeni test) ✅
- `npm run build`: Başarılı (PWA precache aktif) ✅
- `dist/index.html` ağır preload (`fontkit`, `node-forge`, `unrar`, `7z`): **`0`** ✅
- `npm ci --legacy-peer-deps --dry-run`: Temiz ✅

---

## 2. Önem Derecesine Göre Kapatılan Bulgular (68/69 + 4 Özellik)

### P0 — Kritik Güvenlik & Çökmeler (4/4)
| ID | Dosya | Değişiklik |
| --- | --- | --- |
| `S1-01` | `server.ts` | `/api/idm-proxy` HTML yanıtlarına `Content-Security-Policy: sandbox allow-scripts allow-forms allow-popups allow-presentation` (`allow-same-origin` yok). |
| `S1-02` | `server.ts` | `ffmpeg -protocol_whitelist` üzerinden `file`/`httpproxy` kaldırıldı (`http,https,tcp,tls,crypto`), `-follow_redirects 0` eklendi, HLS manifest/key URL'leri `assertSafeUrl` ile önceden doğrulanıyor. |
| `S1-03` | `src/engine/designEngine.ts`, `src/components/DesignStudioModal.tsx` | 2x offscreen canvas PNG→PDF (tam Unicode, `★`, `₺`, Türkçe harfler, canvas sıfırlama, `try/catch` hata bandı). |
| `S1-04` | `src/components/PdfAndArchiveProModal.tsx` | `signStageRef` `max-h-[54vh]` letterbox kayması kaldırıldı (`maxWidth: min(28rem, calc(54vh * aspect))`). |

### P1 — Yüksek Önemli (25/26; `S1-19` bilinçli korundu)
| ID | Dosya | Değişiklik |
| --- | --- | --- |
| `S1-05` (`F-43`) | `VideoEditor.tsx`, `ffmpegOps.ts` | Metin ve şekil `motionKeyframes` parçalı lineer FFmpeg ifadeleriyle video ve anlık kare exportuna bağlandı. |
| `S1-06` | `VideoEditor.tsx`, `ffmpegOps.ts` | `rect`/`circle`/`arrow` + `rotation` şekilleri RGBA PNG overlay olarak dışa aktarılıyor. |
| `S1-07` | `ffmpegOps.ts` | PiP `rotateDeg`/`flipH`/`flipV`, merkez zoom ofseti, dinamik `geq` opaklık ve tam tuval `pad` + `blendMode`. |
| `S1-08` | `ffmpegOps.ts` | Ses volume keyframe zarfı `atempo`/`areverse` sonrasına taşındı ve `buildRampAudioGraph` içine eklendi. |
| `S1-09`–`S1-13` | `CropEditor.tsx`, `ToolFlow.tsx`, `ResultView.tsx`, `audioExtras.ts`, `MediaConvertersDrawer.tsx`, `archiveExtras.ts` | Flip+Eğim yön eşitlemesi, toplu kırpmada `targetFileId`, 2-Pass LUFS codec/sample-rate + çıkış kodu kontrolü, 7z isim tekilleştirme, `catch` + hata bildirimleri. |
| `S1-14`–`S1-18` | `LibrarySmartDrawer.tsx`, `cookieVault.ts`, `LinkDownloaderPro.tsx`, `SettingsProTab.tsx`, `githubUpdater.ts`, `build-apk.yml`, `server.ts` | Çift Dosya `blob.size > 0` + native streaming hash, tekil asenkron Çerez Kasası, APK SHA-256 doğrulama, CI `main`/`v*` koruması, `/api/sniff-page` aynı-origin çerez sınırı. |
| `S1-20`–`S1-30` | `pdfDigitalSign.ts`, `PdfAdvancedToolsPanel.tsx`, `pdfProExtras.ts`, `pdfOps.ts`, `pdfPostProcess.ts`, `pdfTextEdit.ts`, `PdfDirectEditModal.tsx`, `PdfCanvasViewer.tsx`, `spreadsheetEngine.ts`, `docOfficeExtras.ts`, `SpreadsheetEditorModal.tsx`, `DocumentViewerModal.tsx`, `QrStudioModal.tsx` | `.p12` yaprak sertifika + UTF-16BE + sıkıştırmasız XMP, bellek sıfırlama, Unicode form/Bates/HeaderFooter, `parsePageRanges` clamp, en-boy oranı, `/Rotate` & `CropBox`, nested `Escape`/focusTrap, `RenderTask` iptali, XLSX XML/formül/`#DIV/0!`, `.ods`/`.xls`/`.tsv`/`;`-CSV, QR kamera `MediaStream`/rAF & Toplu QR renk/BOM. |

### P2 (24/24) & P3 (15/15)
- `S1-31`–`S1-54` ve `S1-55`–`S1-69` maddelerinin tamamı `docs/ANTIGRAVITY_CHANGE_LOG.md` Bölüm 8 altında özetlendi ve `tests/stage2-*.test.mjs` testleriyle doğrulandı.

### Eklenen 4 Yeni Özellik
1. **Birleşik Arşiv Açıcı (`processor.ts`):** `ZIP_EXTRACT` içinde dinamik `.rar`/`.7z` desteği (0 statik preload).
2. **Toplu Tarif Uygulama (`ImageDevelopPanel.tsx`):** Seçili tüm görsellere mevcut renk/ışık ayarını tek dokunuşla uygulama.
3. **PDF Pro Sayfa Boyutu & Döndürme Rozeti (`PdfAndArchiveProModal.tsx`):** İmza/karartma sahne başlığında `W×H pt · Rotation°`.
4. **Çöp Kutusu Tümünü Geri Yükle (`libraryDb.ts`, `LibrarySmartDrawer.tsx`):** Tek dokunuşla "Tümünü Geri Yükle / Restore All".

---

## 3. Bilinçli Korunan / Ertelenen Maddeler
- **`S1-19` (`server.ts`):** `isTrustedApiOrigin` içinde sahte `Host` başlığı kabul edilmez (`F-31` / `Özel Talimat 17`). Özel alan adları `APP_URL` veya `MORPH_ALLOWED_ORIGINS` üzerinden tanımlanmalıdır.
- **`SettingsScreen.tsx` (`1894`, `8628`):** Önceden mevcut 2 `window.confirm` çağrısı sonraki turda özel onay modalına taşınabilir.
- **Bilinçli Uygulanmayanlar (`docs/AI_STUDIO_CHANGE_LOG.md` §2):** `vendor-fontkit` ayrıştırması, `onnxruntime-web`, `libvpx -b:v 0 -crf`, `-preset ultrafast → veryfast`, `video_snapshots → execSingle`, `audio_bleep` bip tonu değişiklikleri **yapılmamalıdır**.

---

## 4. Kırmızı Çizgiler
- İkon, buton, bar, kart ve yazı tipi `px` boyutlarını değiştirme (`Özel Talimat 20`).
- Ana Video Editör çubuğuna / `StudioBottomBar`'a ekstra şerit/buton ekleme; `split_cut` Sol Üst Bar 0. sıra kilidini koru (**Kural #37**).
- Arayüzde asla `GodMode` kullanma (`Yönetici Paneli`).
- TR/EN i18n eşitliğini (`npm run check:i18n`) ve `dist/index.html` ağır preload = `0` kuralını bozma.
- Kullanıcı onayı olmadan sürüm numarası artırma veya `docs/AI_STUDIO_CHANGE_LOG.md` dosyasına dokunma.

---

## 5. Sonraki Oturum Başlangıç Noktası
1. `npm run qa:gate` ve `npm run build` ile mevcut `v1.4.9-beta.5` durumunu doğrula.
2. İsteğe bağlı olarak Android cihazda `v1.4.9-beta.5` APK üzerinde şu manuel akışları test et:
   - Video Editor `F-43` (metin/şekil 2D hareket takibi → video & snapshot export)
   - Design Studio `★`/`₺` şablon PDF export
   - PDF Pro `signStageRef` imza/karartma konumu & `W×H pt · Rotation°` rozeti
   - Android Çift Dosya Temizleyici (disk-backed dosyalar) & Çerez Kasası migrasyonu
   - Kitaplık Çöp Kutusu & "Tümünü Geri Yükle"
3. Kalan tek küçük temizlik: `SettingsScreen.tsx` satır `1894` & `8628`'deki 2 `window.confirm` çağrısını özel onay modalına taşıma.
