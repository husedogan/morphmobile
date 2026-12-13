<p align="center">
  <img src="public/morph-icon-1024.png" width="144" height="144" alt="Morph" />
</p>

# Morph

**English** · [Türkçe](README.tr.md)

[![Morph Version](https://img.shields.io/badge/Morph-1.3.79--beta-42C9D9?style=flat-square)](https://github.com/husedogan/morph/releases)
[![Web & PWA (Vercel)](https://img.shields.io/badge/Web_%26_PWA-morphmobile.vercel.app-FF3B6B?style=flat-square)](https://morphmobile.vercel.app)
[![Android APK](https://img.shields.io/github/v/release/husedogan/morph?label=APK%20Release&color=42C9D9&style=flat-square)](https://github.com/husedogan/morph/releases)

**Morph** is a fast, local-first mobile & web studio for converting, editing, and organizing videos, audio, images, PDFs, archives, and documents directly on your device without altering original files.

## Download & Install (Android APK & Web PWA)

### 1. Android APK (Direct Install)
- **GitHub Releases:** Download and install the latest signed `Morph-v*.apk` from [`husedogan/morph/releases`](https://github.com/husedogan/morph/releases).
- **In-App Updates:** Open **Settings → System** to check for new versions and download the latest APK directly inside the app.

### 2. Web & PWA (Vercel — No Install Required & Offline Ready)
- **Live URL:** **[https://morphmobile.vercel.app](https://morphmobile.vercel.app)**
- Morph is a full **Progressive Web App (PWA)** — run it directly in your browser or install it to your home screen for offline use:
  - **Android (Chrome / Edge / Brave):** Tap **"Install App"** inside Morph or choose **"Install app / Add to Home screen"** from the browser menu.
  - **iPhone & iPad (iOS Safari):** Open `morphmobile.vercel.app`, tap **Share**, and choose **"Add to Home Screen"**.
  - **Desktop (Windows / macOS / Linux):** Click the **Install App** icon on the right side of the Chrome/Edge address bar.

## Key Features

### Multi-Track Video Editor (On-Device)
- **True Timeline Editing:** Multi-track (`V1`–`V5` filmstrip + `A1` waveform + `T1` text/captions) editor with real frame-accurate split/trim (`Böl / Sol Kes / Sağ Kes`), linked audio-video trimming, and locked cut boundaries so trimmed scenes never creep back.
- **Smooth Timeline Zoom (25%–800%) & Adaptive Time Ruler:** Drag video clip side handles, pinch with two fingers, or use `[-]` / `[+]` to smoothly zoom from `0.25×` to `8×` without altering clip duration. The top time ruler stays full-width and sticky while adapting precision across `HH:MM:SS`, `MM:SS`, centiseconds, and milliseconds (`MM:SS.mmm`).
- **Offline Fonts, WYSIWYG Captions & Export:** 16 bundled offline `.woff2` caption fonts, crop dim overlay, speed (`0.5×–2×`), reverse, boomerang, loop, color grading, audio mixer, MP3 extraction, lightweight 1080×1920 frame snapshot with canvas fallback, and built-in FFmpeg export (`MP4 / MOV / WEBM / MKV / GIF`).

### Link Downloader, Stream Sniffer & Parallel Accelerator
- **Smart Detection & Error Advisor:** Automatically identifies platforms and media formats on paste, offers a clean bottom quality picker, and suggests fallback engines on failure across Built-in Morph, NewPipe Extractor, local `yt-dlp`, and Cobalt.
- **Stream Sniffer (Web & Android APK):** Two-level `<iframe>` scanning, CORS-free native Android fetching (`CapacitorHttp`), in-app ad/pop-up-shielded capture browser (`WebView + JS-Spy`), HLS (`.m3u8`) → single MP4/MP3 muxing, and size/resolution probing.
- **Parallel HTTP Range Downloader (`2×–8×`) & Resume:** Accelerates direct & cloud links (**Pixeldrain, Gofile, MediaFire, Yandex Disk, Buzzheavier**) with `.morphpart` resumable disk downloads and concurrent queues (`1×/2×/3×`).

### Audio Studio, Image Studio, PDF & Archives
- **Audio Studio:** Waveform trim, **10-band EQ**, presets, normalize, dynamic compressor, silence trim, ID3v2.3 tags, voice recorder, and 5 Web Audio DSP effects (**Warm Tape**, **Lo-Fi**, **Subtle Echo**, **Noise Reduction Lite**, **Vocal Enhancer**) exporting to WAV/MP3/M4A/OGG.
- **Image Studio:** Before/after compare, target-KB smart compression, background removal, EXIF strip, touch crop, filters, watermark, document scan, censor, collage, social presets, ID photo grid, and animated GIF creator (`JPG / PNG / WEBP / AVIF / GIF / ICO / SVG`).
- **PDF, Archive Explorer & Pipelines:** Visual PDF page organizer, digital signature & redaction, smart ZIP preview/extract/append, document conversions (`DOCX / XLSX / PPTX / HTML / CSV / JSON / TXT`), and one-tap chained automation pipelines.

### Customizable UI, Simple Mode & Clean Telemetry
- **Simple Mode & Quick Wheel:** Toggle **Settings → Appearance → Simple Mode** for a minimal 2-tab workspace, or customize the radial Quick Wheel (12 outer shapes, 12 inner icons, 6 pop-up styles, and pagination-free Dual-Arc Fan launcher).
- **Clean Progress & Collapsible Technical Telemetry:** Unified metrics summary (Speed, Data Size, Elapsed, Remaining) with a clean stage stepper; admin-unlocked Technical Details (engine, stage code, HTTP status, logs) live inside an optional collapsible drawer.

## What's New in `v1.3.79` (Beta)

- **60fps Stutter-Free Playback (P0):** Driven live clip animations directly via `requestAnimationFrame` + imperative `animStageRef` (zero per-frame React `setState`), throttled special-clock playhead state (~18 Hz), memoized `MultiTrackTimeline` & `ClipAnimationFxPanel`, paused inactive mirror/blur aux videos, and throttled Chroma Key canvas processing.
- **CapCut-Style Persistent Bottom Bar & Draggable Glass Sheets (P1):** Added a safe-area-aware persistent 12-tool bottom bar (`Düzenle`, `Böl`, `Animasyon`, `Efektler`, `Metin`, `Ses`, `Renk`, `Tuval`, `Kapak`, `Ayıkla`, `Filigran`, `Ayarlar`) with 2-detent (`peek`/`half`) draggable dark glass sheets while keeping the timeline visible above and preserving the `ArmadilloReelDock` quick wheel.
- **Stackable Timeline FX Track (`TimelineFxClip`, P2):** Effects are now addable, movable, trimmable, stackable timeline clips on a dedicated purple FX lane with per-clip intensity/duplicate/delete controls (`FxClipSettingsSheet`), automatic legacy `vfx.visualFx` migration, and synchronized FFmpeg export windows (`between(t,s,e)`).
- **Massive CapCut-Class Animation, Effect & Text Catalogs (P3–P6):** Expanded to **56 In / 55 Out / 53 Combo** clip animations (with non-uniform `scaleX/Y`, `skewX`, 3D `rotateX/Y`, `clipPathInset`, `blindSlats`, and split/domino/cube/checker templates), **89 Video Effects** across 28 categories (with animated CSS + FFmpeg overlays), and **32 In / 21 Out / 15 Loop** Text & Sticker animations with stepped PNG export.

## Development Commands

> **Note (Node.js & Windows):** **Node.js ≥ 22** is recommended for Vite 8 + Rolldown. On Windows, if `npm run build` reports a missing native binary, run `npm install --no-save @rolldown/binding-win32-x64-msvc` and re-run `npm install`.

```bash
npm install
npm run dev                              # Local dev server (http://localhost:3000)
npm run lint                             # TypeScript check (tsc --noEmit)
npm run build                            # Production build (dist/)
npm run check:version                    # Verify version sync across all files
node scripts/prepare-android.mjs --check # Verify Android plugin/manifest setup
npm run android:sync                     # Build web + sync Android Capacitor icons/version
```
