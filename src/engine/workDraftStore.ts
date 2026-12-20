// [N-10] Lightweight Work-In-Progress Draft Recovery (Document / PDF / Tools)
// Pure zero-dependency module so both browser UI and Node tests can execute it directly.

export type WorkDraftKind = 'document' | 'pdf_edit' | 'converter';

export interface WorkDraftSnapshot {
  kind: WorkDraftKind;
  title: string;
  content: string;
  fileName?: string;
  savedAt: number;
}

const WORK_DRAFT_STORAGE_KEY = 'morph_work_draft_v1';
const WORK_DRAFT_MAX_CHARS = 180_000;
const WORK_DRAFT_MAX_AGE_MS = 48 * 60 * 60 * 1000;

export function saveWorkDraft(
  draft: Omit<WorkDraftSnapshot, 'savedAt'> & {savedAt?: number}
): boolean {
  if (typeof localStorage === 'undefined') return false;
  if (!draft.title || typeof draft.content !== 'string') return false;
  const trimmedContent =
    draft.content.length > WORK_DRAFT_MAX_CHARS
      ? draft.content.slice(0, WORK_DRAFT_MAX_CHARS)
      : draft.content;
  const record: WorkDraftSnapshot = {
    kind: draft.kind,
    title: draft.title.slice(0, 140),
    content: trimmedContent,
    fileName: draft.fileName?.slice(0, 160),
    savedAt: draft.savedAt ?? Date.now(),
  };
  try {
    localStorage.setItem(WORK_DRAFT_STORAGE_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export function loadLatestWorkDraft(now = Date.now()): WorkDraftSnapshot | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(WORK_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WorkDraftSnapshot>;
    if (
      !parsed ||
      typeof parsed.title !== 'string' ||
      typeof parsed.content !== 'string' ||
      typeof parsed.savedAt !== 'number' ||
      (parsed.kind !== 'document' && parsed.kind !== 'pdf_edit' && parsed.kind !== 'converter')
    ) {
      return null;
    }
    if (now - parsed.savedAt > WORK_DRAFT_MAX_AGE_MS) {
      localStorage.removeItem(WORK_DRAFT_STORAGE_KEY);
      return null;
    }
    return {
      kind: parsed.kind,
      title: parsed.title,
      content: parsed.content,
      fileName: typeof parsed.fileName === 'string' ? parsed.fileName : undefined,
      savedAt: parsed.savedAt,
    };
  } catch {
    return null;
  }
}

export function clearWorkDraft(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(WORK_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
