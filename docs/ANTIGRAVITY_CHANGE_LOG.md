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
