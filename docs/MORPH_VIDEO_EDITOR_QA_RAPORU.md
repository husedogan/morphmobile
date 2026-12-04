# Morph Video Editör — QA & Düzeltme Raporu (qa9 → qa20)

> **Branch:** `qa/video-fixes` (push edilmedi, GitHub'a dokunulmadı)
> **Son commit:** `a3cd35d` — *export/snapshot use the open project's own media, not the launch file*
> **Cihaz:** Infinix X6873 · Android 16 / API 36 · 1224×2720 · DPR 3 (WebView CSS 408×906)
> **Test yöntemi:** Yalnızca **gerçek dokunuş** (`CDP Input.dispatchTouchEvent` / `adb shell input tap`).
> React state'i (`memoizedState`) programatik değiştirilerek "geçti" sayılmadı; state yalnızca teşhis için okundu.

---

## 1. Özet

| Sürüm | versionCode | Durum | Ne getirdi |
|---|---|---|---|
| qa9–qa13 | 200166–200168 | ✅ | Sündürme/geometri, süre büyümesi, V2 yüksekliği, dikey taşıma, seam düzeltmeleri, altyazı ölçeği |
| qa14 | 200169 | ✅ | Kadraj (crop) karartma katmanı düzeltmesi |
| qa15 | 200170 | ✅ | Proje açarken yeniden kurulan proje + açılışta ilk kare |
| qa16 | 200171 | ✅ | WebView'in DOM dışı medya overlay'ini kapatma |
| qa17 | 200172 | ✅ | **Fontlar APK'ya gömüldü** + alt yazı dolgu/kontur oranları export ile eşitlendi |
| qa18 | 200173 | ✅ | Yeni varsayılan alt yazı stili (kutusuz, 800 + gölge) |
| qa19 | 200174 | ✅ | Gömülü font cihazda doğrulandı (Plus Jakarta Sans 800, sahne %5.6) |
| qa20 | 200175 | ⚠️ Kısmi | **Proje export'u artık projenin kendi medyasını kullanıyor** (export kanıtlandı) + gerçek hata mesajı görünür oldu. **Yeni bulgu:** 1080×1920 projede "Kare Yakala" wasm bellek hatası veriyor (açık). |

TSC her sürümde `0`; Gradle `BUILD SUCCESSFUL`. qa20 cihaza kuruldu (`versionName=1.3.31-qa20`).

---

## 2. Tamamlanan düzeltmeler (kök neden → çözüm → kanıt)

### 2.1 Sündürme (video esniyordu) — ÇÖZÜLDÜ
- **Belirti:** Kırp/uzat sonrası görüntü yatayda esniyor.
- **Kök neden:** Export zinciri `scale=outW:outH` ile anamorf ölçekliyordu → SAR 60:19 gibi bozuk örnekleme oranı.
- **Düzeltme:** `scale=decrease` + `pad` + `setsar=1`; önizleme ve export aynı geometri kaynağını kullanıyor.
- **Kanıt:** 1080p ve 9:16 export'ta SAR 1:1, SHA-256 eşleşti.
- **Commit:** `a9cdbbc`, `0500097`
- **Dosya:** `src/engine/ffmpegOps.ts` (`buildVideoComplexGraph`)

### 2.2 Süre büyümesi — ÇÖZÜLDÜ
- **Kök neden:** Trim sırasında `canvasDuration` (timeline tuvali) içerikten bağımsız büyüyordu.
- **Kural (kullanıcı):** Bölündüğü gibi kalacak; hızlandırma/yavaşlatmada süre değişebilir, **normal çekiştirmede video genişler, süre artmaz.**
- **Düzeltme:** `canvasDuration = içerik + %10 pay, min 2 sn`.
- **Commit:** `d52c817`

### 2.3 V2 küçülmesi — ÇÖZÜLDÜ
- **Kök neden:** V2 satır yüksekliği V1'den farklı hesaplanıyordu.
- **Düzeltme:** Satır yüksekliği tek kaynak: 52 px (telefon). Dikey taşıma `rowPitch = 52`.
- **Kanıt:** `s78` (1x'te V1 kart yüksekliği 52 px).
- **Commit:** `d52c817`

### 2.4 Proje açma → kaynak yeniden bağlama — ÇÖZÜLDÜ
- **Belirti:** Kayıtlı proje açıldığında `<video>.duration` 0.8 sn'de kalıyor, timeline boş/yanlış.
- **Kök neden (üç ayrı hata):**
  1. `handleLoadProject` yeni blob URL'sini kuruyor ama `[file]` effect'i eski projenin URL'sini revoke ediyordu → ölü URL.
  2. `[relinkedVideoUrl]` cleanup'ı **yeni** URL'yi revoke ediyordu (stale closure).
  3. Proje açılırken kaynak `<video>`'nun `loadedmetadata`'sı `initialImportedProject` henüz `null` iken çalışıp launch dosyasından **yeni tek klipli proje** kuruyordu.
- **Düzeltme:**
  - `pendingRelinkSrcRef` URL sahipliğini tutuyor; cleanup yalnızca gerçekten eski URL'yi revoke ediyor (~1209–1241).
  - `handleLoadProject` içinde **RELINK GUARD** (~4026) + `seamHopLockRef`/`seamHopLockTimerRef` (~632).
  - `handleLoadProject` sonunda `hasInitializedMetadataRef.current = true` (~4059) → geç gelen `loadedmetadata` projeyi yeniden kurmuyor.
- **Kanıt:** `proj-1796393416386` açıldı → `duration` **5.0**, süre göstergesi `00:00:00 / 00:02:19` (= 2 sn 19 kare @30fps = 2.63 sn) — timeline ile birebir.
- **Dosya:** `src/components/VideoEditor.tsx`

### 2.5 Önizleme "siyah" — İKİ AYRI NEDEN
**(a) Gerçek hata: Kadraj katmanı tüm editörü karartıyordu.**
- `PreviewMonitor.tsx` kadraj çerçevesinde `boxShadow: '0 0 0 9999px rgba(0,0,0,0.62)'` vardı. Sahne `overflow-hidden` ile kırpılmadığı için bu gölge **tüm editörün üstüne** yarı saydam siyah boyuyordu.
- **Düzeltme:** 9999 px gölge yerine çerçevenin **dışında kalan 4 dikdörtgen** ile karartma (`PreviewMonitor.tsx` ~812, `overflow-hidden` konteyner içinde).

**(b) Ölçüm artefaktı: `Page.captureScreenshot` bu WebView'de video katmanını yakalamıyor.**
- Aynı anda `adb shell screencap` videoyu net gösterirken CDP ekran görüntüsü siyahtı. `<video>` `readyState=4`, `drawImage(video)` ortalama parlaklık 127 → kare üretiliyor.
- **Kural:** Video içeren her kanıt `adb screencap` ile alınacak. CDP screenshot sadece DOM/chrome için.

### 2.6 Alt yazı okunmuyordu — ÇÖZÜLDÜ (iki katmanlı kök neden)
**(a) Ölçek:** Önizleme sabit `text-sm` (14 px) + sabit `-webkit-text-stroke: 1px` kullanıyordu; sahne ~396 px iken %3.5, export canvas'ta %5.4 → WYSIWYG değil ve 1 px kontur harfi yiyordu.
- **Düzeltme:** `TEXT_FONT_SIZE_FACTOR {sm:0.038, md:0.054, lg:0.072, xl:0.092}` + `useStageSize` (ResizeObserver) → `previewFontPx = max(18, round(stageShortEdge*factor))`. Kontur oranlı: `max(2, strokeWidth*2)/58 * previewFontPx`.

**(b) Font hiç yüklenmiyordu (asıl "tip kötü" nedeni):**
- `index.html` fontları **Google Fonts**'tan çekiyordu; Capacitor WebView'de ağ yok → tüm arayüz Roboto'ya düşüyordu.
- `TEXT_FONTS` listesi `Inter` diyordu; **Inter pakette hiç yoktu** → altyazı da Roboto.
- **Düzeltme:**
  - Fontlar APK'ya gömüldü: `public/fonts/*.woff2` (16 dosya, **234 KB**) + `src/fonts.css` (`@font-face`, latin + latin-ext, Türkçe karakterler dahil).
  - `index.html`'den Google Fonts `<link>` kaldırıldı.
  - `src/engine/textFonts.ts` (yeni): `CAPTION_FONTS`, `resolveCaptionFont()` (eski `Inter/Impact/monospace/Georgia` değerlerini yeni fontlara eşler), `preloadCaptionFonts()`.
  - Önizleme, canvas export ve otomatik altyazı aynı kaydı kullanıyor → **preview = export**.
  - Dolgu/yarıçap export oranlarına çekildi: `padX 0.7em`, `padY 0.42em`, `radius 0.4em`, `maxWidth %86`, `lineHeight 1.26`.
- **Kanıt (qa19, `v01-qa19-subtitle.png`, `w05`/`w06`):** `document.fonts.check()` → Plus Jakarta/Inter/Bebas/Playfair hepsi `loaded(1)`; altyazı `font-family: "Plus Jakarta Sans"`, `font-weight: 800`, `font-size: 21px`, `stroke 0`, `bg rgba(0,0,0,0)`, gölge var, `padding 9px 15px`, `radius 8px` — 396 px sahne → **%5.6**, export'ta 58/1080 = %5.37. Canvas'ta Jakarta genişliği Roboto'dan farklı (`usesBundledFont: true`).

### 2.7 Oynatma "çift tetik" — BUG DEĞİL
- **Bulgu:** Overview bar'a dokununca `paused:false`, sonra "Oynat"a basınca duruyor.
- **Kök neden:** Kare adımı (`stepFrame`) kasıtlı olarak `play()` + bir sonraki karede `pause()` yapıyor; ayrıca seek sonrası oynatma devam ediyor → buton "Duraklat"a dönüşmüş oluyor.
- **Kanıt:** `qa16-step-trace` stack trace (`Go` → `onClick`, sonra `Ho` → pause). Gerçek oynatma 16 örnekte kesintisiz 0.14 → 4.23 sn aktı.

### 2.8 WebView medya overlay'i — EKLENDİ (qa16)
- `video.morph-nle-video` için `-webkit-media-controls: none` + `::-internal-media-controls*` gizleme (`src/index.css` ~543). Kullanıcı hiç native kontrol kullanmıyor; overlay bazı durumlarda sahnenin üstüne çiziliyordu.

---

## 3. qa20 — "Kayıtlı proje export'u yanlış kaynak" (düzeltildi, export kanıtlandı)

### 3.1 Belirti
Kayıtlı bir proje açılıp **Kare Yakala** veya **Dışa Aktar** yapıldığında işlem, projenin kendi videosu yerine editörün açıldığı **ilk dosyayla** çalışıyordu:
- Proje 5 sn / 3 klip, ama açılış dosyası 0.8 sn → playhead 0.8 sn'yi geçince snapshot "İşlem tamamlanamadı." + `ErrnoError: FS error` (kaynakta o saniye yok).
- Çıktı adı projeden değil, açılış dosyasından geliyordu: `1732576954006-frame.jpg`.

### 3.2 Kök neden (kanıtlı)
1. `App.tsx` → `runEmbeddedMediaTool(tool, title, files, …)` her zaman App seviyesindeki `files` dizisini kullanıyordu; bu dizi editörün **launch** dosyasıdır.
2. Projenin kendi medyası `VideoEditor.handleLoadProject` içinde `loaded.sourceVideoBlob` olarak yükleniyor, ama export/snapshot yoluna hiç aktarılmıyordu.
3. Ayrıca **autosave** ve **manuel kaydet** `saveNleProjectIdb(project, file.file)` çağırıyordu → proje, açılış dosyasıyla yeniden kaydedilip **kendi medyasını eziyordu.**

**IDB kanıtı (mp4 başlığından okunan gerçek süre/boyut):**

| Proje | Timeline | Kayıtlı `source_video` | Gerçek medya | Durum |
|---|---|---|---|---|
| `proj-1796394209236` | 5.00 sn / 3 klip | **169.828 B** | **0.8 sn · 480×704** | ❌ bozuk (launch dosyası) |
| `proj-1796394068139` | 5.00 sn / 2 klip | 3.689.880 B | 5.0 sn · 1080×1920 | ✅ sağlıklı |
| `proj-1796392006735` | 8.13 sn / 5 klip | 3.689.880 B | 5.0 sn · 1080×1920 | ✅ sağlıklı |
| `proj-1796402417457` | 0.80 sn / 1 klip | 169.828 B | 0.8 sn · 480×704 | ✅ (zaten 0.8) |

`/sdcard/Download/1732576954006.mp4` de tam **169.828 B** → bozuk projelerin medyası bu launch dosyasıyla birebir aynı.

### 3.3 Düzeltme (commit `a3cd35d`)
**`src/components/VideoEditor.tsx`**
- Yeni `projectSourceFileRef` (~647): açık projenin medyasını tutar.
- Yeni `getActiveSourceFile()` (~656): `projectSourceFileRef.current ?? file.file` — **tek doğruluk kaynağı.**
- `[file]` effect (~1218): yeni dosya seçilince ref sıfırlanır.
- `handleLoadProject` (~4052): `loaded.sourceVideoBlob` → `File` üretilip ref'e yazılır.
- `onExport(payload, projectSourceFileRef.current ?? undefined)` (~5846).
- Tüm okuyucular `getActiveSourceFile()` kullanır: kaydet (~4003), autosave (~4020), `.morph` paket export (~4101), transkripsiyon (~3349), sessizlik tespiti (~4261), beat tarama (~6763), waveform (~1430).

**`src/components/ToolFlow.tsx`**
- `onRunServer(tool, options, sourceFile?)` ve `onExport={(opts, sourceFile) => onRunServer(studioDef, opts, sourceFile)}`.

**`src/App.tsx`**
- `handleRunServer(tool, options, sourceFile?)`.
- Kaynak seçimi: `sourceFile ? [buildPickedFile(sourceFile)] : files`.

### 3.4 Doğrulama (gerçek dokunuş)
- Editör **0.8 sn'lik launch dosyasıyla** açıldı.
- Projeler modalından **sağlıklı** proje açıldı (`qa_src_9x16 · 2 Klip · 00:05.0`), transport `00:00:00 / 00:05:00`.
- Dışa Aktar → çıktı: **`qa_src_9x16-edited.mp4`** (8.591.790 B, `2026-12-04T19:16:43Z`).
  - Çıktı adı projenin medya adından geliyor; eski kodda `1732576954006-edited.mp4` olurdu. → **Kaynak gerçekten projeden alındı.**
  - Export başarılı, kitaplığa kaydedildi.
- Kanıt: `z15-qa20-fresh-loaded.png`, `z17-qa20-export-sheet.png`, `z18-qa20-export-5s.png`.

> **Not:** Daha önce bozulmuş projeler (169.828 B medya) otomatik iyileşmez; medyaları artık yok. Bu projelerde kullanıcıya "medyayı yeniden bağla" uyarısı gösterilmeli (bkz. §5.3). Yeni kaydetmeler artık bozulmuyor.

---

## 4. qa20 — Gerçek hata mesajı kaybı (düzeltildi)

### 4.1 Kök neden
FFmpeg bir **module worker** içinde çalışıyor. Worker'dan dönen hata ana thread'de `instanceof Error` olmadığı için `err instanceof Error ? err.message : t('ProcessFailed')` gerçek mesajı yutuyor, kullanıcı yalnızca **"İşlem tamamlanamadı."** görüyordu.

### 4.2 Düzeltme (`src/App.tsx` ~182)
```ts
function errorText(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err.trim()) return err;
  if (err && typeof err === 'object') {
    const direct = (err as {message?: unknown}).message;
    if (typeof direct === 'string' && direct.trim()) return direct;
    const nested = (err as {data?: {message?: unknown}}).data?.message;
    if (typeof nested === 'string' && nested.trim()) return nested;
  }
  return fallback;
}
```
Kullanıldığı yerler: `App.tsx` 1247 (local run), 1399 (`handleRunServer`), 1680 (link indirme).

### 4.3 Kanıt
Önceden diyalog yalnızca "İşlem tamamlanamadı." gösteriyordu; şimdi **"RuntimeError: memory access out of bounds"** ve **"ErrnoError: FS error"** görünüyor; "Detayları Göster" gerçek mesajı rapora yazıyor (`z16`, `qa20-error-report.txt`).

---

## 5. AÇIK HATA — "Kare Yakala" 1080×1920 projede wasm bellek hatası

### 5.1 Belirti
Sağlıklı 1080×1920 projede (`proj-1796394068139`, 5 sn) **Kare Yakala**:
- Playhead 0'da da, 2.3 sn'de de → `İşlem tamamlanamadı. / RuntimeError: memory access out of bounds`
- Kitaplığa **yeni görsel kaydı düşmüyor**.
- **Dışa Aktar aynı projede sorunsuz çalışıyor** (8.59 MB mp4 üretti). Yani sorun snapshot yoluna özgü.

### 5.2 Yeniden üretim (kesin adımlar)
1. Uygulamayı force-stop + yeniden başlat (temiz FFmpeg örneği).
2. Editörü **0.8 sn'lik** `/sdcard/Download/1732576954006.mp4` ile aç.
3. `...` → Projeler → modalı aşağı kaydır → **`qa_src_9x16 · 2 Klip · 00:05.0`** → Aç.
4. Transport `00:05:00` olduğunu doğrula.
5. **Kare Yakala** (388, 497) → ~15–20 sn içinde hata.
- Aynı hata playhead 0'da da oluşuyor → `-ss` sadece tetikleyici değil.
- Aynı hata 480×704 medyada **görülmüyor** (0.8 sn projede snapshot 36 KB JPEG üretiyor).

### 5.3 Kanıt
- `z15-qa20-fresh-loaded.png` (proje 5 sn yüklü)
- `z16-qa20-fresh-snapshot.png` (hata diyalogu, temiz oturum)
- `z19-qa20-snap-at-0.png` (playhead 0'da da hata)
- `qa20-error-report.txt`: `Mesaj: RuntimeError: memory access out of bounds`

### 5.4 Denenen / elenen hipotezler
- ❌ Kaynak yanlış (launch dosyası): düzeltildi; export adı `qa_src_9x16-edited.mp4` çıktı, hata değişti (FS error → memory OOB).
- ❌ Playhead/seek: 0'da da aynı hata.
- ❌ Proje filtreleri: proje `visualFx:none`, tüm renk değerleri 0, `zoom:1`, `fitMode:pad`, `resolution:orig` → ağır filtre yok.
- ❌ Önceki çökmüş FFmpeg örneği: force-stop sonrası temiz süreçte de aynı.
- ✅ Kalan güçlü hipotez: **1080×1920 çıktı + `filter_complex` (scale/pad) + JPEG encode** kombinasyonu wasm heap'ini aşıyor; ya da snapshot'ta graph gereksiz yere tam çözünürlükte kuruluyor.

### 5.5 Önerilen düzeltme (uygulanmadı — Antigravity'ye)
**Seçenek A — snapshot için hafif graph (önerilen):**
`ffmpegOps.ts` ~1415 snapshot dalında `buildVideoComplexGraph` yerine yalnızca geometriyi uygulayan minimal graph kur; efekt/renk/split/boxblur zincirini snapshot'ta atla (WYSIWYG gerekiyorsa önizleme zaten aynı efekti gösteriyor; kare yakalama için geometri + metin/filigran yeterli):
```ts
// snapshot: sadece geometri + overlay; ağır FX zinciri yok
const {outPad} = buildVideoComplexGraph(1, 'snapshot', false); // mevcut
// yerine:
const snapGeo = [
  `scale=${outW}:${outH}:force_original_aspect_ratio=decrease`,
  `pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:black`,
  'setsar=1',
  'format=yuvj420p',      // mjpeg için
].join(',');
```
**Seçenek B — çıktı çözünürlüğünü sınırla:** snapshot'ta `outW/outH` en fazla 1080 kısa kenar / 1920 uzun kenar; `-q:v 2` yerine `-q:v 4`.
**Seçenek C — seek'i çıktı tarafına al:** `-i inName -ss frameSec` (input seek yerine output seek) + `-frames:v 1`.
**Seçenek D — hata yakalama:** snapshot başarısızsa `canvas.drawImage(previewVideo)` ile DOM'dan kare al (FFmpeg'siz yedek yol). Önizleme `<video>`'su `readyState=4` olduğu için güvenilir; filigran/metin overlay'i canvas'ta yeniden çizilir.

> Not: `z16`'da hata diyalogu kapatılınca editör **launch dosyasına (0.8 sn)** dönüyor. Bu ayrı bir UX hatası; hata sonrası açık proje korunmalı.

---

## 6. Değişen / eklenen dosyalar (kümülatif)

| Dosya | Değişiklik |
|---|---|
| `src/components/VideoEditor/PreviewMonitor.tsx` | Alt yazı ölçek/stil, `useStageSize`, kadraj karartma (4 dikdörtgen), `<video onLoadStart>` ilk kare |
| `src/components/VideoEditor.tsx` | RELINK GUARD, `pendingRelinkSrcRef`, `seamHopLockRef`, `projectSourceFileRef` + `getActiveSourceFile()`, `onExport(..., sourceFile)`, canvas font çözümü (~5422), `TEXT_FONTS` (~477), yeni metin varsayılanları (~3265), `document.fonts.ready` beklemesi (~5828) |
| `src/App.tsx` | `errorText()` helper + 3 catch noktası; `handleRunServer(..., sourceFile?)`; `buildPickedFile(sourceFile)` ile doğru kaynak |
| `src/components/ToolFlow.tsx` | `onRunServer`/`onExport` imzalarına `sourceFile` |
| `src/engine/textFonts.ts` | **YENİ** — font kaydı + legacy eşleme + preload |
| `src/fonts.css` | **YENİ** — 16 `@font-face` |
| `public/fonts/*.woff2` | **YENİ** — gömülü fontlar (234 KB) |
| `src/main.tsx` | `preloadCaptionFonts()` + `./fonts.css` |
| `index.html` | Google Fonts bağımlılığı kaldırıldı |
| `src/index.css` | Medya overlay gizleme |
| `src/engine/autoCaptionEngine.ts` | Varsayılan font tek kaynaktan (`CAPTION_FONTS[0].id`) |
| `src/engine/ffmpegOps.ts` | `scale=decrease + pad + setsar=1` geometri (önceki commit) |
| `android/app/build.gradle` | `versionCode 200175` / `1.3.31-qa20` |

**Commit'ler (branch `qa/video-fixes`, push yok):**
```
a3cd35d fix(editor): export/snapshot use the open project's own media, not the launch file
7957cc4 fix(editor): bundle caption fonts offline, WYSIWYG captions, crop dim layer, project relink
d52c817 fix(editor): trim no longer grows timeline, V2 rows keep V1 height, real timeline scale
0500097 fix(editor): share export resolution cap between preview and export
a9cdbbc fix(editor): stop video stretching on trim/extend + shared geometry source
```

---

## 7. Doğrulama durumu

| Konu | Durum | Kanıt |
|---|---|---|
| Export geometrisi (1080p + 9:16, SAR 1:1) | ✅ | SHA-256 eşleşti |
| Sündürme / süre büyümesi / V2 yüksekliği / dikey taşıma | ✅ | `s78`, qa9–qa13 |
| Proje açma + kaynak relink (0.8 → 5.0 sn) | ✅ | `t02-loaded-project.png` |
| Önizleme görünürlüğü (taze editör) | ✅ | `s128-qa15-screencap.png` |
| Alt yazı ölçeği + gömülü font | ✅ | `v01-qa19-subtitle.png`, `w05`, `w06` |
| Oynatma akıcılığı | ✅ | 0.14→4.23 sn kesintisiz |
| Proje export'u doğru kaynaktan | ✅ | `qa_src_9x16-edited.mp4` (8,591,790 B, 19:16:43Z) |
| Gerçek hata mesajı görünürlüğü | ✅ | `qa20-error-report.txt` |
| **Kare Yakala (1080×1920 proje)** | ❌ **AÇIK** | `z16`, `z19` — wasm memory OOB |
| Hata sonrası proje durumu korunuyor mu | ❌ Açık | hata kapatınca 0.8 sn launch projesine dönüyor |
| Zoom taşması / Stüdyo çarkı / Filigran / Hız-FX | ❌ Açık | bkz. §8 |

---

## 8. Hâlâ açık / değişmesi gerekenler (öncelik sırası)

1. **Kare Yakala wasm bellek hatası (1080×1920).** §5.4–5.5. Öneri: Seçenek A (hafif graph) + D (canvas yedeği). Export çalıştığı için ana akış bloke değil; ama "Kare Yakala" 1080p projede tamamen kırık.
2. **Hata diyalogu kapatılınca açık proje kayboluyor** (0.8 sn launch projesine dönüyor). Hata durumunda `project` state'i korunmalı; yalnızca job hatası gösterilmeli.
3. **Bozuk kayıtlı projeler** (medya 169.828 B): açılışta "medya yeniden bağla" uyarısı + `mediaBlobs` süre kontrolü. Otomatik kurtarma yok.
4. **Font ağırlığı seçimi yok.** Şu an aile başına tek ağırlık var (Bebas 400, diğerleri 800). İstenirse `CAPTION_FONTS`'a `weights: number[]` eklenip ağırlık seçici (Regular/Bold/Black) konmalı. Canvas `font.weight` kullandığı için tek noktadan değişir.
5. **`TEXT_FONTS` artık `CAPTION_FONTS`'tan türetiliyor**; eski projelerde kayıtlı `'Impact, sans-serif'` / `'monospace'` değerleri Bebas/Mono'ya eşleniyor → eski projelerde görünüm **bilinçli olarak** değişir. Kabul edilmiyorsa `mapLegacyFamily` içinde eski değerler korunmalı.
6. **Zoom taşması (multiTrackTimeline):** 4x zoom sonrası scroller `scrollLeft 1152–2311`, cetvelin sol ucu ekran dışında (−1140 px). Playhead görünür kalıyor. Öneri: zoom değişiminde `scrollLeft`'i `playheadPx - viewport/2` etrafında clamp'li yeniden hesapla; cetvel ve scroller'ı aynı transform kaynağına bağla.
7. **Stüdyo çarkı (üst dilim) seçimi sayfa değiştirmiyor** (Kitaplık çalışıyor). Kök neden bulunmadı; `WheelMenu`/`StudioDock` dilim `onSelect` eşlemesi incelenmeli.
8. **Filigran ve Hız/FX (Ters/Boomerang/Döngü + kaydet/yükle)** gerçek dokunuşla denetlenmedi.
9. **LUT sonrası Klip 2 filmstrip renksizliği** doğrulanmadı.
10. **Aynı adlı 9+ proje** (`qa_src_9x16`) ayırt edilemiyor — proje listesinde tarih/küçük resim/ilk kare gösterilmeli (UX). Modal listesi ekran altına taşıyor (y=932 > 906 CSS); liste içi scroll gerekli.

---

## 9. Test yöntemi notları (devam edecek için)

- **`Page.captureScreenshot` video katmanını yakalamıyor.** Video kanıtı = `adb shell screencap -p /sdcard/sc.png` + `adb pull`.
- Dosya seçici: `DOM.querySelectorAll('input[type=file]')` → `accept` içinde `video/*` **ve** `image/*` olan index → `DOM.setFileInputFiles`.
- Dokunma: `Input.dispatchTouchEvent` `touchStart` → ~90 ms → `touchEnd`.
- Force-stop sonrası CDP forward yeniden kurulmalı: `adb forward tcp:9333 localabstract:webview_devtools_remote_<pid>`.
- **Forward yereldir:** CDP adresi `http://127.0.0.1:9333/json/list` (cihaz LAN IP'si değil).
- Transport göstergesi `MM:SS:FF` (dakika:sn:kare) — `00:02:19` = 2 sn 19 kare = 2.63 sn. `00:02:09` = 2.3 sn.
- Alt bar (CSS): Klip 31, Ses 80, Kadraj 130, Renk 179, Metin 229, Filigran 278, Hız/FX 328, Aktar 377; y ≈ 862.
- İnceleme açıkken önizleme kısalır → transport y ≈ 339 (kapalıyken 497).
- Projeler modalı: "Aç" butonları 68 px aralıkla; ilk y ≈ 456. **Modal scroll'ludur:** y > 906 CSS satırlar ekran dışında; `Input.dispatchMouseEvent mouseWheel` ile kaydır.
- Proje kaydı: `morph_nle_studio_db` / `projects` (`projectId`, `projectName`, `durationSec`, `clipCount`, `state`) + `mediaBlobs` (`mediaKey = <projectId>::source_video|video::<id>|audio::<id>`).
- Medya süresi/boyutu doğrulaması: `source_video` blob'unu oku, MP4 `mvhd` (süre) + `tkhd` (genişlik/yükseklik) alanlarını parse et — `<video>` metadata probe'u bu WebView'de takılabiliyor.

---

## 10. Antigravity / AI Studio'ya verilecek brief (kopyala-yapıştır)

```
PROJE
- Yol: D:\opencode\Genel\repos\morphmobile
- Stack: React + Vite + Capacitor Android (WebView, çevrimdışı)
- Branch: qa/video-fixes — commit a3cd35d (push edilmedi)
- Rapor: D:\opencode\Genel\MORPH_VIDEO_EDITOR_QA_RAPORU.md
- Kanıtlar: D:\opencode\Genel\morph-android-evidence\ (z01..z19, v01, w05, w06, s78, t02)

KORUNMASI GEREKEN ÇÖZÜMLER (regresyon yasak)
1. Geometri: scale=decrease + pad + setsar=1. `scale=outW:outH`'e DÖNÜLMEZ (sündürme geri gelir).
2. Süre: canvasDuration = içerik + %10, min 2 sn. Normal çekiştirmede video genişler, süre artmaz;
   hız/yavaşlatmada süre değişebilir.
3. V2 satır yüksekliği = V1 = 52 px; dikey taşıma rowPitch=52.
4. Fontlar APK içinde: public/fonts/*.woff2 (16 dosya) + src/fonts.css; kayıt src/engine/textFonts.ts
   (CAPTION_FONTS, resolveCaptionFont, preloadCaptionFonts). index.html'de Google Fonts YOK.
   Alt yazı: fontPx = max(18, round(stageShortEdge * factor)), factor sm .038/md .054/lg .072/xl .092;
   kontur = max(2, strokeWidth*2)/58 * fontPx; padX .7em / padY .42em; radius .4em; lineHeight 1.26; maxWidth %86.
5. Kadraj karartması 9999px box-shadow DEĞİL, çerçeve dışındaki 4 dikdörtgen (overflow-hidden).
6. Proje açma: pendingRelinkSrcRef + RELINK GUARD + hasInitializedMetadataRef=true.
7. qa20: projenin medyası tek doğruluk kaynağı — VideoEditor içinde projectSourceFileRef +
   getActiveSourceFile(); onExport(options, sourceFile); ToolFlow onRunServer 3. parametre;
   App handleRunServer(sourceFile) → runEmbeddedMediaTool(..., [buildPickedFile(sourceFile)], ...).
   Export/snapshot/kaydet/autosave/.morph/transkripsiyon/sessizlik/beat/waveform bunu kullanmalı; `file.file` KULLANILMAZ.
8. Worker hata mesajı: App.tsx errorText() helper (instanceof Error yetmiyor).

AÇIK HATA (öncelik 1) — Kare Yakala wasm OOB
- Repro: temiz başlat → editörü 0.8 sn /sdcard/Download/1732576954006.mp4 ile aç → Projeler →
  `qa_src_9x16 · 2 Klip · 00:05.0` aç (transport 00:05:00) → Kare Yakala → ~20 sn →
  "İşlem tamamlanamadı. / RuntimeError: memory access out of bounds". Playhead 0'da da aynı.
- Aynı projede Dışa Aktar ÇALIŞIYOR (8.59 MB mp4). Sorun snapshot yoluna özgü.
- Proje filtreleri yok: visualFx none, renk 0, zoom 1, fitMode pad, resolution orig; medya 1080×1920 5 sn.
- 480×704 projede snapshot çalışıyor → çözünürlük/ölçek şüphelisi.
- İlgili kod: src/engine/ffmpegOps.ts ~1415–1455 (action==='snapshot'), ~1104 buildVideoComplexGraph,
  ~968 buildPreFilters. Snapshot argümanları: ['-ss', frameSec, '-i', inName, '-filter_complex', snapComplex,
  '-map', `[${snapPad}]`, '-frames:v', '1', '-q:v', '2', '-y', outFrame].
- Öneri: (A) snapshot'ta minimal geometri graph'ı (scale/pad/setsar/format=yuvj420p) kullan;
  (B) çıktıyı 1080 kısa kenarla sınırla; (C) `-ss`'i `-i` sonrasına al; (D) fallback olarak
  preview <video> + canvas.drawImage ile kare al. (D) en güvenli yedek.

DİĞER AÇIK MADDELER
- Hata diyalogu kapatılınca açık proje kayboluyor (0.8 sn launch projesine dönüyor) → hata sonrası state korunmalı.
- Bozuk kayıtlı projeler: mediaBlobs süresi timeline'dan kısa → açılışta "medya yeniden bağla" uyarısı.
- Font ağırlık seçici (weights + dropdown, DOM ve canvas aynı).
- Timeline zoom taşması: scrollLeft'i playhead etrafında clamp'li hesapla.
- Stüdyo çarkı üst dilim seçimi sayfa değiştirmiyor.
- Proje listesinde aynı adlı projeler ayırt edilemiyor (tarih/küçük resim) + modal scroll.
- Filigran ve Hız/FX (Ters/Boomerang/Döngü) gerçek dokunuşla test edilmedi.

TEST KURALLARI
- React state'ini (memoizedState) programatik değiştirip "test geçti" denmez; gerçek pointer/tap şart.
- Video kanıtı Page.captureScreenshot ile ALINMAZ (siyah) → adb shell screencap.
- CDP: http://127.0.0.1:9333/json/list ; forward: adb forward tcp:9333 localabstract:webview_devtools_remote_<pid>.
- Emülatörde değil, gerçek cihazda doğrulanmalı (Infinix X6873, Android 16/API 36, 1224×2720, DPR 3).

DERLEME / KURULUM
- JDK 21: C:\Users\dogan\AppData\Local\Temp\opencode\jdk21\jdk-21.0.8+9
- Android SDK: C:\Users\dogan\AppData\Local\Android\Sdk
- Node 22: C:\Users\dogan\AppData\Local\Temp\opencode\node22\node-v22.14.0-win-x64
- npm run build && npx cap sync android && cd android && gradlew.bat assembleDebug
- APK: android/app/build/outputs/apk/debug/*.apk
- Not: capacitor.config.ts geçici olarak taşınıp yerine capacitor.config.json konulmuştu; rapor sonunda
  geri taşındı, capacitor.config.json ve android/local.properties silindi. Tekrar gerekiyorsa aynı yöntem.
```

---

## 11. Kanıt dosyaları (öne çıkanlar)

| Dosya | İçerik |
|---|---|
| `s78-*` | V1/V2 satır yüksekliği 52 px |
| `t02-loaded-project.png` | Proje açma + relink (5.0 sn) |
| `u01-qa17-subtitle.png`, `v01-qa19-subtitle.png`, `w05`, `w06` | Gömülü font + alt yazı ölçeği |
| `x01-*`, `y01-*` | Yanlış kaynak kanıtı (önceki tur) |
| `z01-qa20-snap-loaded-project.png` | Yanlış kaynakla snapshot hatası |
| `z03`–`z05` | Projeler modalı satır listesi |
| `z06`, `z12`, `z15` | Sağlıklı proje 5 sn yüklü |
| `z07`, `z13` | Snapshot / seek denemeleri |
| `z16`, `z19` | **Açık hata:** `RuntimeError: memory access out of bounds` |
| `z17`, `z18` | Export sheet + başarılı 5 sn export |
| `qa20-error-report.txt` | Hata raporu tam metni |
| `qa20-idb-durations.json` | Tüm projelerin gerçek medya süresi/boyutu |
