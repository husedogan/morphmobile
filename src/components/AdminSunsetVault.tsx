import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {Lang} from '../data/i18n';
import {
  SunsetLockoutState,
  SunsetTokenSnapshot,
  getCurrentSunsetToken,
  markSunsetTokenIssued,
  readSunsetLockoutState,
  recordSunsetFailedAttempt,
  resetSunsetFailedAttempts,
  subscribeSunsetLockout,
  verifySunsetSecondaryKey,
} from '../engine/adminSunsetGate';

// [SUNSET] Stage 2 AdminPanel-styled Vault Modal + Global 30-second App Lockout Overlay

interface AdminSunsetVaultModalProps {
  open: boolean;
  lang: Lang;
  onClose: () => void;
  onReturnToFirstGate: () => void;
  onUnlocked?: () => void;
  onShowToast?: (msg: string) => void;
}

export const AdminSunsetVaultModal: React.FC<AdminSunsetVaultModalProps> = ({
  open,
  lang,
  onClose,
  onReturnToFirstGate,
  onUnlocked,
  onShowToast,
}) => {
  const [secondaryInput, setSecondaryInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [vaultUnlocked, setVaultUnlocked] = useState(false);
  const [token, setToken] = useState<SunsetTokenSnapshot>(() => getCurrentSunsetToken());
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      setSecondaryInput('');
      setShowKey(false);
      setErrorText(null);
      setVaultUnlocked(false);
      setCopied(false);
    }
  }, [open]);

  // Transfer focus synchronously on mount before mobile keyboard begins dismissing (prevents viewport bounce/shake)
  useLayoutEffect(() => {
    if (!open || vaultUnlocked) return;
    try {
      inputRef.current?.focus({preventScroll: true});
    } catch {
      inputRef.current?.focus();
    }
  }, [open, vaultUnlocked]);

  // Live 16-character rotating token refresh loop once secondary key is verified
  useEffect(() => {
    if (!open || !vaultUnlocked) return;
    setToken(getCurrentSunsetToken());
    const id = window.setInterval(() => {
      setToken(getCurrentSunsetToken());
    }, 250);
    return () => window.clearInterval(id);
  }, [open, vaultUnlocked]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (verifySunsetSecondaryKey(secondaryInput)) {
      resetSunsetFailedAttempts();
      setErrorText(null);
      setSecondaryInput('');
      if (onUnlocked) {
        onClose();
        onUnlocked();
        return;
      }
      markSunsetTokenIssued();
      setToken(getCurrentSunsetToken());
      setVaultUnlocked(true);
      return;
    }

    const {state, triggeredLockout} = recordSunsetFailedAttempt();
    if (triggeredLockout) {
      setSecondaryInput('');
      setErrorText(null);
      onClose();
      return;
    }
    setErrorText(
      lang === 'tr'
        ? `Doğrulama anahtarı hatalı (${state.failedAttempts}/${state.maxFails}).`
        : `Invalid verification key (${state.failedAttempts}/${state.maxFails}).`
    );
    try {
      inputRef.current?.focus({preventScroll: true});
    } catch {
      inputRef.current?.focus();
    }
  };

  const handleCopyToken = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(token.raw16);
      } else {
        const ta = document.createElement('textarea');
        ta.value = token.raw16;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      onShowToast?.(
        lang === 'tr'
          ? '16 haneli erişim şifresi kopyalandı.'
          : '16-character access code copied.'
      );
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onShowToast?.(
        lang === 'tr'
          ? 'Kopyalanamadı, kodu elle girebilirsin.'
          : 'Could not copy; please enter the code manually.'
      );
    }
  };

  const pct = Math.max(0, Math.min(100, (token.remainingMs / token.totalMs) * 100));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'tr' ? 'Yönetici Paneli Doğrulama' : 'Admin Panel Verification'}
      className="fixed inset-0 z-[95] flex items-center justify-center overflow-hidden overscroll-contain bg-black/75 px-4 pt-[calc(var(--morph-safe-top,0px)+1rem)] pb-[calc(var(--morph-safe-bottom,0px)+1rem)] backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90%] w-full max-w-[360px] overflow-y-auto overscroll-contain rounded-3xl p-5 shadow-2xl"
        style={{
          backgroundColor: '#0D0B16',
          border: '1px solid rgba(168, 85, 247, 0.36)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.65), 0 0 36px rgba(168, 85, 247, 0.16)',
          color: '#F8FAFC',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={lang === 'tr' ? 'Kapat' : 'Close'}
          className="absolute right-3.5 top-3.5 flex h-10 w-10 items-center justify-center rounded-xl border border-purple-500/25 bg-purple-500/10 text-purple-200 transition hover:border-purple-400/50 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        {/* AdminPanel-style Header */}
        <div className="flex items-center gap-3 pr-10">
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
            style={{
              backgroundColor: 'rgba(168, 85, 247, 0.16)',
              border: '1px solid rgba(168, 85, 247, 0.38)',
              boxShadow: '0 0 18px rgba(168, 85, 247, 0.22)',
            }}
          >
            <Cpu className="h-5 w-5 text-purple-400" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-extrabold uppercase tracking-[0.12em] text-white">
              {lang === 'tr' ? 'YÖNETİCİ DOĞRULAMA' : 'ADMIN VERIFICATION'}
            </h3>
            <p className="mt-0.5 text-[11px] text-purple-200/75">
              {vaultUnlocked
                ? lang === 'tr'
                  ? 'Dinamik 16 haneli erişim anahtarı'
                  : 'Dynamic 16-character access key'
                : lang === 'tr'
                  ? 'İkinci katman erişim anahtarını gir'
                  : 'Enter the second-layer access key'}
            </p>
          </div>
        </div>

        {!vaultUnlocked ? (
          <form onSubmit={handleSubmit} className="mt-5 space-y-3">
            <div className="relative">
              <KeyRound
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-purple-300/70"
              />
              <input
                ref={inputRef}
                type={showKey ? 'text' : 'password'}
                value={secondaryInput}
                onChange={(e) => {
                  setSecondaryInput(e.target.value);
                  if (errorText) setErrorText(null);
                }}
                autoComplete="off"
                spellCheck={false}
                placeholder={lang === 'tr' ? 'İkinci erişim anahtarı' : 'Second access key'}
                aria-label={lang === 'tr' ? 'İkinci erişim anahtarı' : 'Second access key'}
                className="h-11 w-full rounded-2xl border bg-[#151226] pl-10 pr-11 text-base font-semibold text-white placeholder:text-sm placeholder:text-purple-200/40 focus:outline-none transition-colors"
                style={{
                  borderColor: errorText ? 'rgba(248, 113, 113, 0.85)' : 'rgba(168, 85, 247, 0.35)',
                }}
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                aria-label={
                  showKey
                    ? lang === 'tr'
                      ? 'Anahtarı gizle'
                      : 'Hide key'
                    : lang === 'tr'
                      ? 'Anahtarı göster'
                      : 'Show key'
                }
                className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-purple-200/70 transition hover:text-white"
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            {errorText && (
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-400">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                <span>{errorText}</span>
              </p>
            )}

            <button
              type="submit"
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-purple-400/50 bg-purple-600 px-4 text-xs font-bold text-white shadow-lg transition hover:bg-purple-500 active:scale-[0.98]"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>{lang === 'tr' ? 'Yönetici Panelini Aç' : 'Open Admin Panel'}</span>
            </button>
          </form>
        ) : (
          <div className="mt-5 space-y-3.5">
            <div
              className="rounded-2xl p-4 text-center"
              style={{
                backgroundColor: '#151226',
                border: '1px solid rgba(168, 85, 247, 0.35)',
              }}
            >
              <div className="flex items-center justify-between text-[10.5px] font-semibold text-purple-200/75">
                <span className="flex items-center gap-1">
                  <RefreshCw className="h-3 w-3 text-purple-400" />
                  {lang === 'tr' ? 'Otomatik yenilenir' : 'Auto-rotates'}
                </span>
                <span className="font-mono-num font-bold text-purple-300">
                  {token.remainingSec}s
                </span>
              </div>

              <div className="font-mono-num mt-3 select-all break-all text-base font-extrabold tracking-[0.14em] text-white sm:text-[17px]">
                {token.formatted}
              </div>

              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-purple-950/90">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-purple-500 to-fuchsia-400 transition-[width] duration-200 ease-linear"
                  style={{width: `${pct}%`}}
                />
              </div>

              <p className="mt-2.5 text-[11px] leading-relaxed text-purple-200/75">
                {lang === 'tr'
                  ? 'Bu 16 haneli şifreyi ilk şifre ekranına girdiğinde Yönetici Paneli açılır.'
                  : 'Enter this 16-character code in the first password modal to open Admin Panel.'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleCopyToken()}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-purple-400/40 bg-purple-500/15 px-3 text-xs font-bold text-purple-100 transition hover:border-purple-400/70 hover:bg-purple-500/25 active:scale-[0.98]"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? (lang === 'tr' ? 'Kopyalandı' : 'Copied') : lang === 'tr' ? 'Kopyala' : 'Copy'}</span>
              </button>

              <button
                type="button"
                onClick={onReturnToFirstGate}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-purple-400/55 bg-purple-600 px-3 text-xs font-bold text-white shadow-lg transition hover:bg-purple-500 active:scale-[0.98]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>{lang === 'tr' ? 'İlk Ekrana Dön' : 'Back to Gate'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export const AdminSunsetLockoutOverlay: React.FC<{lang: Lang}> = ({lang}) => {
  const [lockState, setLockState] = useState<SunsetLockoutState>(() => readSunsetLockoutState());
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    return subscribeSunsetLockout((next) => {
      setLockState(next);
      setNow(Date.now());
    });
  }, []);

  const remainingMs = Math.max(0, lockState.lockedUntil - now);
  const isLocked = remainingMs > 0;

  useEffect(() => {
    if (!isLocked) return;
    const id = window.setInterval(() => {
      const currentNow = Date.now();
      setNow(currentNow);
      if (currentNow >= lockState.lockedUntil) {
        setLockState(readSunsetLockoutState());
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [isLocked, lockState.lockedUntil]);

  // Block scroll & Escape while locked
  useEffect(() => {
    if (!isLocked) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey, true);
    };
  }, [isLocked]);

  if (!isLocked) return null;

  const remainingSec = Math.max(1, Math.ceil(remainingMs / 1000));
  const progress = Math.max(0, Math.min(1, remainingMs / 30_000));
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-live="assertive"
      aria-label={lang === 'tr' ? 'Uygulama geçici olarak kilitlendi' : 'App temporarily locked'}
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center overflow-hidden overscroll-contain bg-[#06050B]/96 px-6 pt-[calc(var(--morph-safe-top,0px)+1.5rem)] pb-[calc(var(--morph-safe-bottom,0px)+1.5rem)] text-center backdrop-blur-xl select-none"
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className="flex max-h-[90%] w-full max-w-[330px] flex-col items-center overflow-y-auto overscroll-contain rounded-3xl px-6 py-8 shadow-2xl"
        style={{
          backgroundColor: '#100E1B',
          border: '1px solid rgba(244, 63, 94, 0.35)',
          boxShadow: '0 24px 64px rgba(0,0,0,0.72), 0 0 40px rgba(244, 63, 94, 0.14)',
        }}
      >
        {/* Centered Lock Icon with Live 30s Circular Countdown Ring */}
        <div className="relative flex h-32 w-32 items-center justify-center">
          <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
            <circle
              cx="60"
              cy="60"
              r={radius}
              fill="rgba(244, 63, 94, 0.08)"
              stroke="rgba(244, 63, 94, 0.22)"
              strokeWidth="5"
            />
            <circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke="#FB7185"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{transition: 'stroke-dashoffset 100ms linear'}}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <Lock className="h-8 w-8 text-rose-400" />
            <span className="font-mono-num mt-1 text-xl font-extrabold tracking-tight text-white">
              {remainingSec}s
            </span>
          </div>
        </div>

        <h2 className="mt-5 text-base font-extrabold text-white">
          {lang === 'tr' ? 'Uygulama Kilitlendi' : 'Application Locked'}
        </h2>

        <p className="mt-2 break-normal text-xs font-semibold leading-relaxed text-rose-200/90">
          {lang === 'tr'
            ? `${remainingSec} saniye sonra kilit açılacaktır.`
            : `Lock will open in ${remainingSec} seconds.`}
        </p>

        <p className="mt-1.5 break-normal text-[11.5px] leading-relaxed text-slate-400">
          {lang === 'tr'
            ? '5 kez hatalı şifre girildi. Süre dolduğunda doğru şifreyi girin.'
            : '5 incorrect attempts detected. Enter the correct password once unlocked.'}
        </p>
      </div>
    </div>
  );
};
