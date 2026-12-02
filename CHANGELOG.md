# Sürüm Geçmişi

## [1.3.19] — Beta
- **Üst Çubuk Dikey & Yatay Birebir Boyut Eşitlemesi (`App.tsx`):**
  - Yatay modda Morph logosunu ve Ayarlar dişlisini küçülten tüm `max-height: 500px` kısıtlamaları kaldırıldı; üst çubuk yüksekliği her iki yönde sabit `56px` (`h-14`) yapılarak hem birebir aynı boyut korundu hem de Ayarlar dişlisinin alt çizgiye taşması tamamen önlendi.
- **Kitaplık Klasör Simgeleri — 318 Simge Paketi & Sosyal Medya Simgeleri (`libraryFolderIcons.tsx`, `LibraryScreen.tsx`):**
  - Klasör simge seçiciye YouTube, Instagram, TikTok, X, WhatsApp, Telegram, Discord, Spotify, Twitch, Reddit, LinkedIn, GitHub, Pinterest, Snapchat, Facebook, Threads, SoundCloud ve Vimeo dahil **318 simge** (tam 6'nın katı — 53×6 satır) eklendi.

## [1.3.17] — Beta
- **Tüm Kaydırma Çubuklarının Kesin Olarak Kaldırılması (`index.css`, `scripts/prepare-android.mjs`):**
  - Masaüstü (`min-width: 1024px`) ve `.morph-nle-scroll` sınıflarında kalan tüm görünür CSS kaydırma çubuğu kuralları kaldırılarak her ekranda (Ana Ekran, Ayarlar, Kitaplık, Modallar, Video Editör) kaydırma çizgisi tamamen gizlendi.
  - Android APK'da CSS'ten bağımsız olarak görünen yerel WebView kaydırma çizgisi için `MainActivity.java` içine `setVerticalScrollBarEnabled(false)`, `setHorizontalScrollBarEnabled(false)` ve `OVER_SCROLL_NEVER` eklendi.

## [1.3.15] — Beta
- **Arayüz Düzeltmeleri & Yerel Uygulama Hissi (`index.css`, `App.tsx`, `StudioScreen.tsx`, `LibraryScreen.tsx`):**
  - Ana ekran, ayarlar ve tüm listelerde kenarda çıkan tarayıcı kaydırma çubukları küresel olarak gizlendi; uygulama arayüzündeki başlık/buton metinlerinin yanlışlıkla seçilip kopyalanması engellendi (giriş kutuları ve kod blokları seçilebilir kaldı).
  - Yatay modda (`max-height: 500px`) üst çizgiye taşan Ayarlar dişlisi düğmesi kompakt boyuta çekilerek hizalandı; ana ekran başlık ve kart tipografisi daha dengeli oranlara indirildi.
  - Kitaplık klasör simgesi değiştirme basılı tutma süresi `3 sn` yerine `0.85 sn` (1 sn hissi) yapıldı, parmak kayma toleransı artırıldı ve dokunmatik iptal hatası giderildi.
- **Video Editör — Canlı Kare Önizleme Penceresi, Çift Aktar Temizliği & Profesyonel Kurgu Araçları (`MultiTrackTimeline.tsx`, `StudioDock.tsx`, `VideoEditor.tsx`, `AutoCaptionPanel.tsx`, `autoCaptionEngine.ts`, `videoTimelineEngine.ts`):**
  - Zaman cetveli veya oynatma kafası sürüklenirken parmağın üzerinde canlı kare önizleme penceresi (zaman kodu ile) açılıyor; alt çubuktaki tekrar eden `Aktar` düğmesi kaldırılarak yalnızca üst başlıktaki `Dışa Aktar` bırakıldı.
  - `.VTT` (WebVTT) altyazı dışa aktarımı, Slip & Roll trim kontrolleri, tıklanabilir görsel işlem geçmişi (History Stack), 3-yönlü ton dengesi (Gölge / Orta / Parlak), PNG kare dizisi (`.ZIP`) dışa aktarımı, tam sayı tick zaman yardımcıları ve Dışa Aktarım Ön Denetimi (Preflight Check) eklendi.
- **Ses Stüdyosu — 16-bit TPDF Dither & Otomatik Denge (`audioProOps.ts`, `AudioProStudio.tsx`):**
  - 16-bit PCM dışa aktarım için TPDF Dither ve pürüzsüz RMS tabanlı Auto-Ducking denge zarfı eklendi.
- **PDF & Belge Stüdyosu — Alan Denetçisi, AcroForm Doldurucu, Sarı Vurgu & Markdown→PDF (`pdfProExtras.ts`, `PdfAndArchiveProModal.tsx`, `DocumentViewerModal.tsx`):**
  - PDF Alan Denetçisi (boyut, sayfa başı KB, form/yer imi sayısı), AcroForm form alanlarını doldurup düzleştirme (Flatten), siyah sansür yanında sarı fosforlu vurgulama (Highlight) ve Markdown/TXT dosyalarını seçilebilir PDF olarak dışa aktarma eklendi.
- **Fotoğraf Stüdyosu — Pro Geliştir Sekmesi (`ImageDevelopPanel.tsx`, `ImageProStudioModal.tsx`):**
  - Tıkla-nötrle Beyaz Dengesi damlalığı, Leke Temizleme (Spot Healing) fırçası, canlı RGB Histogram + pozlama kırpılma uyarısı, Ufuk düzeltme (`-15°..+15°`), doğal vinyet ve düzenleme tarifini kopyala/yapıştır eklendi.

## [1.3.13] — Beta
- **Video Editör Zaman Çizelgesi — Keskin Yüksek Çözünürlüklü Film Şeridi Kareleri (`filmstripEngine.ts`, `MultiTrackTimeline.tsx`, `VideoEditor.tsx`):**
  - Zaman çizelgesindeki bulanık video kareleri giderildi: kare tuval çözünürlüğü ekran piksel yoğunluğuna (`devicePixelRatio`) göre `144–160 px` yüksekliğe (en fazla `280 px` genişlik) yükseltildi, yüksek kaliteli yumuşatma (`imageSmoothingQuality: 'high'`) ve `0.82` WebP/JPEG sıkıştırmaya geçildi.
  - Dikey (9:16) ve geniş (21:9) videolarda esneme olmaması için merkezden oran koruyucu kırpma (center-cover crop) eklendi; `seeked` sonrası `requestVideoFrameCallback` beklenerek erken/ara kare yakalanması önlendi ve yedek karedeki `blur-[1px]` kaldırıldı.
- **Video Editör Mat Stüdyo Tasarımı & Bağlamsal Alt Araç Çubuğu (`StudioHeader.tsx`, `PreviewMonitor.tsx`, `MultiTrackTimeline.tsx`, `StudioDock.tsx`, `VideoEditor.tsx`):**
  - Üst başlık, oynatma çubuğu, zaman çizelgesi ve alt dock tek tutarlı mat koyu yüzeye (`#09090B` / `#0E0E11`) ve keskin `1px` ayırıcılara geçirildi; oynatma çubuğuna çerçeveli monospace zaman kodu, zaman çizelgesine yüksek kontrastlı oynatma iğnesi ve keskin klip sınırları eklendi.
  - Mobil üst başlıkta ikincil `Projeler & .morph` erişimi `⋯` menüsüne alınarak başlık + Kaydet + Dışa Aktar düzeni ferahlatıldı.
  - Alt araç çubuğunda pasif ikonlar tek nötr tona, yalnızca aktif sekme ana vurgu rengine geçirildi; ikon altlarına okunaklı kısa etiketler ve bir klip seçildiğinde doğrudan açılan bağlamsal hızlı aksiyon şeridi (`Böl`, `Kırp`, `Hız`, `Ses`, `Renk`, `Sil`) eklendi.
- **Ayarlar — Dinamik `Morph Core` Sürüm Etiketi (`SettingsScreen.tsx`):**
  - Motor & Modül Durumu tablosundaki `Morph Core` sürüm etiketi sabit metin yerine dinamik `APP_VERSION` değerine bağlandı.

## [1.3.11] — Beta
- **Ses Pro Stüdyosu — Gerçek LUFS Ölçer, Platform Ses Seviyesi Ön Ayarları & Kayıpsız FLAC Dışa Aktarım (`AudioProStudio.tsx`, `audioProOps.ts`, `ffmpegOps.ts`):**
  - Ses parçalarının tahmini entegre ses yüksekliğini (`LUFS`) anlık hesaplayan `estimateIntegratedLufs` ölçeri ve tek dokunuşla hedef ses seviyesi ön ayarları (`Tepe -1 dB`, `YouTube -14 LUFS`, `Podcast -16 LUFS`, `Yayın -12 LUFS`) eklendi.
  - Dışa aktarım seçeneklerine kayıpsız **`FLAC`** biçimi eklendi.
- **PDF Stüdyosu — Kayıtlı İmza Ön Ayarları (`PdfAndArchiveProModal.tsx`):**
  - Çizilen el yazısı imzalar artık cihaza kaydedilebiliyor (en fazla 4 imza) ve sonraki PDF belgelerine tek dokunuşla uygulanıp gerektiğinde silinebiliyor.
- **Video Editör & Proje Şeması İyileştirmeleri (`StudioHeader.tsx`, `projectStorage.ts`):**
  - Video Editör üst çubuğu mat `#09090B` zemin ve ince kenar çizgisiyle daha keskin ve sade bir stüdyo görünümüne kavuşturuldu.
  - `.morph` proje paketi manifesti geriye dönük uyumlu `schemaVersion: 2` sürümüne yükseltildi.
- **Motor & Modül Durum Listesi ve Otomatik Çeviri Denetimi (`SettingsScreen.tsx`, `scripts/check-i18n.mjs`, `package.json`):**
  - Ayarlar → İndirme Motorları bölümüne `Morph Core`, `HLS Native`, `yt-dlp`, `NewPipe`, `FFmpeg WASM` ve `PDF Motoru` için tek satırlı canlı durum tablosu eklendi.
  - TR ↔ EN çeviri anahtar eşitliğini doğrulayan `npm run check:i18n` (`scripts/check-i18n.mjs`) aracı eklendi.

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
