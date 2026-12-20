import React, {useMemo, useState} from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  HelpCircle,
  Search,
  ShieldAlert,
} from 'lucide-react';
import {Lang} from '../data/i18n';
import {MorphTabBar, MorphTabItem} from './MorphTabBar';

export interface SystemGuideFaqPanelProps {
  lang: Lang;
}

type GuideSectionTab = 'can_do' | 'limits' | 'faq';

interface CapabilityGroup {
  titleTr: string;
  titleEn: string;
  itemsTr: string[];
  itemsEn: string[];
}

interface LimitItem {
  titleTr: string;
  titleEn: string;
  descTr: string;
  descEn: string;
}

interface FaqItem {
  id: string;
  qTr: string;
  qEn: string;
  aTr: string;
  aEn: string;
}

const CAPABILITY_GROUPS: ReadonlyArray<CapabilityGroup> = [
  {
    titleTr: 'Video Stüdyo & Kurgu',
    titleEn: 'Video Studio & Editing',
    itemsTr: [
      'Çok kanallı zaman çizelgesi, kesme, hız eğrisi, renk & efektler, filigran ve geçişler.',
      '12 kinetik altyazı (.ASS/.SRT), 10 telifsiz ses efekti (SFX), vuruş (beat) kesim analizi ve otomatik ses ducking.',
      'Ses dalgasıyla 2–3 kameralı Multicam eşitleme ve yerel 2D nesne hareket takibi (yapay zekasız).',
      '4K’ya kadar dışa aktarım, donanım hızlandırma / bellek riski ön uyarısı ve Ken Burns slayt planlayıcı.',
    ],
    itemsEn: [
      'Multi-track timeline, trim, speed ramp, color & FX, watermark, and transitions.',
      '12 kinetic caption styles (.ASS/.SRT), 10 royalty-free procedural SFX, beat-cut analysis, and auto ducking.',
      'Audio-correlation 2–3 camera Multicam sync and local 2D ROI motion tracking (AI-free).',
      'Up to 4K export with memory-risk pre-checks, plus Ken Burns slideshow planner.',
    ],
  },
  {
    titleTr: 'Görsel & Fotoğraf Stüdyosu',
    titleEn: 'Image & Photo Studio',
    itemsTr: [
      'RAW/HEIC/AVIF/WebP/PNG/JPG dönüşümü, hedef KB sıkıştırma, toplu işleme ve EXIF/GPS temizleme.',
      'HSL renk karıştırıcı, RGB ton eğrileri, renk sıçraması (Color Splash), 8-bit/Retro piksel ve 3D LUT (.cube) desteği.',
      'Kolaj, vesikalık ızgara, belge tarayıcı, DPI ayarı, ikon paketi ve şeffaf arka plan temizleme.',
    ],
    itemsEn: [
      'RAW/HEIC/AVIF/WebP/PNG/JPG conversion, target-KB compression, batch processing, and EXIF/GPS stripping.',
      'HSL mixer, RGB tone curves, Color Splash, retro pixelation, and 3D LUT (.cube) grading.',
      'Collage, passport grid, document scanner, DPI conversion, icon pack, and background removal.',
    ],
  },
  {
    titleTr: 'PDF, Ofis Belgeleri & Arşivler',
    titleEn: 'PDF, Office Documents & Archives',
    itemsTr: [
      'PDF birleştirme, bölme, sayfa sıralama/döndürme, sıkıştırma, filigran, sansürleme ve OCR metin tanıma.',
      'Bates numaralandırma, kenar kırpma, üstveri düzenleme, ek dosya/görsel çıkarma, metin farkı ve kitapçık (Booklet).',
      'PKCS#12 (.p12/.pfx) sertifikasıyla gerçek kriptografik PKCS#7 PDF imzalama ve PDF/A-2b üstverisi.',
      'DOCX, XLSX, PPTX, ODT, EPUB, Markdown ve metin dosyalarını önizleme / dönüştürme.',
      'ZIP, RAR (RAR4/RAR5) ve 7z arşivlerini güvenli açma, önizleme; ZIP ve .7z olarak paketleme.',
    ],
    itemsEn: [
      'PDF merge, split, reorder/rotate, optimize, watermark, redaction, and local OCR text extraction.',
      'Bates numbering, margin crop, metadata editor, attachment/image extraction, text diff, and booklet imposition.',
      'Cryptographic PKCS#7 PDF signing with .p12/.pfx certificates plus PDF/A-2b XMP metadata.',
      'Preview & convert DOCX, XLSX, PPTX, ODT, EPUB, Markdown, and plain text documents.',
      'Safely browse & extract ZIP, RAR (RAR4/RAR5), and 7z archives; repack as ZIP or .7z.',
    ],
  },
  {
    titleTr: 'Ses Stüdyosu, İndirici & Araçlar',
    titleEn: 'Audio Studio, Downloader & Utilities',
    itemsTr: [
      'Kesme, gürültü azaltma, 3-bant EQ, kompresör, normalizasyon (LUFS), BPM/ton tespiti ve WAV/MP3/M4A/OGG/FLAC dışa aktarım.',
      'Çok motorlu link indirici, tarayıcı medya yakalayıcı (Sniffer), kuyruk yönetimi, zamanlayıcı ve SponsorBlock.',
      'AES-256-GCM yerel dosya şifreleme/çözme, SHA-256 doğrulama, QR/Barkod stüdyosu ve otomasyon tarifleri.',
    ],
    itemsEn: [
      'Trim, noise reduction, 3-band EQ, compressor, LUFS normalize, BPM/key detection, and WAV/MP3/M4A/OGG/FLAC export.',
      'Multi-engine link downloader, built-in media sniffer, queue manager, scheduler, and SponsorBlock.',
      'Local AES-256-GCM file encryption/decryption, SHA-256 checksums, QR/Barcode studio, and automation recipes.',
    ],
  },
];

