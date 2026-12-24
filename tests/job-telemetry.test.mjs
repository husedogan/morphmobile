import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {tsImport} from 'tsx/esm/api';

const root = process.cwd();

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
}

const {
  JOB_TELEMETRY_KEY,
  MAX_JOB_TRACE_ENTRIES,
  appendJobTrace,
  loadLastJobTelemetry,
  saveLastJobTelemetry,
  clearLastJobTelemetry,
  formatJobTelemetryReport,
} = await tsImport('../src/engine/jobTelemetry.ts', import.meta.url);

function withMockWindowStorage(fn) {
  const prevWindow = globalThis.window;
  const store = new Map();
  const mockWindow = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => {
        store.set(k, String(v));
      },
      removeItem: (k) => {
        store.delete(k);
      },
    },
  };
  Object.defineProperty(globalThis, 'window', {
    value: mockWindow,
    configurable: true,
    writable: true,
  });
  return Promise.resolve()
    .then(() => fn(store))
    .finally(() => {
      if (prevWindow === undefined) {
        delete globalThis.window;
      } else {
        Object.defineProperty(globalThis, 'window', {
          value: prevWindow,
          configurable: true,
          writable: true,
        });
      }
    });
}

test('1. appendJobTrace replaces matching trailing phaseKey, caps at 40 entries, and never mutates input', () => {
  assert.equal(MAX_JOB_TRACE_ENTRIES, 40);

  const initial = [
    {phaseKey: 'prep', tsSec: 0, tag: 'PREP', code: 'PREP_RESOLVE', pct: 5, msg: 'Starting'},
  ];
  const initialCopy = structuredClone(initial);

  // Same phaseKey replaces last entry without increasing length
  const replaced = appendJobTrace(initial, {
    phaseKey: 'prep',
    tsSec: 0.4,
    tag: 'PREP',
    code: 'PREP_RESOLVE',
    pct: 12,
    msg: 'Resolved URL',
  });
  assert.deepEqual(initial, initialCopy, 'Input array must not be mutated');
  assert.equal(replaced.length, 1);
  assert.equal(replaced[0].pct, 12);
  assert.equal(replaced[0].msg, 'Resolved URL');

  // Different phaseKey appends
  const appended = appendJobTrace(replaced, {
    phaseKey: 'dl',
    tsSec: 1.1,
    tag: 'DL',
    code: 'HLS_SEG_DL',
    pct: 30,
    msg: 'Downloading segments',
  });
  assert.equal(appended.length, 2);
  assert.equal(appended[1].code, 'HLS_SEG_DL');

  // 45 distinct entries -> capped at 40, oldest 5 dropped
  let list = [];
  for (let i = 0; i < 45; i += 1) {
    list = appendJobTrace(list, {
      phaseKey: `phase_${i}`,
      tsSec: i * 0.5,
      tag: 'DL',
      code: `STAGE_${i}`,
      pct: Math.min(100, i * 2),
      msg: `Step ${i}`,
    });
  }
  assert.equal(list.length, 40);
  assert.equal(list[0].phaseKey, 'phase_5');
  assert.equal(list[39].phaseKey, 'phase_44');
});

test('2. saveLastJobTelemetry / loadLastJobTelemetry / clearLastJobTelemetry persist safely and clamp trace to 40', async () => {
  assert.equal(JOB_TELEMETRY_KEY, 'morph_job_telemetry_last_v1');

  await withMockWindowStorage((store) => {
    const sample = {
      id: 'JOB-abc123',
      startedAt: 1734560000000,
      endedAt: 1734560003421,
      status: 'failed',
      title: 'Sample Video',
      reportCode: 'DL-AB12',
      error: 'HTTP 403 Forbidden',
      meta: {
        selectedEngine: 'builtin',
        activeEngine: 'ytdlp_native',
        phase: 'downloading',
        httpStatus: 403,
        attempt: 2,
        maxAttempts: 3,
      },
      trace: [
        {phaseKey: 'prep', tsSec: 0, tag: 'PREP', code: 'PREP_RESOLVE', pct: 5, msg: 'Probing'},
        {phaseKey: 'dl', tsSec: 1.2, tag: 'DL', code: 'HLS_SEG_DL', pct: 38, msg: 'Segment 3/12'},
      ],
    };

    saveLastJobTelemetry(sample);
    assert.ok(store.has(JOB_TELEMETRY_KEY));
    const loaded = loadLastJobTelemetry();
    assert.deepEqual(loaded, sample);

    // Corrupt JSON returns null gracefully
    store.set(JOB_TELEMETRY_KEY, '{broken-json');
    assert.equal(loadLastJobTelemetry(), null);

    // 60-entry trace stored manually gets clamped to last 40 on load
    const oversizedTrace = Array.from({length: 60}, (_, i) => ({
      phaseKey: `p_${i}`,
      tsSec: i,
      tag: 'DL',
      code: `CODE_${i}`,
      pct: i,
      msg: `Msg ${i}`,
    }));
    store.set(JOB_TELEMETRY_KEY, JSON.stringify({...sample, trace: oversizedTrace}));
    const clamped = loadLastJobTelemetry();
    assert.ok(clamped);
    assert.equal(clamped.trace.length, 40);
    assert.equal(clamped.trace[0].code, 'CODE_20');
    assert.equal(clamped.trace[39].code, 'CODE_59');

    clearLastJobTelemetry();
    assert.equal(store.has(JOB_TELEMETRY_KEY), false);
    assert.equal(loadLastJobTelemetry(), null);
  });
});

