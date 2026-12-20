import React, {useEffect, useMemo, useRef, useState} from 'react';
import {MorphTabBar} from './MorphTabBar';
import {
  CheckCircle2,
  Clock,
  Cookie,
  Globe,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {Lang} from '../data/i18n';
import {Prefs, formatBytes} from '../data/models';
import {
  CookieRecord,
  clearCookieVaultStorage,
  cookiesToNetscape,
  parseNetscapeCookies,
  removeCookiesForDomain,
  summarizeCookieDomains,
} from '../engine/cookieVault';
import {
  getDownloadQueueSnapshot,
  setQueueItems,
  subscribeDownloadQueue,
} from '../engine/downloadQueueStore';
import {loadNativeVaultSecret, saveNativeVaultSecret} from '../engine/morphEnginesBridge';
import {isNativeApp} from '../engine/nativeBridge';
import {PartialDownloadEntry} from '../engine/morphEnginesBridge';
import {ResumeValidationResult, validateResumeTarget} from '../engine/resumeValidator';
import {
  SiteHeaderRule,
  isWithinScheduleWindow,
  sanitizeCustomSiteHeaders,
} from '../engine/urlBatchGenerator';
import {useModalFocusTrap} from '../utils/focusTrap';

const LEGACY_COOKIE_STORAGE_KEY = 'morph_dl_cookies_v1';

export interface DownloaderExtrasDrawerProps {
  open: boolean;
  lang: Lang;
  prefs: Prefs;
  onUpdatePrefs?: (patch: Partial<Prefs>) => void;
  partialDownloads: PartialDownloadEntry[];
  onApplyVerifiedResumeUrl?: (part: PartialDownloadEntry, newUrl: string) => void;
  onToast?: (msg: string) => void;
  onClose: () => void;
}

type DlExtrasTab = 'resume' | 'cookies' | 'schedule' | 'mirrors' | 'headers';

export const DownloaderExtrasDrawer: React.FC<DownloaderExtrasDrawerProps> = ({
  open,
  lang,
  prefs,
  onUpdatePrefs,
  partialDownloads,
  onApplyVerifiedResumeUrl,
  onToast,
  onClose,
}) => {
  const isTr = lang === 'tr';
  const [tab, setTab] = useState<DlExtrasTab>('resume');
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalFocusTrap(dialogRef, open);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // DL-07 Resume with New URL
  const [selectedPartKey, setSelectedPartKey] = useState('');
  const [newResumeUrl, setNewResumeUrl] = useState('');
  const [manualTotalBytes, setManualTotalBytes] = useState('');
  const [validating, setValidating] = useState(false);
  const [validationResult, setValidationResult] = useState<ResumeValidationResult | null>(null);

  // DL-07 Cookie Vault (migrates v1 raw text cleanly, keeps raw advanced editor)
  const [cookieRecords, setCookieRecords] = useState<CookieRecord[]>([]);
  const [showRawCookies, setShowRawCookies] = useState(false);
  const [rawCookiesText, setRawCookiesText] = useState('');

  // DL-02 Schedule window
  const [schedStart, setSchedStart] = useState(prefs.dlScheduleStart || '');
  const [schedEnd, setSchedEnd] = useState(prefs.dlScheduleEnd || '');

  // DL-05 Mirrors on persistent queue items
  const [queueSnap, setQueueSnap] = useState(() => getDownloadQueueSnapshot());
  const [mirrorInputById, setMirrorInputById] = useState<Record<string, string>>({});

  // DL-06 Per-site custom headers (masked via secretKeys in SettingsScreen)
  const [siteRules, setSiteRules] = useState<SiteHeaderRule[]>(() => {
    try {
      const parsed = JSON.parse(prefs.dlSiteHeaders || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [newDomain, setNewDomain] = useState('');
  const [newReferer, setNewReferer] = useState('');
  const [newUa, setNewUa] = useState('');

  useEffect(() => {
    if (!open) return;
    const unsub = subscribeDownloadQueue(() => setQueueSnap(getDownloadQueueSnapshot()));
    let active = true;
    (async () => {
      try {
        const nativeRaw = await loadNativeVaultSecret(LEGACY_COOKIE_STORAGE_KEY);
        let raw = nativeRaw ?? '';
        // One-time migration from legacy plaintext localStorage to AndroidKeyStore on native
        if (isNativeApp()) {
          if (!nativeRaw && typeof localStorage !== 'undefined') {
            const legacy = localStorage.getItem(LEGACY_COOKIE_STORAGE_KEY) || '';
            if (legacy) {
              const migrated = await saveNativeVaultSecret(LEGACY_COOKIE_STORAGE_KEY, legacy);
              raw = legacy;
              if (migrated) {
                localStorage.removeItem(LEGACY_COOKIE_STORAGE_KEY);
              } else if (active) {
                onToast?.(
                  isTr
                    ? 'Çerezler güvenli kasaya taşınamadı; lütfen tekrar deneyin.'
                    : 'Could not migrate cookies to secure vault; please try again.'
                );
              }
            }
          } else if (nativeRaw && typeof localStorage !== 'undefined') {
            localStorage.removeItem(LEGACY_COOKIE_STORAGE_KEY);
          }
        } else if (!nativeRaw && typeof localStorage !== 'undefined') {
          raw = localStorage.getItem(LEGACY_COOKIE_STORAGE_KEY) || '';
        }
        if (active) {
          setRawCookiesText(raw);
          setCookieRecords(parseNetscapeCookies(raw));
        }
      } catch {
        if (active) {
          onToast?.(
            isTr
              ? 'Çerez kasası okunamadı.'
              : 'Could not read cookie vault.'
          );
        }
      }
    })();
    return () => {
      active = false;
      unsub();
    };
  }, [open]);

  const domainSummaries = useMemo(() => summarizeCookieDomains(cookieRecords), [cookieRecords]);
  const scheduleActiveNow = useMemo(
    () => isWithinScheduleWindow(schedStart, schedEnd),
    [schedStart, schedEnd]
  );

  if (!open) return null;

  const persistCookies = async (nextRecords: CookieRecord[], rawOverride?: string) => {
    const serialized = rawOverride !== undefined ? rawOverride : cookiesToNetscape(nextRecords);
    setCookieRecords(nextRecords);
    setRawCookiesText(serialized);
    try {
      if (nextRecords.length === 0 && !serialized.trim()) {
        await clearCookieVaultStorage(LEGACY_COOKIE_STORAGE_KEY);
      } else {
        const savedNative = await saveNativeVaultSecret(LEGACY_COOKIE_STORAGE_KEY, serialized);
        if (isNativeApp()) {
          if (!savedNative) {
            onToast?.(
              isTr
                ? 'Güvenli çerez kasasına yazılamadı (düz metin saklanmadı).'
                : 'Could not write to secure cookie vault (plaintext fallback disabled).'
            );
            return;
          }
          // Remove any legacy plaintext copy once securely stored in AndroidKeyStore
          if (typeof localStorage !== 'undefined') {
            localStorage.removeItem(LEGACY_COOKIE_STORAGE_KEY);
          }
        } else if (typeof localStorage !== 'undefined') {
          localStorage.setItem(LEGACY_COOKIE_STORAGE_KEY, serialized);
        }
      }
      onToast?.(
        nextRecords.length === 0 && !serialized.trim()
          ? isTr
            ? 'Çerez kasası temizlendi.'
            : 'Cookie vault cleared.'
          : isTr
            ? `${nextRecords.length} çerez kasaya kaydedildi.`
            : `${nextRecords.length} cookie(s) saved to vault.`
      );
    } catch {
      onToast?.(isTr ? 'Çerez kasası kaydedilemedi.' : 'Could not save cookie vault.');
    }
  };

  const handleValidateResume = async () => {
    const trimmed = newResumeUrl.trim();
    if (!/^https?:\/\//i.test(trimmed)) {
      onToast?.(isTr ? 'Geçerli bir http/https bağlantısı gir.' : 'Enter a valid http/https URL.');
      return;
    }
    const part = partialDownloads.find((p) => p.hashKey === selectedPartKey) || partialDownloads[0];
    setValidating(true);
    setValidationResult(null);
    try {
      const result = await validateResumeTarget(trimmed, {
        url: part?.url || trimmed,
        fileName: part?.fileName || 'partial.morphpart',
        totalBytes: part?.totalBytes || Number(manualTotalBytes) || 0,
        downloadedBytes: part?.downloadedBytes || 0,
      });
      setValidationResult(result);
    } finally {
      setValidating(false);
    }
  };

  const saveSchedule = () => {
    onUpdatePrefs?.({
      dlScheduleStart: schedStart.trim(),
      dlScheduleEnd: schedEnd.trim(),
    });
    onToast?.(
      schedStart && schedEnd
        ? isTr
          ? `İndirme zaman penceresi ${schedStart}–${schedEnd} olarak kaydedildi.`
          : `Download schedule window saved: ${schedStart}–${schedEnd}.`
        : isTr
          ? 'Zaman penceresi kaldırıldı (her zaman açık).'
          : 'Schedule window cleared (always allowed).'
    );
  };

  const persistSiteRules = (next: SiteHeaderRule[]) => {
    setSiteRules(next);
    onUpdatePrefs?.({dlSiteHeaders: JSON.stringify(next)});
  };

  const handleAddSiteRule = () => {
    const dom = newDomain.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
    if (!dom) return;
    const rawHeaders: Record<string, string> = {};
    if (newReferer.trim()) rawHeaders.Referer = newReferer.trim();
    if (newUa.trim()) rawHeaders['User-Agent'] = newUa.trim();
    const cleaned = sanitizeCustomSiteHeaders(rawHeaders);
    if (Object.keys(cleaned).length === 0) return;
    const next = [...siteRules.filter((r) => r.domain !== dom), {domain: dom, headers: cleaned}];
    persistSiteRules(next);
    setNewDomain('');
    setNewReferer('');
    setNewUa('');
    onToast?.(isTr ? `${dom} başlık kuralı kaydedildi.` : `Header rule saved for ${dom}.`);
  };

  const handleAddMirror = (itemId: string) => {
    const mirror = (mirrorInputById[itemId] || '').trim();
    if (!/^https?:\/\//i.test(mirror)) return;
    setQueueItems((prev) =>
      prev.map((q) => {
        if (q.id !== itemId) return q;
        const existing = q.mirrorUrls || [];
        if (existing.includes(mirror) || q.url === mirror) return q;
        return {...q, mirrorUrls: [...existing, mirror]};
      })
    );
    setMirrorInputById((prev) => ({...prev, [itemId]: ''}));
    onToast?.(isTr ? 'Ayna URL eklendi.' : 'Mirror URL added.');
  };

  const tabs: Array<{id: DlExtrasTab; icon: React.ComponentType<{className?: string}>; tr: string; en: string}> = [
    {id: 'resume', icon: RefreshCw, tr: 'Yeni Link', en: 'Resume'},
    {id: 'cookies', icon: Cookie, tr: 'Çerezler', en: 'Cookies'},
    {id: 'schedule', icon: Clock, tr: 'Zaman', en: 'Schedule'},
    {id: 'mirrors', icon: Link2, tr: 'Aynalar', en: 'Mirrors'},
    {id: 'headers', icon: Globe, tr: 'Başlıklar', en: 'Headers'},
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-2 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isTr ? 'Gelişmiş İndirme Araçları' : 'Advanced Download Tools'}
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
          <div>
            <h2 className="text-sm font-extrabold text-[var(--ink)]">
              {isTr ? 'İndirici Kurtarma & Kurallar' : 'Downloader Recovery & Rules'}
            </h2>
            <p className="text-[11px] text-[var(--muted)]">
              {isTr
                ? 'Yeni link doğrulama, çerez kasası, zaman penceresi, ayna ve site başlıkları'
                : 'New-link resume check, cookie vault, schedule window, mirrors & site headers'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isTr ? 'Kapat' : 'Close'}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-[var(--line)] px-3 py-2">
          <MorphTabBar
            ariaLabel={isTr ? 'İndirme aracı sekmeleri' : 'Downloader tool tabs'}
            activeId={tab}
            onChange={(id) => setTab(id)}
            dense
            items={tabs.map((item) => ({
              id: item.id,
              label: isTr ? item.tr : item.en,
              Icon: item.icon,
            }))}
          />
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {tab === 'resume' && (
            <>
              <p className="text-xs text-[var(--muted)]">
                {isTr
                  ? 'Süresi dolmuş (403/410) .morphpart indirmesi için yeni URL yapıştırın. Boyut, Range, ETag ve 64 KB bayt uyumu doğrulanmadan birleştirme yapılmaz.'
                  : 'Paste a fresh URL for an expired (403/410) .morphpart file. Merge is blocked unless Range, size, ETag and 64 KB bytes match.'}
              </p>
              {partialDownloads.length > 0 ? (
                <select
                  value={selectedPartKey || partialDownloads[0]?.hashKey || ''}
                  onChange={(e) => setSelectedPartKey(e.target.value)}
                  className="h-9 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs text-[var(--ink)]"
                >
                  {partialDownloads.map((p) => (
                    <option key={p.hashKey} value={p.hashKey}>
                      {p.fileName} ({formatBytes(p.downloadedBytes)} / {formatBytes(p.totalBytes)})
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="number"
                  value={manualTotalBytes}
                  onChange={(e) => setManualTotalBytes(e.target.value)}
                  placeholder={isTr ? 'Beklenen toplam boyut (bayt, opsiyonel)' : 'Expected total size (bytes, optional)'}
                  className="h-9 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs text-[var(--ink)]"
                />
              )}
              <input
                type="url"
                value={newResumeUrl}
                onChange={(e) => setNewResumeUrl(e.target.value)}
                placeholder="https://..."
                className="h-9 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs text-[var(--ink)]"
              />
              <button
                type="button"
                disabled={validating}
                onClick={() => void handleValidateResume()}
                className="morph-accent-btn flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-bold"
              >
                {validating ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                <span>{isTr ? 'Bağlantıyı Doğrula' : 'Verify New Link'}</span>
              </button>
              {validationResult && (
                <div
                  className={`rounded-2xl border p-3 text-xs ${
                    validationResult.canResume
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-[var(--danger)]/40 bg-[var(--danger)]/10 text-[var(--danger)]'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {validationResult.canResume ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    ) : (
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    )}
                    <div className="space-y-1">
                      <p className="font-semibold">
                        {isTr ? validationResult.messageTr : validationResult.messageEn}
                      </p>
                      {validationResult.canResume && partialDownloads[0] && onApplyVerifiedResumeUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            const target =
                              partialDownloads.find((p) => p.hashKey === selectedPartKey) || partialDownloads[0];
                            if (target) {
                              onApplyVerifiedResumeUrl(target, newResumeUrl.trim());
                              onClose();
                            }
                          }}
                          className="mt-1 rounded-lg border border-current px-2.5 py-1 text-[11px] font-bold"
                        >
                          {isTr ? 'Doğrulanan Linkle Devam Et' : 'Resume with Verified Link'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {tab === 'cookies' && (
            <>
              <div className="flex items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2 text-xs font-bold text-[var(--ink)]">
                  <Upload className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  <span>{isTr ? 'cookies.txt İçe Aktar' : 'Import cookies.txt'}</span>
                  <input
                    type="file"
                    accept=".txt,text/plain"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const txt = await f.text();
                      const parsed = parseNetscapeCookies(txt);
                      await persistCookies(parsed, txt);
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setShowRawCookies((v) => !v)}
                  className="rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 py-2 text-[11px] font-semibold text-[var(--muted)]"
                >
                  {showRawCookies
                    ? isTr
                      ? 'Alan Listesi'
                      : 'Domain List'
                    : isTr
                      ? 'Gelişmiş (Ham)'
                      : 'Advanced (Raw)'}
                </button>
              </div>

              {showRawCookies ? (
                <div className="space-y-2">
                  <textarea
                    rows={6}
                    value={rawCookiesText}
                    onChange={(e) => setRawCookiesText(e.target.value)}
                    placeholder="# Netscape HTTP Cookie File"
                    className="w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] p-2.5 font-mono text-[11px] text-[var(--ink)]"
                  />
                  <button
                    type="button"
                    onClick={() => void persistCookies(parseNetscapeCookies(rawCookiesText), rawCookiesText)}
                    className="morph-accent-btn h-9 w-full rounded-xl text-xs font-bold"
                  >
                    {isTr ? 'Ham Çerezleri Kaydet' : 'Save Raw Cookies'}
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {domainSummaries.length === 0 ? (
                    <p className="rounded-xl border border-[var(--line)] bg-[var(--inset)] p-3 text-xs text-[var(--muted)]">
                      {isTr ? 'Kayıtlı çerez yok.' : 'No cookies stored in vault.'}
                    </p>
                  ) : (
                    domainSummaries.map((d) => (
                      <div
                        key={d.domain}
                        className="flex items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-bold text-[var(--ink)]">{d.domain}</p>
                          <p className="text-[10px] text-[var(--muted)]">
                            {d.count} {isTr ? 'kayıt' : 'entries'}
                            {d.expiredCount > 0 ? ` · ${d.expiredCount} ${isTr ? 'süresi dolmuş' : 'expired'}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void persistCookies(removeCookiesForDomain(cookieRecords, d.domain))}
                          aria-label={isTr ? 'Alanı sil' : 'Remove domain'}
                          className="rounded-lg p-1.5 text-[var(--danger)] hover:bg-[var(--danger)]/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </>
          )}

          {tab === 'schedule' && (
            <>
              <p className="text-xs text-[var(--muted)]">
                {isTr
                  ? 'Kuyruktaki indirmelerin yalnızca belirlenen saat aralığında çalışmasını sağlar (uygulama / ön plan indirme servisi açıkken). Gece yarısı geçişi desteklenir (örn. 23:00–07:00).'
                  : 'Restricts queued downloads to a specific time window while the app or foreground service is active. Overnight windows (e.g. 23:00–07:00) are supported.'}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--muted)]">
                    {isTr ? 'Başlangıç (HH:MM)' : 'Start (HH:MM)'}
                  </span>
                  <input
                    type="time"
                    value={schedStart}
                    onChange={(e) => setSchedStart(e.target.value)}
                    className="h-9 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs text-[var(--ink)]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--muted)]">
                    {isTr ? 'Bitiş (HH:MM)' : 'End (HH:MM)'}
                  </span>
                  <input
                    type="time"
                    value={schedEnd}
                    onChange={(e) => setSchedEnd(e.target.value)}
                    className="h-9 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs text-[var(--ink)]"
                  />
                </label>
              </div>
              <p className="text-[11px] font-semibold text-[var(--ink)]">
                {isTr ? 'Şu anki durum: ' : 'Current status: '}
                <span className={scheduleActiveNow ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                  {scheduleActiveNow
                    ? isTr
                      ? 'İndirmeye uygun'
                      : 'Active window'
                    : isTr
                      ? 'Zaman penceresi dışında (bekletilecek)'
                      : 'Outside window (will pause)'}
                </span>
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={saveSchedule}
                  className="morph-accent-btn h-9 flex-1 rounded-xl text-xs font-bold"
                >
                  {isTr ? 'Kaydet' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSchedStart('');
                    setSchedEnd('');
                    onUpdatePrefs?.({dlScheduleStart: '', dlScheduleEnd: ''});
                  }}
                  className="h-9 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-semibold text-[var(--ink)]"
                >
                  {isTr ? 'Temizle' : 'Clear'}
                </button>
              </div>
            </>
          )}

          {tab === 'mirrors' && (
            <>
              <p className="text-xs text-[var(--muted)]">
                {isTr
                  ? 'Kuyruktaki herhangi bir indirme hata verirse tanımlı yedek ayna URL otomatik denenir.'
                  : 'If a queued item fails, its fallback mirror URLs are automatically tried.'}
              </p>
              {queueSnap.items.length === 0 ? (
                <p className="rounded-xl border border-[var(--line)] bg-[var(--inset)] p-3 text-xs text-[var(--muted)]">
                  {isTr ? 'Kuyruk boş.' : 'Download queue is empty.'}
                </p>
              ) : (
                queueSnap.items.map((item) => (
                  <div key={item.id} className="space-y-1.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
                    <p className="truncate text-xs font-bold text-[var(--ink)]">{item.title || item.url}</p>
                    {(item.mirrorUrls || []).map((m) => (
                      <div key={m} className="flex items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
                        <span className="truncate">{m}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setQueueItems((prev) =>
                              prev.map((q) =>
                                q.id === item.id
                                  ? {...q, mirrorUrls: (q.mirrorUrls || []).filter((x) => x !== m)}
                                  : q
                              )
                            )
                          }
                          aria-label={isTr ? 'Ayna URL sil' : 'Remove mirror URL'}
                          className="text-[var(--danger)]"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                    <div className="flex gap-1.5">
                      <input
                        type="url"
                        value={mirrorInputById[item.id] || ''}
                        onChange={(e) => setMirrorInputById((prev) => ({...prev, [item.id]: e.target.value}))}
                        placeholder={isTr ? 'Yedek ayna URL (https://...)' : 'Fallback mirror URL (https://...)'}
                        className="h-8 flex-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-[11px] text-[var(--ink)]"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddMirror(item.id)}
                        aria-label={isTr ? 'Ayna URL ekle' : 'Add mirror URL'}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </>
          )}

          {tab === 'headers' && (
            <>
              <p className="text-xs text-[var(--muted)]">
                {isTr
                  ? 'Alan adına özel Referer / User-Agent kuralları. Host, Cookie ve Authorization başlıkları güvenlik gereği engellenir; kurallar JSON yedeğinde maskelenir.'
                  : 'Per-domain Referer / User-Agent rules. Host, Cookie and Authorization headers are blocked for safety; rules are masked in JSON backups.'}
              </p>
              <div className="space-y-1.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
                <input
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value)}
                  placeholder="cdn.example.com"
                  className="h-8 w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-xs text-[var(--ink)]"
                />
                <input
                  value={newReferer}
                  onChange={(e) => setNewReferer(e.target.value)}
                  placeholder="Referer: https://example.com/"
                  className="h-8 w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-xs text-[var(--ink)]"
                />
                <input
                  value={newUa}
                  onChange={(e) => setNewUa(e.target.value)}
                  placeholder={isTr ? 'User-Agent (opsiyonel)' : 'User-Agent (optional)'}
                  className="h-8 w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-xs text-[var(--ink)]"
                />
                <button
                  type="button"
                  onClick={handleAddSiteRule}
                  className="morph-accent-btn h-9 w-full rounded-xl text-xs font-bold"
                >
                  {isTr ? 'Site Kuralı Ekle' : 'Add Site Rule'}
                </button>
              </div>
              {siteRules.map((rule) => (
                <div
                  key={rule.domain}
                  className="flex items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-[var(--ink)]">{rule.domain}</p>
                    <p className="truncate text-[10px] text-[var(--muted)]">
                      {Object.keys(rule.headers).join(', ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => persistSiteRules(siteRules.filter((r) => r.domain !== rule.domain))}
                    aria-label={isTr ? `${rule.domain} kuralını sil` : `Remove header rule for ${rule.domain}`}
                    className="rounded-lg p-1.5 text-[var(--danger)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