const LIMIT_ITEMS: ReadonlyArray<LimitItem> = [
  {
    titleTr: 'Bulut Hesabı veya Sunucu Depolaması Yoktur',
    titleEn: 'No Cloud Accounts or Server Storage',
    descTr:
      'Morph tamamen cihaz içi (local-first) çalışır. Dosyaların, projelerin ve şifrelerin hiçbir harici sunucuya yüklenmez; cihaz değiştirirken JSON yedeği veya dışa aktarım kullanmalısın.',
    descEn:
      'Morph is 100% local-first. Your files, projects, and passwords are never uploaded to a cloud server; use JSON backup when moving devices.',
  },
  {
    titleTr: 'DRM Korumalı Yayınlar İndirilemez',
    titleEn: 'No DRM Bypass',
    descTr:
      'Widevine / FairPlay gibi DRM korumalı ücretli yayın platformlarından (ör. Netflix, Disney+) içerik çözme veya indirme yapmaz.',
    descEn:
      'Morph does not bypass DRM (Widevine/FairPlay) on protected subscription streaming platforms.',
  },
  {
    titleTr: 'RAR Arşivleri Salt-Okunurdur',
    titleEn: 'RAR Archives Are Extract-Only',
    descTr:
      'RAR sıkıştırma algoritması tescilli olduğu için .rar dosyaları açılıp çıkarılabilir ama doğrudan .rar üretilmez; düzenlediğin arşivi ZIP veya .7z olarak kaydedebilirsin.',
    descEn:
      'Because RAR compression is proprietary, .rar archives can be browsed and extracted, while edits export as ZIP or .7z.',
  },
  {
    titleTr: 'Tarayıcı / WASM Bellek Sınırı (4K Uzun Videolar)',
    titleEn: 'Browser / WASM Memory Limit (Long 4K Videos)',
    descTr:
      '4K dışa aktarım engellenmez; ancak web tarayıcılar tek sekmede genellikle ~2–4 GB RAM sınırına sahiptir. Uzun 4K 60fps projelerde mobil cihazda Android donanım kodlayıcı veya 1080p önerilir.',
    descEn:
      '4K export is allowed, but browsers cap per-tab WASM memory (~2–4 GB). For long 4K 60fps edits, native hardware encoding or 1080p is more reliable.',
  },
  {
    titleTr: 'İsteğe Bağlı Yerel AI Modelleri Varsayılan Kapalıdır',
    titleEn: 'Optional Local AI Models Are Off by Default',
    descTr:
      'Uygulama boyutunu şişirmemek için hiçbir yapay zeka ağırlığı gömülü gelmez. İsteyen kullanıcı Ayarlar → Diğer bölümünden Yerel AI Yöneticisini açıp yalnızca ihtiyaç duyduğu modeli indirebilir.',
    descEn:
      'No AI weights are bundled by default (0 MB). You can opt in via Settings → Other to download or import only the local models you want.',
  },
  {
    titleTr: 'Test .p12 Sertifikası Resmi E-İmza Yerine Geçmez',
    titleEn: 'Self-Signed .p12 Is Not a Government e-Signature',
    descTr:
      'Kendi yetkili kurum .p12/.pfx sertifikanla gerçek kriptografik imza atabilirsin; ancak uygulama içinden üretilen test sertifikası kişisel/deneme amaçlıdır ve harici doğrulayıcılarda güvenilmez görünür.',
    descEn:
      'You can sign with your own CA-issued .p12/.pfx certificate; built-in self-signed test certs are for personal/testing use and are not trusted by external CAs.',
  },
];