test('3. formatJobTelemetryReport formats structured job trace and redacts tokens and Android storage paths', () => {
  const report = formatJobTelemetryReport({
    id: 'JOB-test1',
    startedAt: 1734560000000,
    endedAt: 1734560003421,
    status: 'failed',
    title: 'Download https://cdn.example.com/v.mp4?token=abc',
    reportCode: 'DL-AB12',
    error: 'Authorization: Bearer secret123 failed writing /storage/emulated/0/Movies/a.mp4',
    meta: {
      selectedEngine: 'builtin',
      activeEngine: 'ytdlp_native',
      phase: 'downloading',
      httpStatus: 403,
      attempt: 2,
      maxAttempts: 3,
      bytesLoaded: 12.3 * 1024 * 1024,
      bytesTotal: 100 * 1024 * 1024,
      speedBps: 2.1 * 1024 * 1024,
      concurrency: 4,
      segmentsDone: 3,
      segmentsTotal: 12,
      platform: 'android',
      sourceDomain: 'example.com',
    },
    trace: [
      {phaseKey: 'prep', tsSec: 0, tag: 'PREP', code: 'PREP_RESOLVE', pct: 5, msg: 'Resolving URL'},
      {
        phaseKey: 'dl',
        tsSec: 1.2,
        tag: 'DL',
        code: 'HLS_SEG_DL',
        pct: 38,
        msg: 'Writing /storage/emulated/0/Movies/a.mp4 with Bearer secret123',
      },
    ],
  });

  assert.ok(report.includes('MORPH TEKNİK İŞLEM İZİ'), 'Expected report banner');
  assert.ok(report.includes('DL-AB12'), 'Expected reportCode');
  assert.ok(report.includes('builtin -> ytdlp_native'), 'Expected engine chain');
  assert.ok(report.includes('HTTP 403'), 'Expected HTTP status');
  assert.ok(report.includes('[HLS_SEG_DL]'), 'Expected stage code in trace');
  assert.ok(report.includes('<path>'), 'Expected masked <path> placeholder');
  assert.equal(report.includes('secret123'), false, 'Bearer secret must not leak');
  assert.equal(report.includes('?token=abc'), false, 'Query token must not leak');
  assert.equal(report.includes('/storage/emulated/0/Movies/a.mp4'), false, 'Device file path must not leak');
});

test('4. JobOverlay.tsx wires jobTelemetry helpers while preserving step parsers and existing telemetry contracts', () => {
  const src = read('src/components/JobOverlay.tsx');
  assert.ok(src.includes('appendJobTrace'), 'JobOverlay must use appendJobTrace');
  assert.ok(src.includes('saveLastJobTelemetry'), 'JobOverlay must persist via saveLastJobTelemetry');
  assert.ok(src.includes('loadLastJobTelemetry'), 'JobOverlay must hydrate via loadLastJobTelemetry');
  assert.ok(src.includes('formatJobTelemetryReport'), 'JobOverlay must copy via formatJobTelemetryReport');
  assert.ok(src.includes('Teknik izi kopyala'), 'JobOverlay must expose copy trace aria-label');
  assert.ok(src.includes('reportCode'), 'JobOverlay must surface reportCode');
  assert.ok(src.includes('function parseStepTelemetry'), 'parseStepTelemetry must stay intact');
  assert.ok(src.includes('function getStageCodeTag'), 'getStageCodeTag must stay intact');
  assert.ok(src.includes('İşlem Hızı') && src.includes('const prepSpan = isDl ? 0.14 : 0.08;'));
  assert.equal(
    /if\s*\(!isRunning\)\s*\{[\s\S]{0,260}traceLogsRef\.current\s*=\s*\[\];/.test(src),
    false,
    'JobOverlay must not wipe traceLogsRef when transitioning out of running'
  );
});

test('5. AdminPanel.tsx keeps Technical Telemetry toggle behavior untouched', () => {
  const adminSrc = read('src/components/AdminPanel.tsx');
  assert.ok(adminSrc.includes('devJobTechnicalMode: next'));
  assert.ok(adminSrc.includes("expJobDetailLevel: next\n                          ? 'technical'") || /expJobDetailLevel:\s*next\s*\?\s*'technical'/.test(adminSrc));
  assert.ok(adminSrc.includes('Teknik Telemetri'));
});

test('6. jobTelemetry.ts has no Capacitor or React imports', () => {
  const src = read('src/engine/jobTelemetry.ts');
  assert.equal(/@capacitor\//.test(src), false, 'jobTelemetry.ts must not import @capacitor/*');
  assert.equal(/from\s+['"]react['"]/.test(src), false, 'jobTelemetry.ts must not import react');
});
