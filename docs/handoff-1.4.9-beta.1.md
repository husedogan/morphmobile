# MorphMobile v1.4.9-beta.1 — Antigravity Handoff & Change Log

- **Repository**: `husedogan/morphmobile` (`main`)
- **Version**: `1.4.9-beta.1` (korundu, artırılmadı)
- **Verification**: `npm run qa:gate` (check:node, check:version, check:i18n, `tsc --noEmit`, 22/22 tests) + `npm run build`

---

## 1. Video Düzenleyici Pro NLE Paketleri (`BUG-01` + `VE-01`–`VE-22`)

### Motor & Export Katmanı
- **`src/engine/ffmpegOps.ts`**
  - **BUG-01**: Yerel Android FFmpeg (`runNativeFfmpeg`) için `-i` dışındaki tüm VFS dosyalarının (`fontfile=`, `ass=`, `movie=`, `lut3d=`, concat `.txt`) çalışma dizinine otomatik aktarımı ve yerel motor hata/boş çıktı verirse kesintisiz WASM yedeğine düşüş.
  - **VE-02 / VE-03 / VE-04 / VE-05 / VE-06**: Klip bazlı renk, kırpma/döndürme, VFX, Ayar Katmanı (Adjustment Layer), Karışım Modları (`screen`/`multiply`/`overlay`/`add`), yumuşak/ters parametrik maske (`buildClipMaskAlphaFilter`), 3D `.cube` LUT (`lut3d`) ve Seçici HSL / RGB Ton Eğrileri.
  - **VE-11 / VE-12 / VE-14 / VE-16 / VE-17 / VE-19**: Ses Hacim Keyframe eğrisi + Stereo Pan (`pan`), `-14 LUFS` Loudnorm, hız değişiminde Pitch koruma, Kayıpsız Hızlı Kesim (`-c copy`), Android `h264_mediacodec`, `-crf 14` & `qualityNotice`, Şekil/Ok/Bulanık-Piksel Sansür kutusu katmanı, J-Cut/L-Cut (`audioOffsetSec`), In/Out aralık export, Bitrate Mbps ve kodlayıcı hız profili (`ultrafast`/`veryfast`/`fast`).
- **`src/engine/keyframeEngine.ts`**
  - **VE-21**: `easing === 'bezier'` için gerçek `solveCubicBezier` çözücüsü.
- **`src/engine/liveAudioDsp.ts`**
  - **VE-11**: Canlı önizlemede `StereoPannerNode` desteği (`applyLiveAudioDsp` opsiyonel `pan`).
- **`src/engine/processor.ts`**
  - **VE-12**: `runLocalFfmpegTool` üzerinden dönen `qualityNotice` bilgisinin `ExportItem.qualityNotice` ve `ExportResult.note` alanlarına aktarımı.

### Arayüz & Zaman Çizelgesi Katmanı
- **`src/components/VideoEditor.tsx`**
  - **VE-01**: "Kaydetmeden Çık" basıldığında unmount taslak kaydının engellenmesi.
  - **VE-07 / VE-08 / VE-09 / VE-10 / VE-13**: Cetvelde Ritim (Beat) & Bölüm İşaretçileri, Ritimlere Göre Otomatik Böl, YouTube Chapters (`.txt`) dışa aktarma, Çoklu Klip Seçimi, kalıcı Kanal Kilidi (Track Lock) ve Solo düğmeleri, sürüklenebilir Keyframe elmasları ve Önceki/Sonraki atlama.
  - **VE-14 / VE-15 / VE-16 / VE-17 / VE-18**: Şekil/Ok/Sansür katmanı etkileşimli sürükleme/boyutlandırma (`startShapeDrag`), Otomatik Sahne Değişimi (`scdet`) & Siyah Kare (`blackdetect`) bölme, J/L-Cut & Slip Trim, In/Out Aralık seçimi + Tek Tık Zoom-to-Fit, Bileşik Klip (Compound Clip).
  - **VE-20 / VE-21 / VE-22**: Kayıtlı Export/Stil Şablonları, zaman damgalı Çökme Kurtarma diyaloğu, Kübik Bezier eğri seçici, EDL / OTIO JSON dışa aktarma, `.ass`/karaoke/harici ses kaynaklı otomatik altyazı, Yerel Makro Reçeteleri, 4K `totalTimelineDur` ön uyarısı ve yetim blob temizliği.