const FAQ_ITEMS: ReadonlyArray<FaqItem> = [
  {
    id: 'offline',
    qTr: 'Morph internetsiz (çevrimdışı) çalışır mı?',
    qEn: 'Does Morph work completely offline?',
    aTr: 'Evet. Link İndirici ve isteğe bağlı model/güncelleme indirmeleri dışındaki tüm fotoğraf, video, ses, PDF, arşiv, şifreleme ve QR araçları tamamen cihazında çevrimdışı çalışır.',
    aEn: 'Yes. Every photo, video, audio, PDF, archive, encryption, and QR tool runs 100% locally offline (only Link Downloader and optional updates/models need network).',
  },
  {
    id: '4k-video',
    qTr: '4K video dışa aktarabilir miyim?',
    qEn: 'Can I export 4K video?',
    aTr: 'Evet, 4K dışa aktarım tamamen açıktır. Uygulama yalnızca tarayıcı/WASM bellek sınırına yaklaşan uzun 4K projelerde çökme riskine karşı ön uyarı gösterir; yine de devam edebilirsin.',
    aEn: 'Yes, 4K export is supported. Morph only displays a pre-export memory warning on long 4K WASM renders so you are not surprised by browser RAM limits.',
  },
  {
    id: 'privacy-exif',
    qTr: 'Fotoğraflarımdaki konum (GPS) ve kamera bilgileri temizleniyor mu?',
    qEn: 'Can Morph automatically strip GPS/EXIF metadata?',
    aTr: 'Ayarlar → Deneysel → Hızlı Araç & Gizlilik Varsayılanları altından "Çıktıda EXIF/GPS Temizle" seçeneğini açtığında tüm görsel çıktılarından konum ve kamera üstverisi otomatik temizlenir.',
    aEn: 'Yes. Enable "Auto-Strip EXIF/GPS" under Settings → Experimental → Quick Tool & Privacy Defaults to automatically strip location and camera metadata from exports.',
  },
  {
    id: 'rar-7z',
    qTr: 'RAR ve 7z arşivleri uygulama boyutunu büyütüyor mu?',
    qEn: 'Do RAR and 7z archive engines bloat the initial app load?',
    aTr: 'Hayır. RAR ve 7z motorları yalnızca gerçekten bir .rar veya .7z dosyası açtığında tembel (lazy) olarak yüklenir ve zip-slip yol güvenliği kontrolünden geçirilir.',
    aEn: 'No. Both RAR and 7z WASM engines load strictly on demand only when you open a .rar or .7z archive, with full zip-slip path traversal protection.',
  },
  {
    id: 'pdf-sign',
    qTr: 'PDF dijital imzalama parolam veya sertifikam kaydediliyor mu?',
    qEn: 'Is my .p12 certificate or password ever saved?',
    aTr: 'Kesinlikle hayır. Sertifika ve parolan yalnızca o anki tarayıcı belleğinde (RAM) kullanılır; pencere kapatıldığında bellekten tamamen silinir.',
    aEn: 'Never. Your certificate and passphrase stay strictly in volatile RAM for the active signing operation and are discarded when closed.',
  },
  {
    id: 'multicam-track',
    qTr: 'Multicam eşitleme ve hareket takibi internet veya AI kullanır mı?',
    qEn: 'Do Multicam Sync and Motion Tracking need AI or internet?',
    aTr: 'Hayır. Multicam, ses dalgası çapraz korelasyonu ile; hareket takibi ise kareler arası yerel blok eşleme algoritmasıyla sıfır harici bağımlılıkla cihazda çalışır.',
    aEn: 'No. Multicam uses local audio cross-correlation and Motion Tracking uses local grayscale block-matching with zero AI or network calls.',
  },
  {
    id: 'backup-reset',
    qTr: 'Ayarları sıfırlarsam kitaplıktaki dosyalarım silinir mi?',
    qEn: 'Does resetting settings delete my Library files or projects?',
    aTr: 'Hayır. "Ayarları Sıfırla" yalnızca görünüm ve tercih ayarlarını varsayılana döndürür; kitaplıktaki çıktılar ve video projelerin korunur.',
    aEn: 'No. Resetting settings only restores UI preferences; your saved Library outputs and video projects remain untouched.',
  },
  {
    id: 'local-ai',
    qTr: 'İsteğe bağlı Yerel AI modelleri nasıl açılır ve silinir?',
    qEn: 'How do I enable or remove Optional Local AI models?',
    aTr: 'Ayarlar → Deneysel → Diğer bölümünden "15 · İsteğe Bağlı Yerel AI Modelleri" anahtarını açabilir, Sistem sekmesinden istediğin modeli indirebilir veya tek tıkla silip alanı geri alabilirsin.',
    aEn: 'Enable slot "15 · Optional Local AI Models" in Settings → Experimental → Other, then download, import local .onnx files, or delete cached models anytime in Settings → System.',
  },
  {
    id: 'storage-clean',
    qTr: 'Uygulama çok yer kaplarsa nasıl temizlerim?',
    qEn: 'How can I free up storage if the app grows large?',
    aTr: 'Sistem sekmesindeki Depolama & Önbellek bölümünden önbelleği temizleyebilir veya Hızlı Varsayılanlar altından "Kitaplık Oto Temizle" (7/14/30 gün) kuralı tanımlayabilirsin.',
    aEn: 'Clear caches in Settings → System → Storage & Cache, or set a "Library Auto-Clean" retention window (7/14/30 days) under Quick Defaults.',
  },
  {
    id: 'json-backup',
    qTr: 'Tema, çark düzeni ve otomasyon tariflerimi nasıl yedeklerim?',
    qEn: 'How do I back up my theme, wheel layout, and recipes?',
    aTr: 'Ayarlar → Sistem → "Ayarlar & Tarifler Yedeği" kartındaki indir ikonuna basarak tek bir JSON dosyası alabilir, yükle ikonuyla başka cihazda geri yükleyebilirsin.',
    aEn: 'Tap the Export icon on the "Settings & Recipes Backup" card in Settings → System to save a single JSON file, and Import to restore it anytime.',
  },
];

