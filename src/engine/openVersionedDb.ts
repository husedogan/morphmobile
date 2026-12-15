export type DbMigrationFn = (db: IDBDatabase, tx: IDBTransaction | null) => void;

export function openVersionedDb(
  name: string,
  version: number,
  migrations: Record<number, DbMigrationFn>,
  timeoutMs?: number
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const clearTimer = () => {
      if (timer !== undefined) {
        globalThis.clearTimeout(timer);
        timer = undefined;
      }
    };
    const finishResolve = (db: IDBDatabase) => {
      clearTimer();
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
    const finishReject = (err: unknown) => {
      clearTimer();
      if (settled) return;
      settled = true;
      reject(err instanceof Error ? err : new Error(String(err || `Failed to open ${name}`)));
    };

    if (typeof timeoutMs === 'number' && timeoutMs > 0) {
      timer = globalThis.setTimeout(
        () => finishReject(new Error(`Timed out opening IndexedDB: ${name}`)),
        timeoutMs
      );
    }

    try {
      const req = indexedDB.open(name, version);
      req.onupgradeneeded = (event) => {
        const db = req.result;
        for (let v = event.oldVersion; v < version; v++) {
          migrations[v]?.(db, req.transaction);
        }
      };
      req.onsuccess = () => finishResolve(req.result);
      req.onerror = () => finishReject(req.error || new Error(`Failed to open IndexedDB: ${name}`));
      req.onblocked = () => finishReject(new Error(`IndexedDB open blocked: ${name}`));
    } catch (err) {
      finishReject(err);
    }
  });
}