- **`src/components/VideoEditor/MultiTrackTimeline.tsx`**
  - **VE-07 / VE-09 / VE-10 / VE-13 / VE-14 / VE-17 / VE-18**: İşaretçi/Beat cetveli, In/Out aralık bandı, kanal kilit/solo kontrolleri, çoklu seçim vurgusu, sürüklenebilir keyframe elmasları ve `S1` şekil/sansür katman şeridi.
- **`src/components/VideoEditor/PreviewMonitor.tsx`**
  - **VE-02 / VE-03 / VE-04 / VE-05 / VE-14**: Klip bazlı renk (`buildClipColorCssFilter`), ayar katmanı önizleme, karışım modları, yumuşak/ters CSS maske (`buildCssMaskStyle`) ve etkileşimli vektörel şekil/sansür kutuları.
- **`src/components/VideoEditor/StudioBottomBar.tsx`**
  - **VE-22**: 361px dar ekran taşma koruması (`min-w-0 max-w-full overflow-hidden`).

---

## 2. 1.4.9-beta.1 UX & Render İyileştirmeleri (`FIX-01`–`FIX-04`)

1. **`FIX-01` — Zaman Çizelgesi Satır Etiketleri Kayma Düzeltmesi (`MultiTrackTimeline.tsx`)**
   - `renderLaneLockSolo` içindeki `sticky` rozet akış yüksekliği kaplayıp boş satır butonlarını (`+ V2 Video / PiP Ekle`, `+ Harici / Ayrılmış Ses Ekle`) aşağı itiyor ve `z-35` nedeniyle kaydırırken cetvelin üstüne biniyordu.
   - Rozet `pointer-events-none absolute inset-0 z-[18] flex items-center` içine alınarak **0px akış yüksekliği** ve cetvel (`z-25`) altında güvenli katman hiyerarşisi sağlandı; boş `V1` satırındaki çift `V1` etiketi temizlendi.

2. **`FIX-02` — Video Render Aşama & İlerleme Doğruluğu (`ffmpegOps.ts`, `JobOverlay.tsx`)**
   - Çok geçişli render'da (ana video + FX/PiP/metin/ses) ham FFmpeg `progress` olayı her geçişte baştan başlıyor ve EOF >1.2 sıçramalarıyla barı `%21 → %95 → %16 → %87 → Bitti` şeklinde zıplatıyordu; `step` metni sadece dosya adı olduğu için `Analiz` (Aşama 3) ve `Birleştir/Sonlandır` (Aşama 4) yanmıyor, `Hız` ve `Veri Boyutu` `"Mevcut değil"` kalıyordu.
   - `ffmpegOps.ts` içinde tek yönlü (monotonic) geçiş eşleyici (`beginStudioPass` / `emitStudioProgress`) eklendi; her geçiş kendi ağırlıklı aralığında ilerler ve asla geri düşmez.
   - FFmpeg stderr loglarından canlı `speed=` (`0.45x` vb.), `size=` (`4.4 MB` vb.) ve `time=` çıkarılarak `JobOverlay` içine gerçek zamanlı beslenir; 4 aşama (`Hazırlık` → `İşleme` → `Analiz` → `Birleştir/Sonlandır`) sırayla ve dürüstçe ilerler.
   - `JobOverlay.tsx` içinde `parseStepTelemetry` artık `0.45x` ve `fps` hızlarını okur; yerel video kodlamada ETA duraklama toleransı 48sn'ye çıkarılarak `Kalan Süre` kartının `"Mevcut değil"` şeklinde yanıp sönmesi engellendi.

