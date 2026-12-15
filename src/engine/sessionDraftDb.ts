import {FileKind, PickedFile} from '../data/models';
import {NleProjectState} from './videoTimelineEngine';

const DRAFT_DB_NAME = 'morph_session_draft_v1';
const DRAFT_DB_VERSION = 1;
const DRAFT_STORE = 'draft';
const ACTIVE_KEY = 'active';
const ACTIVE_NLE_KEY = 'active_nle';
const MAX_SINGLE_FILE_BYTES = 120 * 1024 * 1024;
const MAX_TOTAL_DRAFT_BYTES = 256 * 1024 * 1024;
const NLE_DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

interface PersistedNleDraft {
  key: string;
  sourceKey: string;
  savedAt: number;
  state: NleProjectState;
}

interface PersistedDraftFile {
  id: string;
  name: string;
  baseName: string;
  ext: string;
  size: number;
  mime: string;
  kind: FileKind;
  blob: Blob;
}

interface PersistedSessionDraft {
  key: string;
  savedAt: number;
  files: PersistedDraftFile[];
}

function openDraftDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    let settled = false;
    const finishResolve = (db: IDBDatabase) => {
      if (settled) {
        try {
          db.close();
        } catch {
          // Ignore late close error
        }
        return;
      }
      settled = true;
      resolve(db);
    };
    const finishReject = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };
    const timer = globalThis.setTimeout(
      () => finishReject(new Error('Timed out opening draft DB')),
      3500
    );
    try {
      const req = indexedDB.open(DRAFT_DB_NAME, DRAFT_DB_VERSION);
      req.onupgradeneeded = (event) => {
        const db = req.result;
        switch (event.oldVersion) {
          case 0:
            if (!db.objectStoreNames.contains(DRAFT_STORE)) {
              db.createObjectStore(DRAFT_STORE, {keyPath: 'key'});
            }
            break;
          default:
            // Future schema migrations (v1 -> v2, etc.) go here
            if (!db.objectStoreNames.contains(DRAFT_STORE)) {
              db.createObjectStore(DRAFT_STORE, {keyPath: 'key'});
            }
            break;
        }
      };
      req.onsuccess = () => {
        globalThis.clearTimeout(timer);
        finishResolve(req.result);
      };
      req.onerror = () => {
        globalThis.clearTimeout(timer);
        finishReject(req.error || new Error('Failed to open draft DB'));
      };
      req.onblocked = () => {
        globalThis.clearTimeout(timer);
        finishReject(new Error('Draft DB open blocked'));
      };
    } catch (err) {
      globalThis.clearTimeout(timer);
      finishReject(err instanceof Error ? err : new Error('Failed to open draft DB'));
    }
  });
}

function stripTransientDraftBlobUrls(state: NleProjectState): NleProjectState {
  return {
    ...state,
    audioClips: Array.isArray(state.audioClips)
      ? state.audioClips.map((a) => {
          if (!a.blobUrl || !a.blobUrl.startsWith('blob:')) return a;
          const clone = {...a};
          delete clone.blobUrl;
          return clone;
        })
      : [],
  };
}

export async function clearSessionDraft(): Promise<void> {
  try {
    const db = await openDraftDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(DRAFT_STORE, 'readwrite');
        tx.objectStore(DRAFT_STORE).delete(ACTIVE_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('Draft clear failed'));
        tx.onabort = () => reject(tx.error || new Error('Draft clear aborted'));
      });
    } finally {
      db.close();
    }
  } catch {
    // Ignore storage errors (private mode / quota)
  }
}

let persistRequested = false;

async function requestPersistentStorageOnce(): Promise<void> {
  if (persistRequested) return;
  persistRequested = true;
  try {
    await navigator.storage?.persist?.();
  } catch {
    // Ignore unsupported browsers / WebViews
  }
}

export async function saveSessionDraft(files: PickedFile[]): Promise<void> {
  if (!files || files.length === 0) {
    await clearSessionDraft();
    return;
  }
  const eligible: PersistedDraftFile[] = [];
  let runningBytes = 0;
  for (const item of files) {
    const size = item.file?.size ?? item.size ?? 0;
    if (!item.file || size <= 0 || size > MAX_SINGLE_FILE_BYTES) continue;
    if (runningBytes + size > MAX_TOTAL_DRAFT_BYTES) continue;
    runningBytes += size;
    eligible.push({
      id: item.id,
      name: item.name,
      baseName: item.baseName,
      ext: item.ext,
      size,
      mime: item.mime || item.file.type || 'application/octet-stream',
      kind: item.kind,
      blob: item.file,
    });
  }
  if (eligible.length === 0) {
    await clearSessionDraft();
    return;
  }

  await requestPersistentStorageOnce();

  try {
    const db = await openDraftDb();
    const record: PersistedSessionDraft = {
      key: ACTIVE_KEY,
      savedAt: Date.now(),
      files: eligible,
    };
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(DRAFT_STORE, 'readwrite');
        tx.objectStore(DRAFT_STORE).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('Draft save failed'));
        tx.onabort = () => reject(tx.error || new Error('Draft save aborted'));
      });
    } finally {
      db.close();
    }
  } catch {
    // Ignore quota or transient IDB errors
  }
}

