import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertCircle,
  BookOpen,
  ChevronDown,
  ChevronRight,
  HelpCircle,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {Lang} from '../data/i18n';
import {MorphTabBar, MorphTabItem} from './MorphTabBar';
import {useModalFocusTrap} from '../utils/focusTrap';

export interface SystemGuideFaqPanelProps {
  lang: Lang;
}

type GuideTab = 'features' | 'limits' | 'faq';

interface FeatureGroup {
  id: string;
  titleTr: string;
  titleEn: string;
  itemsTr: string[];
  itemsEn: string[];
}

interface LimitRow {
  id: string;
  titleTr: string;
  titleEn: string;
  detailTr: string;
  detailEn: string;
}

interface FaqRow {
  id: string;
  qTr: string;
  qEn: string;
  aTr: string;
  aEn: string;
}

const FEATURE_GROUPS: FeatureGroup[] = [
  {
    id: 'media',
    titleTr: 'Video ve Ses',
    titleEn: 'Video & Audio',
    itemsTr: [
      'Çok katmanlı video kurgu: kesme, kırpma, hız, filtre ve yazı ekleme',
      'Ses stüdyosu: kesme, birleştirme, temizleme ve ses seviyesi dengeleme',
      'Hareketli altyazı stilleri, ses efektleri ve ritim yakalama araçları',
      'Farklı kameraların seslerini hizalama ve basit nesne takibi',
    ],
    itemsEn: [
      'Multi-track video editor: cut, crop, speed, filters, and text overlays',
      'Audio studio: trim, join, cleanup, and loudness leveling',
      'Animated caption styles, sound effects, and beat-marking helpers',
      'Multi-camera audio alignment and basic object tracking',
    ],
  },
  {
    id: 'image',
    titleTr: 'Fotoğraf ve Tasarım',
    titleEn: 'Photo & Design',
    itemsTr: [
      'Hızlı kırpma, boyutlandırma, format dönüştürme ve hedef dosya boyutu sıkıştırma',
      'Fotoğraftan yazı okuma (OCR) ve HEIC/WEBP dönüştürme',
      'Sosyal medya boyutlarında şablon ve tasarım hazırlama',
    ],
    itemsEn: [
      'Fast crop, resize, format conversion, and target-size compression',
      'Text recognition (OCR) from images and HEIC/WEBP conversion',
      'Social-ready canvas and quick template design tools',
    ],
  },
  {
    id: 'docs',
    titleTr: 'PDF, Belge ve Arşiv',
    titleEn: 'PDF, Docs & Archives',
    itemsTr: [
      'PDF birleştirme, bölme, sayfa sıralama, döndürme ve metin düzenleme',
      'Sayfa numaralandırma, kenar kırpma, üstveri düzenleme ve dosya farkı karşılaştırma',
      'Kendi sertifikanızla cihaz içinde PDF imzalama',
      'ZIP, RAR ve 7z arşiv açma, şifreleme ve dosya özet kodu (hash) kontrolü',
    ],
    itemsEn: [
      'Merge, split, reorder, rotate, and edit PDF documents',
      'Page numbering, margin crop, metadata edit, and document diff',
      'On-device PDF signing with your own certificate',
      'Extract ZIP, RAR, and 7z archives, encrypt files, and verify hashes',
    ],
  },
  {
    id: 'download',
    titleTr: 'İndirici ve Gizlilik',
    titleEn: 'Downloader & Privacy',
    itemsTr: [
      'Bağlantıdan video ve ses indirme, kalite seçimi ve indirme kuyruğu',
      'Oturum ve çerez bilgilerini yönetme, yerelde düzenleme',
      'Dosyalarınız varsayılan olarak yalnızca cihazınızda işlenir',
    ],
    itemsEn: [
      'Save video and audio from links with quality picker and queue',
      'Manage session and cookie settings locally',
      'Files are processed on your device by default',
    ],
  },
];

const LIMIT_ROWS: LimitRow[] = [
  {
    id: 'device',
    titleTr: 'Büyük dosyalar ve bellek',
    titleEn: 'Large files & memory',
    detailTr:
      '4K videolar, uzun kayıtlar ve çok sayfalı PDF dosyaları cihazınızın belleğine göre daha uzun sürebilir.',
    detailEn:
      '4K videos, long recordings, and large PDFs may take longer depending on device memory.',
  },
  {
    id: 'pdf-sign',
    titleTr: 'Dijital imza geçerliliği',
    titleEn: 'Digital signature trust',
    detailTr:
      'Uygulamanın ürettiği test sertifikaları kişisel deneme içindir; resmi kurumlarda geçerli olması için kendi sertifikanızı kullanmalısınız.',
    detailEn:
      'Built-in test certificates are for personal testing; use your own issued certificate for official acceptance.',
  },
  {
    id: 'drm',
    titleTr: 'Korumalı içerikler',
    titleEn: 'Protected content',
    detailTr:
      'Telif korumalı (DRM) veya giriş gerektiren özel platform bağlantıları indirilemez.',
    detailEn:
      'DRM-protected or restricted platform links cannot be downloaded.',
  },
  {
    id: 'ai-models',
    titleTr: 'İsteğe bağlı yapay zekâ modelleri',
    titleEn: 'Optional local AI models',
    detailTr:
      'Bu bölüm varsayılan olarak kapalıdır ve 0 MB yer kaplar. İndirilen model dosyaları şu an yalnızca önbellekte saklanır.',
    detailEn:
      'This section is off by default and uses 0 MB. Downloaded model files are currently stored in local cache only.',
  },
];