3. **`FIX-03` — Alt Bar Üstüne Bitişik İnce Gizli Zaman Çizelgesi Araç Çubuğu (`VideoEditor.tsx`, `MultiTrackTimeline.tsx`)**
   - Dikey (portrait) modda üst zaman çizelgesi araç çubuğundaki sağ blok (`Zoom Out`, `Zoom Seviyesi/Sıfırla`, `Zoom In`, `Zoom-to-Fit`, `Bölüm İşaretçisi`, `Çoklu Seçim`, `Keyframe < ◆ >`) üst çubuktan alınıp alt barın (`StudioDock` / `ArmadilloReelDock`) hemen üstüne **0px boşlukla bitişik** ince (`h-[34px]`) açılır-kapanır çubuğa (`timelineUtilityDockOpen`) taşındı; ek olarak `İmleci Ortala` (`Crosshair`) eklendi.
   - Kapalıyken alt barın üst kenarında ince gizli ok sekmesi (`ChevronUp` + aktif durum noktası) olarak durur.
   - Video önizleme büyütülürken/sürüklenirken (`previewHeightVh > 56`, `isResizingPreview`, `armadilloFold > 0.05`) otomatik kapanıp küçük göze batmayan üçgen (`▲`) sekmesine dönüşür; tam ekran, yakın-tam ekran, Armadillo çarkı veya alt panel (`isInspectorOpen`) açıkken tamamen gizlenir.

4. **`FIX-04` — Küçük Video Önizlemede Alt Bar Açılırken Sıçrama Düzeltmesi (`VideoEditor.tsx`, `PreviewMonitor.tsx`)**
   - `inspectorTopLiftVh` daha önce `useEffect` içinde güncellendiği için alt bar açıldığı ilk karede eski `36dvh` değeriyle çizilip sıçrama üretiyordu; artık `inspectorManualLiftVh` + senkron `smartBaseInspectorVh` ile ilk karede gecikmesiz hesaplanır.
   - `PreviewMonitor.tsx` içinde dikey modda taşıma çubuğu yüksekliği açık/kapalı durumda sabit (`h-10`) tutuldu; küçük önizleme kilitliyken (`isSmallPreviewLocked`) gizlenen yeniden boyutlandırma tutamacının yüksekliği (`closedHandlePx`: `14px` veya `36px`) dış konteynerden `calc(${previewHeightVh}dvh - ${closedHandlePx}px)` ve eşleşen `minHeight`/`maxHeight` ile 0ms geçişte düşülerek video alanının **0.00px sıçrama** ile sabit kalması sağlandı.

---

## 3. Antigravity İçin Değişmez Kurallar
- Sürüm numarasını artırma (yeni sürüm planlanmadıkça `1.4.9-beta.1` senkron kalmalı).
- `GodMode` kelimesini asla kullanma (daima `Yönetici Paneli` / `AdminPanel`).
- Simge/buton piksel boyutlarını büyütme.
- Zaman çizelgesinde 2D sürükleme (`touch-none`), tam tuval cetveli, kaynaklar arası `currentTime` sıfırlama, `MAX_FX_TRACK_ROW = 5`, `aresample=44100` ve ters fade yedeğini koru.
- Her değişiklik sonrası `npm run qa:gate` ve `npm run build` çalıştır.

