import assert from 'node:assert/strict';
import test from 'node:test';
import {tsImport} from 'tsx/esm/api';

const {openVersionedDb} = await tsImport('../src/engine/openVersionedDb.ts', import.meta.url);

function withMockIndexedDb(mockIndexedDb, fn) {
  const original = globalThis.indexedDB;
  Object.defineProperty(globalThis, 'indexedDB', {
    value: mockIndexedDb,
    configurable: true,
    writable: true,
  });
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      if (original === undefined) {
        delete globalThis.indexedDB;
      } else {
        Object.defineProperty(globalThis, 'indexedDB', {
          value: original,
          configurable: true,
          writable: true,
        });
      }
    });
}

test('openVersionedDb runs migrations sequentially for oldVersion 0 -> 1 -> 2', async () => {
  const executed = [];
  const createdStores = [];
  const mockDb = {
    name: 'morph-test-db',
    version: 2,
    objectStoreNames: {
      contains: (name) => createdStores.includes(name),
    },
    createObjectStore: (name) => {
      createdStores.push(name);
      return {name};
    },
    close: () => {},
  };
  const mockTx = {mode: 'versionchange'};

  const mockIndexedDb = {
    open(name, version) {
      assert.equal(name, 'morph-test-db');
      assert.equal(version, 2);
      const req = {
        result: mockDb,
        transaction: mockTx,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      };
      queueMicrotask(() => {
        req.onupgradeneeded?.({oldVersion: 0, newVersion: 2});
        req.onsuccess?.();
      });
      return req;
    },
  };

  await withMockIndexedDb(mockIndexedDb, async () => {
    const db = await openVersionedDb('morph-test-db', 2, {
      0: (d, tx) => {
        executed.push(0);
        assert.equal(tx, mockTx);
        d.createObjectStore('items');
      },
      1: (d, tx) => {
        executed.push(1);
        assert.equal(tx, mockTx);
        d.createObjectStore('meta');
      },
    });
    assert.equal(db, mockDb);
    assert.deepEqual(executed, [0, 1]);
    assert.deepEqual(createdStores, ['items', 'meta']);
  });
});

test('openVersionedDb skips already-applied migrations when oldVersion is 1', async () => {
  const executed = [];
  const mockDb = {close: () => {}};
  const mockIndexedDb = {
    open() {
      const req = {
        result: mockDb,
        transaction: {mode: 'versionchange'},
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      };
      queueMicrotask(() => {
        req.onupgradeneeded?.({oldVersion: 1, newVersion: 2});
        req.onsuccess?.();
      });
      return req;
    },
  };

  await withMockIndexedDb(mockIndexedDb, async () => {
    await openVersionedDb('morph-upgrade-db', 2, {
      0: () => executed.push(0),
      1: () => executed.push(1),
    });
    assert.deepEqual(executed, [1]);
  });
});

test('openVersionedDb rejects on req.onerror, req.onblocked, timeout, and aborted transaction', async () => {
  const errorIndexedDb = {
    open() {
      const req = {
        result: null,
        transaction: null,
        error: new Error('Simulated IDB open failure'),
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      };
      queueMicrotask(() => req.onerror?.());
      return req;
    },
  };

  await withMockIndexedDb(errorIndexedDb, async () => {
    await assert.rejects(
      () => openVersionedDb('morph-err-db', 1, {}),
      /Simulated IDB open failure/
    );
  });

  const blockedIndexedDb = {
    open() {
      const req = {
        result: null,
        transaction: null,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      };
      queueMicrotask(() => req.onblocked?.());
      return req;
    },
  };

  await withMockIndexedDb(blockedIndexedDb, async () => {
    await assert.rejects(
      () => openVersionedDb('morph-blocked-db', 1, {}),
      /IndexedDB open blocked: morph-blocked-db/
    );
  });

  let closedLate = false;
  const hangingIndexedDb = {
    open() {
      const req = {
        result: {close: () => { closedLate = true; }},
        transaction: null,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      };
      setTimeout(() => req.onsuccess?.(), 60);
      return req;
    },
  };

  await withMockIndexedDb(hangingIndexedDb, async () => {
    await assert.rejects(
      () => openVersionedDb('morph-timeout-db', 1, {}, 15),
      /Timed out opening IndexedDB: morph-timeout-db/
    );
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(closedLate, true, 'Late-opened DB after timeout must be closed');
  });

  // Verify transaction onabort rejects cleanly (e.g. QuotaExceededError)
  const abortIndexedDb = {
    open() {
      const mockTx = {
        error: new Error('QuotaExceededError: storage full'),
        oncomplete: null,
        onerror: null,
        onabort: null,
        objectStore() {
          return {
            put() {
              queueMicrotask(() => mockTx.onabort?.());
            },
          };
        },
      };
      const mockDb = {
        transaction() {
          return mockTx;
        },
        close() {},
      };
      const req = {
        result: mockDb,
        transaction: null,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      };
      queueMicrotask(() => req.onsuccess?.());
      return req;
    },
  };

  await withMockIndexedDb(abortIndexedDb, async () => {
    const db = await openVersionedDb('morph-abort-db', 1, {});
    await assert.rejects(
      () =>
        new Promise((resolve, reject) => {
          const tx = db.transaction('items', 'readwrite');
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error || new Error('tx error'));
          tx.onabort = () => reject(tx.error || new Error('tx aborted'));
          tx.objectStore('items').put({id: '1'});
        }),
      /QuotaExceededError/
    );
  });
});