const FAQ_ROWS: FaqRow[] = [
  {
    id: 'offline',
    qTr: 'Uygulama internetsiz çalışır mı?',
    qEn: 'Does the app work offline?',
    aTr: 'Evet. Fotoğraf, PDF, arşiv, ses ve video düzenleme işlemlerinin tamamı cihaz içinde çalışır. Yalnızca bağlantı indirme ve güncelleme kontrolü internet gerektirir.',
    aEn: 'Yes. Photo, PDF, archive, audio, and video editing run locally on your device. Only link downloading and update checks need internet.',
  },
  {
    id: 'privacy',
    qTr: 'Dosyalarım bir sunucuya yükleniyor mu?',
    qEn: 'Are my files uploaded to a server?',
    aTr: 'Hayır. Düzenlediğiniz fotoğraf, belge ve videolar cihazınızda kalır. Yalnızca siz bir bağlantı indirdiğinizde ilgili siteye erişilir.',
    aEn: 'No. Your edited photos, documents, and videos stay on your device. Remote sites are only contacted when you download a link.',
  },
  {
    id: 'toolbar',
    qTr: 'Video düzenleyicide üst bardaki araçların yerini nasıl değiştiririm?',
    qEn: 'How do I reorder tools on the video editor top bar?',
    aTr: 'Gizli Öğeler menüsünü açıp Düzenle’ye dokunun. Araçları sol tutamaçtan tutup sürükleyebilir veya Sol/Sağ butonlarıyla taşıyabilirsiniz.',
    aEn: 'Open the Hidden Tools tray and tap Edit. Drag tools by the grip handle or move them with Left/Right buttons.',
  },
  {
    id: 'export-slow',
    qTr: 'Video dışa aktarma neden bazen yavaşlıyor veya hata veriyor?',
    qEn: 'Why can video export sometimes be slow or fail?',
    aTr: 'Çok yüksek çözünürlük, uzun süre veya arka planda açık çok sayıda uygulama cihaz belleğini zorlayabilir. Daha düşük çözünürlük deneyin veya gereksiz uygulamaları kapatın.',
    aEn: 'Very high resolution, long duration, or heavy background apps can exhaust memory. Try a lower resolution or close background apps.',
  },
  {
    id: 'space',
    qTr: 'Uygulama çok yer kaplarsa ne yapmalıyım?',
    qEn: 'What can I do if the app uses too much storage?',
    aTr: 'Ayarlar içinden önbelleği ve kullanmadığınız eski kitaplık dosyalarını temizleyebilirsiniz. İsteğe bağlı AI modelleri kapalıyken hiç yer kaplamaz.',
    aEn: 'You can clear cache and unused library files in Settings. Optional AI models use no space while turned off.',
  },
];