## 3. Ek Düzeltmeler (FIX-05 – FIX-09)
- **FIX-05 — Alt Hızlı Araç Çubuğu Yan/Orta Konumu, PX Boyutlandırma ve Dolu Araç Şeridi (`VideoEditor.tsx`, `MultiTrackTimeline.tsx`, `models.ts`, `themes.ts`, `SettingsProTab.tsx`, `ToolFlow.tsx`)**:
  - Video Düzenleyici ayarlarında (hem Ayarlar hem editör içi) **simgeli konum seçici** (`PanelLeftOpen` / `PanelBottomOpen` / `PanelRightOpen`, varsayılan `'right'`) eklendi.
  - **Sağ Yan** sağ kenarda dikey `<` tutamacı (önizleme büyürken `◀` üçgeni) olarak durup **sola doğru** kayarak açılır (`>` ile kapanır); **Sol Yan** sol kenarda `>` tutamacı (`▶` üçgeni) olarak durup **sağa doğru** açılır (`<` ile kapanır); **Orta** ise ilk sürümdeki gibi alt barın ortasından (`^` / `▲`) **yukarı doğru** açılır (`v` ile kapanır).
  - Video Düzenleyici px Kontrol Boyutlarına **`Alt Hızlı Araç Çubuğu` (`utilityBarHeight: 28–44px`, varsayılan `34px`)** ve **`Zaman Çizelgesi Yan Boşluğu` (`timelineSidePadding: 0–8px`, adım `1px`, varsayılan `2px`, `--ve-tl-side-pad`)** kaydırıcıları eklendi; üst çubuk-cetvel arası boşluk `pt-0` ile sıfırlandı.
  - Çubuktaki boşluk giderilerek Gizli Öğeler içinden **Çoğalt**, **Satır Taşı**, **Dondur** ve **Boşluksuz Sil** araçları doğrudan bu şeride taşındı (Zoom/Fit + Klip Hızlı İşlemler + İmleç/İşaretçi/Çoklu Seçim/Keyframe).
- **FIX-06 — Üst Zaman Çizelgesi Sağ Bar Özelleştirme (`MultiTrackTimeline.tsx`)**:
  - `Gizli Öğeler → Üst Barı Düzenle (Sol / Sağ)` ekranına **Sağ Üst Bar** (`morph_nle_toolbar_right_pinned_v1`) bölümü eklendi; tüm araçlar (Tümüne Sığdır, İşaretçi ve Çoklu Seçim dahil) tek dokunuşla Sol Üst Bar, Sağ Üst Bar veya Gizli Tepsi arasında taşınabilir.
- **FIX-07 — Dürüst 3 Aşamalı Yerel Video Dışa Aktarma (`JobOverlay.tsx`, `ffmpegOps.ts`)**:
  - İndirme dışındaki yerel video/FFmpeg işlemlerinde sahte `Analiz` / `Birleştir` adımları kaldırılarak gerçek 3 aşamalı stepper (`Hazırlık` → `İşleme` → `Kaydetme`) eklendi; indirmelerdeki 4 aşamalı akış korundu.
- **FIX-08 — Sonuç Ekranı "Çıktıyı Başka Araca Gönder" Varsayılan Kapalı + Hızlı Gizle + Diğer/Deneysel Anahtarı (`ResultView.tsx`, `App.tsx`, `libraryDb.ts`, `SettingsScreen.tsx`)**:
  - `proShowResultChainBar` varsayılan olarak kapalı (`resultChainDefaultOffV1` geçişiyle), kartın sağ üstüne hızlı gizleme (`EyeOff`) butonu ve `Ayarlar → Diğer` (13. sıra) bölümüne aç/kapa anahtarı eklendi.
- **FIX-09 — "Önceki Oturum Bulundu" Yanlış Çökme Kurtarma Uyarısı (`VideoEditor.tsx`)**:
  - Taslak anahtarına `lastModified` eklendi (`morph_nle_draft_sync_v2`), dışa aktarma (`executeExport('export')`) ve düzenlemesiz çıkışta aktif kurtarma taslakları temizlendi, yalnızca gerçek kaydedilmemiş düzenleme (`dirty: true`) varsa uyarı gösterilmesi sağlandı.