export async function loadSessionDraft(): Promise<{savedAt: number; files: PickedFile[]} | null> {
  try {
    const db = await openDraftDb();
    let record: PersistedSessionDraft | undefined;
    try {
      record = await new Promise<PersistedSessionDraft | undefined>((resolve, reject) => {
        const tx = db.transaction(DRAFT_STORE, 'readonly');
        const req = tx.objectStore(DRAFT_STORE).get(ACTIVE_KEY);
        req.onsuccess = () => resolve(req.result as PersistedSessionDraft | undefined);
        req.onerror = () => reject(req.error || new Error('Draft load failed'));
        tx.onerror = () => reject(tx.error || new Error('Draft load failed'));
        tx.onabort = () => reject(tx.error || new Error('Draft load aborted'));
      });
    } finally {
      db.close();
    }
    if (!record || !Array.isArray(record.files) || record.files.length === 0) {
      return null;
    }

    const restored: PickedFile[] = [];
    for (const item of record.files) {
      if (!item.blob || item.blob.size === 0) continue;
      const fileObj = new File([item.blob], item.name, {
        type: item.mime || item.blob.type || 'application/octet-stream',
        lastModified: record.savedAt || Date.now(),
      });
      const previewUrl =
        item.kind === 'image' ? URL.createObjectURL(fileObj) : undefined;
      restored.push({
        id: item.id,
        file: fileObj,
        name: item.name,
        baseName: item.baseName,
        ext: item.ext,
        size: fileObj.size,
        mime: item.mime || fileObj.type,
        kind: item.kind,
        previewUrl,
      });
    }
    if (restored.length === 0) return null;
    return {savedAt: record.savedAt, files: restored};
  } catch {
    return null;
  }
}

export async function saveActiveNleDraft(
  sourceKey: string,
  state: NleProjectState
): Promise<void> {
  if (!sourceKey) return;
  await requestPersistentStorageOnce();
  try {
    const db = await openDraftDb();
    const record: PersistedNleDraft = {
      key: ACTIVE_NLE_KEY,
      sourceKey,
      savedAt: Date.now(),
      state: stripTransientDraftBlobUrls(state),
    };
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(DRAFT_STORE, 'readwrite');
        tx.objectStore(DRAFT_STORE).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('NLE draft save failed'));
        tx.onabort = () => reject(tx.error || new Error('NLE draft save aborted'));
      });
    } finally {
      db.close();
    }
  } catch {
    // Ignore quota or transient IDB errors
  }
}

export async function loadActiveNleDraft(
  sourceKey: string
): Promise<{savedAt: number; state: NleProjectState} | null> {
  if (!sourceKey) return null;
  try {
    const db = await openDraftDb();
    let record: PersistedNleDraft | undefined;
    try {
      record = await new Promise<PersistedNleDraft | undefined>((resolve, reject) => {
        const tx = db.transaction(DRAFT_STORE, 'readonly');
        const req = tx.objectStore(DRAFT_STORE).get(ACTIVE_NLE_KEY);
        req.onsuccess = () => resolve(req.result as PersistedNleDraft | undefined);
        req.onerror = () => reject(req.error || new Error('NLE draft load failed'));
        tx.onerror = () => reject(tx.error || new Error('NLE draft load failed'));
        tx.onabort = () => reject(tx.error || new Error('NLE draft load aborted'));
      });
    } finally {
      db.close();
    }
    if (!record || record.sourceKey !== sourceKey || !record.state) return null;
    if (Date.now() - (record.savedAt || 0) > NLE_DRAFT_MAX_AGE_MS) return null;
    return {savedAt: record.savedAt, state: record.state};
  } catch {
    return null;
  }
}

export async function clearActiveNleDraft(): Promise<void> {
  try {
    const db = await openDraftDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(DRAFT_STORE, 'readwrite');
        tx.objectStore(DRAFT_STORE).delete(ACTIVE_NLE_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('NLE draft clear failed'));
        tx.onabort = () => reject(tx.error || new Error('NLE draft clear aborted'));
      });
    } finally {
      db.close();
    }
  } catch {
    // Ignore storage errors
  }
}