export const SystemGuideFaqPanel: React.FC<SystemGuideFaqPanelProps> = ({lang}) => {
  const isTr = lang === 'tr';
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<GuideTab>('features');
  const [query, setQuery] = useState('');
  const [openFaqId, setOpenFaqId] = useState<string | null>(FAQ_ROWS[0].id);
  const [queryCollapsedIds, setQueryCollapsedIds] = useState<string[]>([]);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalFocusTrap(dialogRef, open);

  useEffect(() => {
    setQueryCollapsedIds([]);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const tabs: MorphTabItem<GuideTab>[] = useMemo(
    () => [
      {id: 'features', label: isTr ? 'Özellikler' : 'Features', Icon: Sparkles},
      {id: 'limits', label: isTr ? 'Sınırlar' : 'Limits', Icon: AlertCircle},
      {id: 'faq', label: isTr ? 'SSS' : 'FAQ', Icon: HelpCircle},
    ],
    [isTr]
  );

  const filteredFaqs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return FAQ_ROWS;
    return FAQ_ROWS.filter((row) =>
      `${isTr ? row.qTr : row.qEn} ${isTr ? row.aTr : row.aEn}`.toLowerCase().includes(q)
    );
  }, [query, isTr]);

  return (
    <>
      {/* Compact single-row entry card inside Ayarlar → Sistem */}
      <button
        type="button"
        data-setting-id="system-guide-faq"
        onClick={() => setOpen(true)}
        className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3.5 py-3 text-left transition-colors hover:border-[var(--accent)]/50 active:scale-[0.99]"
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--inset)] text-[var(--accent-text)]">
            <BookOpen className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[13.5px] font-bold leading-tight text-[var(--ink)]">
              {isTr ? 'Rehber ve Sık Sorulanlar' : 'Guide & FAQ'}
            </p>
            <p className="mt-0.5 truncate text-[11.5px] leading-snug text-[var(--muted)]">
              {isTr
                ? 'Neler yapabileceğin, sınırlar ve hızlı yanıtlar'
                : 'What you can do, limits, and quick answers'}
            </p>
          </div>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-[var(--muted)]" />
      </button>

      {/* Clean Help Center Sheet / Modal */}
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isTr ? 'Rehber ve Sık Sorulanlar' : 'Guide & FAQ'}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-[92] flex items-end justify-center bg-black/65 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div
            ref={dialogRef}
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[84dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[var(--line)] bg-[var(--surface)] shadow-2xl sm:rounded-3xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-4 py-3.5">
              <div className="min-w-0">
                <h2 className="text-[15px] font-extrabold leading-tight text-[var(--ink)]">
                  {isTr ? 'Yardım Merkezi' : 'Help Center'}
                </h2>
                <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
                  {isTr ? 'Kısa ve sade uygulama rehberi' : 'Short, plain-language app guide'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={isTr ? 'Kapat' : 'Close'}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[var(--muted)] transition-colors hover:bg-[var(--inset)] hover:text-[var(--ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Tabs */}
            <div className="border-b border-[var(--line)] px-3 py-2">
              <MorphTabBar<GuideTab>
                items={tabs}
                activeId={tab}
                onChange={setTab}
                alwaysShowLabels
                ariaLabel={isTr ? 'Rehber sekmeleri' : 'Guide tabs'}
              />
            </div>

            {/* Content — airy divider-based layout without nested card clutter */}
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
              {tab === 'features' && (
                <div className="divide-y divide-[var(--line)]">
                  {FEATURE_GROUPS.map((group) => (
                    <div key={group.id} className="py-3 first:pt-1 last:pb-1">
                      <h3 className="text-[12.5px] font-bold text-[var(--accent-text)]">
                        {isTr ? group.titleTr : group.titleEn}
                      </h3>
                      <ul className="mt-1.5 space-y-1.5">
                        {(isTr ? group.itemsTr : group.itemsEn).map((line) => (
                          <li
                            key={line}
                            className="flex items-start gap-2 text-[12.5px] leading-relaxed text-[var(--ink)]/90"
                          >
                            <span
                              aria-hidden="true"
                              className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-text)]/70"
                            />
                            <span>{line}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}

              {tab === 'limits' && (
                <div className="divide-y divide-[var(--line)]">
                  {LIMIT_ROWS.map((row) => (
                    <div key={row.id} className="py-3 first:pt-1 last:pb-1">
                      <p className="text-[12.5px] font-bold text-[var(--warn-text)]">
                        {isTr ? row.titleTr : row.titleEn}
                      </p>
                      <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--muted)]">
                        {isTr ? row.detailTr : row.detailEn}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {tab === 'faq' && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2 transition-colors focus-within:border-[var(--accent)]">
                    <Search className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={isTr ? 'Soru ara...' : 'Search questions...'}
                      className="min-w-0 flex-1 border-0 bg-transparent text-[12.5px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
                    />
                    {query && (
                      <button
                        type="button"
                        onClick={() => setQuery('')}
                        aria-label={isTr ? 'Temizle' : 'Clear'}
                        className="text-[var(--muted)] hover:text-[var(--ink)]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {filteredFaqs.length === 0 ? (
                    <p className="py-6 text-center text-[12.5px] text-[var(--muted)]">
                      {isTr ? 'Eşleşen soru bulunamadı.' : 'No matching questions found.'}
                    </p>
                  ) : (
                    <div className="divide-y divide-[var(--line)]">
                      {filteredFaqs.map((row) => {
                        const queryActive = Boolean(query.trim());
                        const expanded = queryActive
                          ? !queryCollapsedIds.includes(row.id)
                          : openFaqId === row.id;
                        return (
                          <div key={row.id} className="py-2.5 first:pt-1 last:pb-1">
                            <button
                              type="button"
                              aria-expanded={expanded}
                              onClick={() => {
                                if (queryActive) {
                                  setQueryCollapsedIds((prev) =>
                                    prev.includes(row.id)
                                      ? prev.filter((id) => id !== row.id)
                                      : [...prev, row.id]
                                  );
                                } else {
                                  setOpenFaqId(expanded ? null : row.id);
                                }
                              }}
                              className="flex w-full items-center justify-between gap-2 text-left"
                            >
                              <span className="text-[12.5px] font-bold leading-snug text-[var(--ink)]">
                                {isTr ? row.qTr : row.qEn}
                              </span>
                              <ChevronDown
                                className={`h-4 w-4 shrink-0 text-[var(--muted)] transition-transform ${
                                  expanded ? 'rotate-180' : ''
                                }`}
                              />
                            </button>
                            {expanded && (
                              <p className="mt-1.5 pr-4 text-[12px] leading-relaxed text-[var(--muted)]">
                                {isTr ? row.aTr : row.aEn}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default SystemGuideFaqPanel;