- **FIX-10 — İmleç Kenar Kırpılması, Ortak Yatay Hiza ve A1/V1 Rozet Katman Sırası (`MultiTrackTimeline.tsx`, `PreviewMonitor.tsx`, `StudioHeader.tsx`, `StudioDock.tsx`)**:
  - İç kanal kapsayıcısındaki `overflow-x-clip` kaldırılıp `1×` yakınlaştırmada dış kaydırıcıda `overflow-x-hidden` kullanılarak kırmızı `12px` imleç şapkası ve manyetik noktanın çizgi üzerinde her zaman tam ortalı kalması ve yan boşluk içine kırpılmadan çizilmesi sağlandı; alt `24px` bölme düğmesi ve genel görünüm iğnesi kenar içinde tutuldu.
  - Üst başlık, oynatma/transport çubuğu, zaman çizelgesi üst araç çubuğu ve alt dock çubuğu simge boyutları değiştirilmeden ortak `px-1 sm:px-2` kenar ritmine hizalandı.
  - `renderLaneLockSolo` (`z-[5]`) ve boş kanal yönlendirme satırları (`z-[4]`) kliplerin (`z-10`/`z-20`) arkasında tutularak V1/A1 rozetlerinin klip içeriğini örtmemesi, boşlukta görünür ve tıklanabilir kalması doğrulandı.
- **FIX-11 — İzole Aynı Satır Temas Eden Klipleri Toplu Kaydırma (`videoTimelineEngine.ts`, `VideoEditor.tsx`)**:
  - Mevcut `moveVideoClip2D` / `moveVideoClipOnTimeline` motoruna dokunmadan tamamen izole `slideTouchingRowVideoClips` saf yardımcısı eklendi; aynı satırda yatay sürüklemede sağa veya sola temas edilen bitişik klip zinciri başlangıç anlık görüntüsü üzerinden çakışmadan (solda `00:00` sınırında durarak) toplu kaydırılır, komşudan uzaklaşma yönünde boşluk açma ve dikey satır taşıma davranışı %100 korunur.
- **FIX-12 — Ayarlar & Tarifler Yedeği Tek Satır Başlık + Dikey Bölünmüş Simge Butonu (`SettingsScreen.tsx`)**:
  - `system-backup` kartındaki başlık dar ekranda taşma veya kesme olmadan tek satırda kalacak şekilde ayarlandı (`text-[14px] sm:text-base whitespace-nowrap`); indir (`Download`) ve yükle (`Upload`) simgeleri kartın sağında alt alta ikiye bölünmüş (`flex-col divide-y`) tek bir kompakt düğme grubuna (`36×40px` hücreler) yerleştirildi.
- **FIX-13 — FFmpeg Zaman Aşımı / Video Render Hata Dayanıklılığı & Yönetici Paneli Kodlu Hata Logları (`MorphEnginesPlugin.java`, `nativeBridge.ts`, `ffmpegOps.ts`, `adminErrorLog.ts`, `AdminPanel.tsx`, `main.tsx`, `App.tsx`)**:
  - **Android Native (`MorphEnginesPlugin.java`, `nativeBridge.ts`)**: `ffmpegRun` içinde otomatik `-nostdin` eklendi; stderr akışı `BufferedReader.readLine()` yerine `\r` ve `\n` ayırıcılarıyla karakter bazlı anlık `ffmpegProgress` yayınlayacak şekilde güncellendi; `logTail` 60 satıra çıkarıldı ve `NativeFfmpegError` (`NATIVE_FFMPEG_RC_*`, `rc`, `logTail`, `command`, `isBinaryMissing`) eklendi.
  - **Etkinlik Duyarlı Watchdog & Donanım Codec Yedeği (`ffmpegOps.ts`)**: Kör duvar saati zaman aşımı yerine ilerleme/log geldikçe sıfırlanan **180 sn (3 dk) duraklama watchdog'u** (`FFMPEG_STALL_TIMEOUT`) + **45 dk tavan süre** (`FFMPEG_MAX_TIMEOUT`) eklendi; zaman aşımında `execAbortCtrl.signal` ile Android yerel `ffmpegCancel` gerçek olarak tetiklenir. Video Stüdyo'da `h264_mediacodec` 25 sn donma probu ile sarılıp takılma/hata durumunda otomatik `HW_CODEC_FALLBACK` uyarısıyla `libx264` yedeğine geçer; deterministik native hataların yavaş/OOM WASM fallback'i ile maskelenmesi engellendi ve `describeFfmpegFailure` disk/filtre/izin/codec/OOM tanıları ile `[KOD]` etiketleri üretir.
  - **Kodlu Hata Kayıtları (`adminErrorLog.ts`, `AdminPanel.tsx`, `main.tsx`, `App.tsx`)**: `morph_admin_error_logs_v1` kalıcı 50 kayıtlık halka tamponu, otomatik token/anahtar maskeleme (`redactAdminErrorText`) ve global `window.error`/`unhandledrejection`/React boundary yakalayıcıları eklendi. Yalnızca `Yönetici Paneli → Sistem` sekmesinde (ve hata varken `Genel` üst uyarısında) hata kodu, `rc`, motor, aşama, maskelenmiş komut, `logTail` ve yığın izi tek tıkla kopyalanıp temizlenebilir; `ErrorView` üzerinde `reportCode` rozeti gösterilir.
