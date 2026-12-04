import {t, Lang} from '../data/i18n';

/**
 * Shared toast filtering policy (Ş5).
 * Keeps meaningful action / download / copy / wheel toggle feedback,
 * and silences self-evident visual confirmations ("saved", "theme changed", "mode changed").
 */
const SILENT_PATTERNS: readonly RegExp[] = [
  /ayarlar(?:ı)?\s+kaydedildi/i,
  /çark ayarları kaydedildi/i,
  /settings saved/i,
  /wheel settings saved/i,
  /tema\s+(?:değişti|değiştirildi|uygulandı)/i,
  /theme\s+(?:changed|applied|updated)/i,
  /mod\s+(?:değişti|değiştirildi)/i,
  /mode\s+(?:changed|switched)/i,
  /basit mod\s+(?:açıldı|kapatıldı)/i,
  /simple mode\s+(?:enabled|off)/i,
  /(?:klasör )?simgesi? güncellendi/i,
  /(?:folder )?icon updated/i,
  /izinler güncellendi/i,
  /permissions updated/i,
];

export const ToastPolicy = {
  shouldDisplay(rawMessage: string): boolean {
    const msg = String(rawMessage || '').trim();
    if (!msg) return false;
    return !SILENT_PATTERNS.some((re) => re.test(msg));
  },
};

export const UserFeedback = {
  /**
   * Meaningful user-facing toast that disappears cleanly and sits at top safe region.
   */
  clearable(message: string, dispatch?: (msg: string) => void): void {
    const msg = String(message || '').trim();
    if (!msg || !dispatch) return;
    dispatch(msg);
  },

  /**
   * Self-evident UI confirmation that is intentionally suppressed on screen.
   */
  silent(_message?: string): void {
    // Intentionally silent per ToastPolicy (Ş5).
  },

  /**
   * Unified dispatcher used by App root `showToast`:
   * suppresses self-evident confirmation strings automatically.
   */
  emit(message: string, dispatch?: (msg: string) => void): void {
    if (!ToastPolicy.shouldDisplay(message)) return;
    UserFeedback.clearable(message, dispatch);
  },

  copied(lang: Lang, dispatch?: (msg: string) => void): void {
    UserFeedback.clearable(t('CopiedToast', lang), dispatch);
  },
};