export const SystemGuideFaqPanel: React.FC<SystemGuideFaqPanelProps> = ({lang}) => {
  const isTr = lang === 'tr';
  const [activeTab, setActiveTab] = useState<GuideSectionTab>('can_do');
  const [faqQuery, setFaqQuery] = useState('');
  const [openFaqId, setOpenFaqId] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);

  const filteredFaqs = useMemo(() => {
    const q = faqQuery.trim().toLowerCase();
    if (!q) return FAQ_ITEMS;
    return FAQ_ITEMS.filter((item) => {
      const text = `${item.qTr} ${item.aTr} ${item.qEn} ${item.aEn}`.toLowerCase();
      return text.includes(q);
    });
  }, [faqQuery]);

  const tabs: ReadonlyArray<MorphTabItem<GuideSectionTab>> = [
    {id: 'can_do', Icon: CheckCircle2, label: isTr ? 'Neler Yapar?' : 'Capabilities'},
    {id: 'limits', Icon: ShieldAlert, label: isTr ? 'Neler Yapmaz?' : 'Limits'},
    {id: 'faq', Icon: HelpCircle, label: isTr ? 'Sık Sorulanlar' : 'FAQ'},
  ];

  return (
    <section
      data-setting-id="system-guide-faq"
      className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-3.5 sm:p-5 space-y-3"
    >
      <div className="flex items-center gap-2.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--accent)]">
          <BookOpen className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-[14px] sm:text-base font-bold leading-tight text-[var(--ink)]">
            {isTr ? 'Uygulama Rehberi & Sık Sorulan Sorular' : 'App Guide & Frequently Asked Questions'}
          </h2>
          <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">
            {isTr
              ? 'Morph neler yapabilir, sınırları nelerdir ve en sık sorulan soruların yanıtları.'
              : 'What Morph can do, honest local-first boundaries, and quick answers.'}
          </p>
        </div>
      </div>

      <MorphTabBar<GuideSectionTab>
        items={tabs}
        activeId={activeTab}
        onChange={setActiveTab}
        ariaLabel={isTr ? 'Uygulama rehberi sekmeleri' : 'App guide tabs'}
        dense
      />

      {activeTab === 'can_do' && (
        <div className="space-y-2">
          {CAPABILITY_GROUPS.map((group) => (
            <div
              key={group.titleEn}
              className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3 space-y-1.5"
            >
              <p className="text-xs font-extrabold text-[var(--ink)]">
                {isTr ? group.titleTr : group.titleEn}
              </p>
              <ul className="space-y-1">
                {(isTr ? group.itemsTr : group.itemsEn).map((line, idx) => (
                  <li key={idx} className="flex items-start gap-1.5 text-[11px] leading-relaxed text-[var(--muted)]">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'limits' && (
        <div className="space-y-2">
          {LIMIT_ITEMS.map((item) => (
            <div
              key={item.titleEn}
              className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3 space-y-1"
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink)]">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                <span>{isTr ? item.titleTr : item.titleEn}</span>
              </div>
              <p className="text-[11px] leading-relaxed text-[var(--muted)]">
                {isTr ? item.descTr : item.descEn}
              </p>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'faq' && (
        <div className="space-y-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
            <input
              type="text"
              value={faqQuery}
              onChange={(e) => setFaqQuery(e.target.value)}
              placeholder={isTr ? 'SSS içinde ara (ör. 4K, RAR, EXIF, imza)...' : 'Search FAQ (e.g. 4K, RAR, EXIF, sign)...'}
              className="h-9 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] pl-8 pr-3 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div className="divide-y divide-[var(--line)]/60 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
            {filteredFaqs.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-[var(--muted)]">
                {isTr ? 'Aramanla eşleşen soru bulunamadı.' : 'No matching questions found.'}
              </p>
            ) : (
              filteredFaqs.map((item) => {
                const isOpen = openFaqId === item.id;
                return (
                  <div key={item.id}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqId(isOpen ? null : item.id)}
                      className="flex min-h-[42px] w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-xs font-bold text-[var(--ink)] hover:bg-[var(--surface)]/50"
                    >
                      <span className="leading-snug">{isTr ? item.qTr : item.qEn}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-[var(--muted)] transition-transform ${
                          isOpen ? 'rotate-180 text-[var(--accent-text)]' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="border-t border-[var(--line)]/40 bg-[var(--surface)]/45 px-3 py-2.5 text-[11px] leading-relaxed text-[var(--muted)]">
                        {isTr ? item.aTr : item.aEn}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </section>
  );
};

export default SystemGuideFaqPanel;