- **FIX-14 — Video Düzenleyici / FFmpeg Arka Plan Bildirim Çubuğu & WakeLock (`MorphEnginesPlugin.java`, `prepare-android.mjs`, `nativeBridge.ts`, `App.tsx`)**:
  - Bağlantı indirmelerindeki `MorphDownloadService` özel `title` / `completeTitle` desteği ve `cancelAllActiveJobs()` (indirmeler + aktif FFmpeg işlemleri + JS `bgJobCancelled` olayı) ile genişletildi.
  - `ffmpegRun` içinde `WakeLock` (`acquireWakeLockSafe`) ve otomatik tekil ön-plan bildirimi eklendi; Video Düzenleyici çoklu geçişli dışa aktarımda (`App.tsx`) ise `bgJobNotificationStart/Progress/Complete/Stop` ile Android bildirim ekranında tek parça `0%–100%` ilerleme, hız, **İptal** ve bitiş bildirimi gösterilir.
- **FIX-15 — Üst Çubuk Kenar Hizası, Yerel Video Hız Etiketi Kaldırma, Hazırlık→İşleme Yumuşatma & Kısa Hata Kartı (`App.tsx`, `MorphEnginesPlugin.java`, `ffmpegOps.ts`, `JobOverlay.tsx`, `AdminPanel.tsx`)**:
  - Üst başlık çubuğunun yatay iç boşluğu (`px-2.5 sm:px-4`) ayarlanarak `morph` logosu ve sağ Ayarlar dişlisi simge boyutları değiştirilmeden hafifçe dış kenarlara yaklaştırıldı.
  - Yerel Video Düzenleyici / FFmpeg işlemlerindeki `0.077x` çarpanı hem `ffmpegOps.ts` adım metninden hem `JobOverlay` (`Hız` yerine `Aşama`) hem de Android ön-plan bildirim (`App.tsx` / `MorphEnginesPlugin.java`) `speedText` alanından kaldırıldı; hız göstergesi yalnızca ağ indirmelerinde gösterilir.
  - `App.tsx` başlangıç durumu `0.02 / Hazırlanıyor…`, `ffmpegOps.ts` `passActive` kilidi + kademeli hazırlık (`0.03 → 0.05 → 0.072`) + bitişik dinamik alt geçiş aralıkları (`getPostPassRange`) ve `JobOverlay.tsx` `0.08` hazırlık ölçeğiyle `Hazırlık → İşleme` sıçraması giderildi.
  - Yönetici Paneli → Sistem kart başlığı `Hata Kayıtları` ve boş durum açıklaması tek kısa satır (`Kayıtlı hata yok.`) olarak sadeleştirildi.

