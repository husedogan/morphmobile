# Morph Video Editör — GitHub Aktarım Kılavuzu (Antigravity)

Bu dosya, `qa/video-fixes` branch'inde yapılan QA düzeltmelerinin GitHub'a aktarılması için hazırlandı.

---

## 1. Nerede ne var

| Ne | Yol |
|---|---|
| Kod deposu | `D:\opencode\Genel\repos\morphmobile` |
| Branch | `qa/video-fixes` |
| Remote | `origin` → `https://github.com/husedogan/morphmobile.git` |
| QA raporu (repo içi kopya) | `docs/MORPH_VIDEO_EDITOR_QA_RAPORU.md` |
| QA raporu (ana kopya) | `D:\opencode\Genel\MORPH_VIDEO_EDITOR_QA_RAPORU.md` |
| Ekran kanıtları | `D:\opencode\Genel\morph-android-evidence\` |
| Test betikleri | `C:\Users\dogan\AppData\Local\Temp\opencode\cdp\qa19*.js`, `qa20*.js` |
| Derleme ortamı | JDK 21 `C:\Users\dogan\AppData\Local\Temp\opencode\jdk21\jdk-21.0.8+9`, Node 22 `...\node22\node-v22.14.0-win-x64`, SDK `C:\Users\dogan\AppData\Local\Android\Sdk` |
| APK | `android\app\build\outputs\apk\debug\*.apk` |

> **Kanıt görselleri ve test betikleri repoya DAHİL EDİLMEDİ.** Kişisel sınav görselleri ve büyük ekran görüntüleri GitHub'a gitmemeli. Raporda yalnızca dosya adları referans olarak geçiyor. İstenirse ayrı bir `qa-artifacts` release/branch'e eklenebilir.

---

## 2. Push edilecek commit'ler

Branch tabanı: `cccf342` (origin/main) — yani aşağıdaki **5 commit** push edilecek:

```
a3cd35d fix(editor): export/snapshot use the open project's own media, not the launch file
7957cc4 fix(editor): bundle caption fonts offline, WYSIWYG captions, crop dim layer, project relink
d52c817 fix(editor): trim no longer grows timeline, V2 rows keep V1 height, real timeline scale
0500097 fix(editor): share export resolution cap between preview and export
a9cdbbc fix(editor): stop video stretching on trim/extend + shared geometry source
```

Ayrıca bu kılavuz commit'i (docs) push edilecek.

---

## 3. Değişen / eklenen dosyalar (push kapsamı)

**Değişen kaynak dosyalar**
```
src/App.tsx
src/components/ToolFlow.tsx
src/components/VideoEditor.tsx
src/components/VideoEditor/PreviewMonitor.tsx
src/index.css
src/main.tsx
src/engine/autoCaptionEngine.ts
src/engine/ffmpegOps.ts
index.html
android/app/build.gradle        (versionCode 200175 / 1.3.31-qa20)
```

**Yeni dosyalar**
```
src/engine/textFonts.ts
src/fonts.css
public/fonts/*.woff2            (16 dosya, ~234 KB)
docs/MORPH_VIDEO_EDITOR_QA_RAPORU.md
GITHUB_AKTARIM.md               (bu dosya)
```

**Push edilmemesi gerekenler**
```
morph-android-evidence/         (ekran görüntüleri, kişisel görsel içerebilir)
C:\...\Temp\opencode\cdp\*.js   (test betikleri, repo dışı)
package-lock.json               (bu repoda izlenmiyor; üretildiyse silindi)
capacitor.config.json           (geçici; silindi)
android/local.properties        (geçici; silindi)
```

---

## 4. GitHub'a aktarma adımları (Antigravity için)

```bash
cd D:/opencode/Genel/repos/morphmobile

# 1) Durumu doğrula
git status            # temiz olmalı
git branch --show-current   # qa/video-fixes
git log --oneline -5

# 2) (İsteğe bağlı) upstream main ile güncelle
git fetch origin
# Çakışma varsa rebase; yoksa devam:
# git rebase origin/main

# 3) Branch'i GitHub'a gönder
git push -u origin qa/video-fixes

# 4) PR aç (gh CLI varsa)
gh pr create --base main --head qa/video-fixes \
  --title "Video editor QA fixes (qa9–qa20)" \
  --body-file docs/MORPH_VIDEO_EDITOR_QA_RAPORU.md
```

`gh` yoksa GitHub web arayüzünden:
`https://github.com/husedogan/morphmobile/compare/main...qa/video-fixes?expand=1`

> Not: Şu ana kadar **hiçbir push yapılmadı**. Remote erişimi/credential Antigravity tarafında gerekli.

---

## 5. Bu iş NASIL yapıldı (yöntem)

### 5.1 Kod izleme
- Editör → dışa aktarma zinciri tersine takip edildi:
  `VideoEditor.executeExport` → `onExport` → `ToolFlow.onRunServer` → `App.handleRunServer` → `runEmbeddedMediaTool` (`src/engine/processor.ts`) → `runLocalFfmpegTool` (`src/engine/ffmpegOps.ts`).
- Snapshot dalı: `ffmpegOps.ts` ~1415 (`action === 'snapshot'`), filtre graph'ı: `buildVideoComplexGraph` ~1104, ön filtreler: `buildPreFilters` ~968.
- Font zinciri: `index.html` → `src/fonts.css` → `src/engine/textFonts.ts` → `PreviewMonitor.tsx` + `renderSingleTextClipPng` (canvas).

### 5.2 Kök neden kanıtlama
- **Yanlış kaynak:** IndexedDB (`morph_nle_studio_db`) içindeki `projects` + `mediaBlobs` okundu. Her projenin `source_video` blob'unun **boyutu** alındı; MP4 başlığındaki `mvhd` (süre) ve `tkhd` (genişlik×yükseklik) alanları JS ile parse edildi. Böylece "timeline 5 sn ama medya 0.8 sn" kanıtlandı (169.828 B = `/sdcard/Download/1732576954006.mp4` ile birebir).
- **Font:** `document.fonts.check()` + `getComputedStyle` ile önizlemedeki gerçek `font-family/weight/size/stroke` okundu; canvas'ta `measureText` genişliği Roboto ile karşılaştırıldı (`usesBundledFont`).
- **Snapshot hatası:** Hata mesajı worker'dan ana thread'e `instanceof Error` olmadan geçtiği için kayboluyordu; `errorText()` eklendikten sonra gerçek mesaj (`ErrnoError: FS error`, `RuntimeError: memory access out of bounds`) görünür oldu.

### 5.3 Cihaz testi (gerçek dokunuş)
- Cihaz: Infinix X6873, Android 16 / API 36, 1224×2720, DPR 3 → WebView CSS 408×906.
- CDP: `adb forward tcp:9333 localabstract:webview_devtools_remote_<pid>` → `http://127.0.0.1:9333/json/list`.
- Dokunma: `Input.dispatchTouchEvent` (`touchStart` → ~90 ms → `touchEnd`), kaydırma: `Input.dispatchMouseEvent` (`mouseWheel`).
- Dosya seçme: `DOM.querySelectorAll('input[type=file]')` → `accept` içinde `video/*` **ve** `image/*` olan input → `DOM.setFileInputFiles`.
- **Video kanıtı:** `Page.captureScreenshot` bu WebView'de video katmanını yakalamıyor → her kanıt `adb shell screencap -p` + `adb pull`.
- **Kural:** React `memoizedState` programatik değiştirilip "geçti" denmedi. State yalnızca teşhis için okundu; kabul için gerçek pointer/tap yolu şart.

### 5.4 Derleme ve kurulum
```powershell
$env:JAVA_HOME = 'C:\Users\dogan\AppData\Local\Temp\opencode\jdk21\jdk-21.0.8+9'
$env:ANDROID_HOME = 'C:\Users\dogan\AppData\Local\Android\Sdk'
$env:Path = "C:\Users\dogan\AppData\Local\Temp\opencode\node22\node-v22.14.0-win-x64;$env:Path"

cd D:\opencode\Genel\repos\morphmobile
npx tsc --noEmit -p tsconfig.json      # 0 hata
npm run build
npx cap sync android
cd android
.\gradlew.bat assembleDebug
adb install -r app\build\outputs\apk\debug\app-debug.apk
```
Not: Capacitor CLI bu projede `capacitor.config.ts` okuyamadığı için geçici olarak `capacitor.config.json` kullanıldı; iş bitince `capacitor.config.ts` geri kondu, `.json` ve `android/local.properties` silindi. Aynı yöntem gerekirse: config'i geçici taşı → build → geri taşı → geçici dosyaları sil.

### 5.5 Her düzeltmeden sonra regresyon
- TSC = 0, build + sync + assemble başarılı.
- Aynı cihazda gerçek dokunuşla: proje açma, trim, V2 taşıma, alt yazı, export geometrisi (SAR 1:1), snapshot, kitaplık kaydı.
- Ölçümler: transport göstergesi `MM:SS:FF` (ör. `00:02:19` = 2 sn 19 kare = 2.63 sn), IDB kayıt adı/boyutu/tarihi, çıktı dosya adı.

---

## 6. qa20 doğrulaması (kanıt özeti)

- Editör **0.8 sn** launch dosyasıyla açıldı.
- Projeler → **`qa_src_9x16 · 2 Klip · 00:05.0`** (sağlıklı; medya 1080×1920 / 5 sn) açıldı → transport `00:00:00 / 00:05:00`.
- Dışa Aktar → **`qa_src_9x16-edited.mp4`**, 8.591.790 B.
  - Ad, projenin medya adından geliyor (eski kodda `1732576954006-edited.mp4` olurdu) → **doğru kaynak kanıtı**.
- Kanıt dosyaları: `z15-qa20-fresh-loaded.png`, `z17-qa20-export-sheet.png`, `z18-qa20-export-5s.png`.

---

## 7. Açık hata (push sonrası ilk iş)

**Kare Yakala — 1080×1920 projede `RuntimeError: memory access out of bounds`.**
- Temiz süreçte, playhead 0 ve 2.3 sn'de de oluyor; kitaplığa kayıt düşmüyor.
- Aynı projede **Dışa Aktar çalışıyor** → sorun snapshot yoluna özgü.
- Yeniden üretim ve önerilen çözümler (hafif graph / çözünürlük sınırı / output-seek / canvas yedeği) raporda §5'te.
- İlgili kod: `src/engine/ffmpegOps.ts` ~1415–1455.

Ayrıca: hata diyalogu kapatılınca açık proje kayboluyor (0.8 sn launch projesine dönüyor) — ayrı UX hatası.

---

## 8. Kısa kontrol listesi

- [ ] `git status` temiz
- [ ] `qa/video-fixes` branch'i ve 5 commit yerinde
- [ ] `docs/MORPH_VIDEO_EDITOR_QA_RAPORU.md` repoda
- [ ] `public/fonts/*.woff2` repoda (16 dosya)
- [ ] Kanıt görselleri/test betikleri push edilmedi
- [ ] `git push -u origin qa/video-fixes`
- [ ] PR: `main` ← `qa/video-fixes`
- [ ] Push sonrası Kare Yakala hatası için issue aç (rapordaki §5 metniyle)
