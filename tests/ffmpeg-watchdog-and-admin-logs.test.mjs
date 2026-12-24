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
  redactAdminErrorText,
  recordAdminError,
  getAdminErrorLogs,
  clearAdminErrorLogs,
  subscribeAdminErrorLogs,
  extractErrorDiagnostics,
  formatAdminErrorEntryText,
  formatAdminErrorLogsReport,
  buildAdminErrorLogsFilename,
  formatAdminErrorLogsJson,
} = await tsImport('../src/engine/adminErrorLog.ts', import.meta.url);

function withMockWindow(fn) {
  const prevWindow = globalThis.window;
  const store = new Map();
  const listeners = new Map();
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
    addEventListener: (ev, cb) => {
      const set = listeners.get(ev) || new Set();
      set.add(cb);
      listeners.set(ev, set);
    },
    removeEventListener: (ev, cb) => {
      listeners.get(ev)?.delete(cb);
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

test('adminErrorLog.ts redacts secrets, enforces 50-entry ring buffer, extracts codes, and formats reports', async () => {
  await withMockWindow((store) => {
    clearAdminErrorLogs();
    assert.equal(getAdminErrorLogs().length, 0);

    const redacted = redactAdminErrorText(
      'Authorization: Bearer super_secret_tok123 https://x.test/v?token=abc123&cookie=xyz secret="myPass"'
    );
    assert.ok(!redacted.includes('super_secret_tok123'), 'Bearer token must be redacted');
    assert.ok(!redacted.includes('abc123'), 'Query token must be redacted');
    assert.ok(!redacted.includes('myPass'), 'JSON/key secret must be redacted');

    let notifyCount = 0;
    const unsub = subscribeAdminErrorLogs(() => {
      notifyCount += 1;
    });

    for (let i = 0; i < 55; i += 1) {
      recordAdminError({
        level: i % 2 === 0 ? 'error' : 'warn',
        source: 'video_studio',
        code: `TEST_ERR_${i}`,
        engine: 'native',
        stage: 'video_studio:encode',
        rc: i,
        message: `Failure #${i} Bearer tok_${i}`,
        command: `ffmpeg -i input.mp4?key=secret_${i} out.mp4`,
        logTail: [`line A ${i}`, `Error line ${i}`],
      });
    }
    unsub();

    assert.equal(notifyCount, 55, 'Subscribers must be notified on each recorded entry');
    const logs = getAdminErrorLogs();
    assert.equal(logs.length, 50, 'Ring buffer must cap persisted logs at 50 entries');
    assert.equal(logs[0].code, 'TEST_ERR_54', 'Newest entry must be first');
    assert.ok(!logs[0].message.includes('tok_54'), 'Persisted message must redact tokens');
    assert.ok(!String(logs[0].command || '').includes('secret_54'), 'Persisted command must redact keys');
    assert.ok(store.has('morph_admin_error_logs_v1'), 'Logs must persist under morph_admin_error_logs_v1');

    const text = formatAdminErrorEntryText(logs[0]);
    assert.ok(text.includes('[TEST_ERR_54]') && text.includes('rc=54') && text.includes('engine=native'));
    const report = formatAdminErrorLogsReport(logs.slice(0, 2));
    assert.ok(report.includes('TEST_ERR_54') && report.includes('TEST_ERR_53'));

    const diagTimeout = extractErrorDiagnostics(new Error('FFmpeg işlemi zaman aşımına uğradı.'));
    assert.equal(diagTimeout.code, 'FFMPEG_TIMEOUT');

    const diagStructured = extractErrorDiagnostics({
      code: 'native_ffmpeg_rc_1',
      rc: 1,
      engine: 'native',
      stage: 'video_studio:overlay',
      message: 'Mux failure',
      logTail: ['[libx264] failed'],
    });
    assert.equal(diagStructured.code, 'NATIVE_FFMPEG_RC_1');
    assert.equal(diagStructured.rc, 1);
    assert.equal(diagStructured.engine, 'native');

    clearAdminErrorLogs();
    assert.equal(getAdminErrorLogs().length, 0);
  });
});

test('MorphEnginesPlugin.java ffmpegRun injects -nostdin, flushes \\r/\\n progress immediately, and checks cancellation', () => {
  const javaSrc = read('scripts/android-plugin/MorphEnginesPlugin.java');
  const start = javaSrc.indexOf('public void ffmpegRun(PluginCall call)');
  assert.ok(start > -1, 'MorphEnginesPlugin.java must define ffmpegRun');
  const nextMethod = javaSrc.indexOf('@PluginMethod', start + 40);
  const slice = nextMethod > start ? javaSrc.slice(start, nextMethod) : javaSrc.slice(start);

  assert.ok(slice.includes('"-nostdin"'), 'ffmpegRun must prepend -nostdin so FFmpeg never stalls waiting on stdin');
  assert.ok(
    slice.includes("ch == '\\r' || ch == '\\n'"),
    'ffmpegRun must flush progress lines on both \\r and \\n instead of BufferedReader.readLine()'
  );
  assert.ok(
    slice.includes('cancelledFfmpegIds.contains(jobId)'),
    'ffmpegRun must reject cleanly if job was cancelled'
  );
});

test('nativeBridge.ts exports NativeFfmpegError with rc, code, logTail, command, and isBinaryMissing', async () => {
  const src = read('src/engine/nativeBridge.ts');
  assert.ok(src.includes('export class NativeFfmpegError extends Error'));
  assert.ok(src.includes('rc?: number'));
  assert.ok(src.includes('code: string'));
  assert.ok(src.includes('logTail: string[]'));
  assert.ok(src.includes('isBinaryMissing: boolean'));
  assert.ok(src.includes('throw new NativeFfmpegError'));
  const {NativeFfmpegError} = await tsImport('../src/engine/nativeBridge.ts', import.meta.url);
  const err = new NativeFfmpegError('Mux failed', {
    code: 'NATIVE_FFMPEG_RC_1',
    rc: 1,
    logTail: ['line1'],
    command: 'ffmpeg -i in.mp4 out.mp4',
    isBinaryMissing: false,
  });
  assert.equal(err.code, 'NATIVE_FFMPEG_RC_1');
  assert.equal(err.rc, 1);
  assert.equal(err.engine, 'native');
  assert.equal(err.isBinaryMissing, false);
  assert.deepEqual(err.logTail, ['line1']);
});

test('ffmpegOps.ts enforces 180s inactivity watchdog, 45m ceiling, Studio HW->libx264 fallback, coded diagnostics, and QA-DIAG dev guards', () => {
  const src = read('src/engine/ffmpegOps.ts');
  assert.ok(src.includes('export class FfmpegCodedError extends Error'));
  assert.ok(src.includes('stallTimeoutMs'), 'execFfmpegWithWatchdog must track stall inactivity');
  assert.ok(src.includes('180_000'), 'Default inactivity watchdog must allow 3 minutes (180_000 ms)');
  assert.ok(src.includes('45 * 60 * 1000'), 'Max total runtime ceiling must allow up to 45 minutes');
  assert.ok(src.includes('execAbortCtrl.signal'), 'Watchdog timeout must propagate abort signal to ffmpeg.exec');
  assert.ok(src.includes('FFMPEG_STALL_TIMEOUT') && src.includes('FFMPEG_MAX_TIMEOUT'));
  assert.ok(src.includes('HW_CODEC_FALLBACK'), 'Studio h264_mediacodec probe must fall back to libx264 cleanly');
  assert.ok(src.includes('failStudioStage'), 'Studio errors must attach stage and diagnostic codes');
  assert.ok(src.includes('XFADE_FALLBACK_CONCAT'), 'xfade fallback must record diagnostic warning');
  assert.ok(src.includes('aresample=44100,asetrate=44100*'));
  assert.ok(src.includes('areverse,afade=t=in:st=0:d='));

  const lines = src.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].includes('[QA-DIAG]') && /console\.(info|warn|log)\(/.test(lines[i])) {
      const windowText = lines.slice(Math.max(0, i - 3), i + 1).join('\n');
      assert.ok(
        windowText.includes('import.meta.env.DEV'),
        `[QA-DIAG] log at src/engine/ffmpegOps.ts:${i + 1} must be guarded by import.meta.env.DEV`
      );
    }
  }
});

test('Android foreground notification service & WakeLock cover Video Editor and FFmpeg background runs cleanly', () => {
  const javaSrc = read('scripts/android-plugin/MorphEnginesPlugin.java');
  const prepSrc = read('scripts/prepare-android.mjs');
  const bridgeSrc = read('src/engine/nativeBridge.ts');
  const appSrc = read('src/App.tsx');

  assert.ok(prepSrc.includes('MorphEnginesPlugin.cancelAllActiveJobs()'));
  assert.ok(prepSrc.includes('intent.getStringExtra("title")'));
  assert.ok(prepSrc.includes('intent.getStringExtra("completeTitle")'));

  assert.ok(javaSrc.includes('public static void cancelAllActiveJobs()'));
  assert.ok(javaSrc.includes('public void bgJobNotificationStart(PluginCall call)'));
  assert.ok(javaSrc.includes('public void bgJobNotificationProgress(PluginCall call)'));
  assert.ok(javaSrc.includes('public void bgJobNotificationComplete(PluginCall call)'));
  assert.ok(javaSrc.includes('public void bgJobNotificationStop(PluginCall call)'));
  assert.ok(javaSrc.includes('acquireWakeLockSafe(appCtx, "ffmpeg")'));

  assert.ok(bridgeSrc.includes('startNativeBgJobNotification'));
  assert.ok(bridgeSrc.includes('updateNativeBgJobNotification'));
  assert.ok(bridgeSrc.includes('completeNativeBgJobNotification'));
  assert.ok(bridgeSrc.includes('stopNativeBgJobNotification'));
  assert.ok(bridgeSrc.includes('onNativeBgJobCancelled'));

  assert.ok(appSrc.includes('startNativeBgJobNotification'));
  assert.ok(appSrc.includes('onNativeBgJobCancelled'));
});

test('AdminPanel displays error logs exclusively (no GodMode strings, no leak to SettingsScreen)', () => {
  const adminSrc = read('src/components/AdminPanel.tsx');
  const settingsSrc = read('src/components/SettingsScreen.tsx');
  const mainSrc = read('src/main.tsx');
  const appSrc = read('src/App.tsx');

  assert.ok(adminSrc.includes("'Hata Kayıtları'"), 'AdminPanel must render Hata Kayıtları');
  assert.ok(!adminSrc.includes('Kodlu Hata Kayıtları'), 'AdminPanel heading must stay concise as Hata Kayıtları');
  assert.ok(adminSrc.includes('formatAdminErrorLogsReport') && adminSrc.includes('clearAdminErrorLogs'));
  assert.ok(mainSrc.includes('installGlobalAdminErrorListeners()') && mainSrc.includes('REACT_BOUNDARY_CRASH'));
  assert.ok(appSrc.includes('extractErrorDiagnostics') && appSrc.includes('reportCode: diag.code'));

  assert.ok(!/godmode/i.test(adminSrc), 'AdminPanel must never contain GodMode');
  assert.ok(!/godmode/i.test(settingsSrc), 'SettingsScreen must never contain GodMode');
  assert.ok(!settingsSrc.includes('adminErrorLog'), 'SettingsScreen must never leak admin error logs');
});

test('Local jobs display Process Speed via metadata (clean notifications) and transition prepare->process cleanly', () => {
  const ffSrc = read('src/engine/ffmpegOps.ts');
  const jobSrc = read('src/components/JobOverlay.tsx');
  const appSrc = read('src/App.tsx');
  const javaSrc = read('scripts/android-plugin/MorphEnginesPlugin.java');

  assert.ok(!ffSrc.includes('liveSpeedBadge'), 'formatStudioStepText must not inject FFmpeg 0.xx speed into step');
  assert.ok(ffSrc.includes('liveProcessSpeed') && ffSrc.includes('processSpeedText'), 'ffmpegOps must report processSpeedText via metadata');
  assert.ok(ffSrc.includes('let passActive = false;'), 'prep probes must not prematurely jump into process pass');
  assert.ok(ffSrc.includes('getPostPassRange'), 'downstream passes must allocate contiguous progress ranges');
  assert.ok(jobSrc.includes('const prepSpan = isDl ? 0.14 : 0.08;'), 'prepare stage pct must scale smoothly to process boundary');
  assert.ok(
    jobSrc.includes("İşlem Hızı") && jobSrc.includes("'Process Speed'") && jobSrc.includes('localSpeedDisplay'),
    'JobOverlay must display İşlem Hızı / Process Speed instead of duplicate Stage tile'
  );
  assert.ok(!appSrc.includes("step.match(/(\\d+(?:\\.\\d+)?x)\\b/i)"), 'video_studio notification must not pass FFmpeg x speed');
  assert.ok(!javaSrc.includes('String spdTxt = sm.find()'), 'ffmpegRun notification must pass null instead of FFmpeg x speed');
});

test('Video Editor layout sizing (6px default padding, 0-24px range, equal Play button) and single-pass FFmpeg optimizations stay intact', () => {
  const modelsSrc = read('src/data/models.ts');
  const previewSrc = read('src/components/VideoEditor/PreviewMonitor.tsx');
  const ffSrc = read('src/engine/ffmpegOps.ts');
  const editorSrc = read('src/components/VideoEditor.tsx');

  assert.ok(
    modelsSrc.includes('timelineSidePadding: {min: 0, max: 24, step: 1, def: 6}'),
    'timelineSidePadding bounds must default to 6px with 0-24px range'
  );
  assert.ok(!previewSrc.includes('playBtnSizeClass'), 'Play/Pause button must match sibling transport button sizing');
  assert.ok(ffSrc.includes('canFuseSinglePass') && ffSrc.includes('fusedFxAndOverlaysInMain'), 'FFmpeg Video Studio must fuse eligible single-clip exports into one pass');
  assert.ok(ffSrc.includes("'-bf', '0'") && ffSrc.includes('stallTimeoutMs: 45_000'), 'MediaCodec HW encode must include -bf 0 and 45s warmup probe');
  assert.ok(editorSrc.includes('renderCroppedTextClipPng') && editorSrc.includes('NATIVE_FFMPEG_OUT_ANIMS'), 'VideoEditor must use tight cropped text PNGs and native out/loop expressions');
});

test('Native FFmpeg libexpat.so.1 linker fix, FFMPEG_NATIVE_LINK_ERR classification, and AdminPanel clear/export UX', async () => {
  const javaSrc = read('scripts/android-plugin/MorphEnginesPlugin.java');
  const bridgeSrc = read('src/engine/nativeBridge.ts');
  const ffSrc = read('src/engine/ffmpegOps.ts');
  const adminSrc = read('src/components/AdminPanel.tsx');

  // 1. Android native plugin initializes both YoutubeDL (python/usr/lib -> libexpat.so.1) & FFmpeg and probes linking
  assert.ok(javaSrc.includes('buildNativeFfmpegLdLibraryPath'), 'MorphEnginesPlugin must use unified LD_LIBRARY_PATH builder');
  assert.ok(javaSrc.includes('probeNativeFfmpegBinaryError'), 'MorphEnginesPlugin must verify native FFmpeg with -version probe');
  const ensureStart = javaSrc.indexOf('private synchronized File ensureNativeFfmpegReady');
  const ensureSlice = javaSrc.slice(ensureStart, ensureStart + 2500);
  assert.ok(
    ensureSlice.includes('YoutubeDL.getInstance().init(appCtx)') &&
      ensureSlice.includes('FFmpeg.getInstance().init(appCtx)'),
    'ensureNativeFfmpegReady must initialize both YoutubeDL and FFmpeg packages so libexpat.so.1 is unpacked'
  );

  // 2. Linker error classification across nativeBridge, ffmpegOps, and adminErrorLog
  const {isNativeFfmpegLinkerErrorText} = await tsImport('../src/engine/nativeBridge.ts', import.meta.url);
  const sampleLinkerErr =
    'CANNOT LINK EXECUTABLE "/data/app/lib/arm64/libffmpeg.so": library "libexpat.so.1" not found';
  assert.equal(isNativeFfmpegLinkerErrorText(sampleLinkerErr), true);
  assert.equal(isNativeFfmpegLinkerErrorText('ffmpeg normal progress frame=10'), false);

  const diagLink = extractErrorDiagnostics(new Error(sampleLinkerErr));
  assert.equal(diagLink.code, 'FFMPEG_NATIVE_LINK_ERR');

  assert.ok(bridgeSrc.includes('isLinkerError: boolean') && bridgeSrc.includes('FFMPEG_NATIVE_LINK_ERR'));
  assert.ok(ffSrc.includes('probeNativeFfmpegAvailable()') && ffSrc.includes('nativeUnavailableForSession'));
  assert.ok(ffSrc.includes('isNativeLinkFailure'), 'Studio HW fallback must classify linker crashes as FFMPEG_NATIVE_LINK_ERR instead of HW_CODEC_FALLBACK');

  // 3. Admin error log TXT/JSON filename, JSON formatter, multi-key clear, and AdminPanel inline clear + export UI
  const fixedDate = new Date(2026, 11, 18, 9, 5, 7);
  assert.equal(buildAdminErrorLogsFilename('txt', fixedDate), 'morph-logs-2026-12-18-09-05-07.txt');
  assert.equal(buildAdminErrorLogsFilename('json', fixedDate), 'morph-logs-2026-12-18-09-05-07.json');

  await withMockWindow((store) => {
    store.set('morph.logs', '[{"legacy":true}]');
    recordAdminError({
      source: 'native',
      code: 'FFMPEG_NATIVE_LINK_ERR',
      engine: 'native',
      rc: 1,
      message: sampleLinkerErr,
    });
    const jsonText = formatAdminErrorLogsJson();
    const parsed = JSON.parse(jsonText);
    assert.equal(parsed.app, 'MorphMobile');
    assert.equal(parsed.count, 1);
    assert.equal(parsed.entries[0].code, 'FFMPEG_NATIVE_LINK_ERR');

    clearAdminErrorLogs();
    assert.equal(getAdminErrorLogs().length, 0);
    assert.equal(store.has('morph_admin_error_logs_v1'), false);
    assert.equal(store.has('morph.logs'), false);
  });

  assert.ok(
    adminSrc.includes('downloadAdminErrorLogsFile') && adminSrc.includes('shareAdminErrorLogsFile'),
    'AdminPanel must wire TXT/JSON download and Share actions'
  );
  assert.ok(
    adminSrc.includes('confirmClearErrors') &&
      adminSrc.includes('<Check className="h-3.5 w-3.5" />') &&
      adminSrc.includes('<X className="h-3.5 w-3.5" />'),
    'AdminPanel must render inline Check/X icon-only confirmation next to clear button'
  );

  // 4. Native FFmpeg hardware encoder (h264_mediacodec) automatic software fallback to libx264
  assert.ok(
    javaSrc.includes('usesHardwareVideoEncoderOrAccel') &&
      javaSrc.includes('buildSoftwareFallbackFfmpegArgs') &&
      javaSrc.includes('resolveFfmpegOutputFileInWorkDir'),
    'MorphEnginesPlugin must provide HW->SW fallback arg rewriting and output file size verification'
  );
  const swStart = javaSrc.indexOf('private static List<String> buildSoftwareFallbackFfmpegArgs');
  const swSlice = javaSrc.slice(swStart, swStart + 2000);
  assert.ok(
    swSlice.includes('"libx264"') &&
      swSlice.includes('"veryfast"') &&
      swSlice.includes('"23"') &&
      swSlice.includes('"yuv420p"') &&
      swSlice.includes('"-hwaccel"'),
    'buildSoftwareFallbackFfmpegArgs must replace h264_mediacodec with libx264 -preset veryfast -crf 23 -pix_fmt yuv420p and strip -hwaccel'
  );
  assert.ok(
    javaSrc.includes('withSoftwareEncoderFallback') &&
      javaSrc.includes('runInternalNativeFfmpegWithProgressOnce') &&
      javaSrc.includes('Yazılım kodlayıcıya geçiliyor'),
    'Both runInternalNativeFfmpegWithProgress and ffmpegRun must automatically retry with withSoftwareEncoderFallback when HW encoder fails'
  );

  // 5. Hardware acceleration setting defaults to OFF (libx264 first) and is exposed in Settings
  const libDbSrc = read('src/engine/libraryDb.ts');
  const proTabSrc = read('src/components/SettingsProTab.tsx');
  assert.ok(
    libDbSrc.includes('veHardwareEncodeEnabled: false') &&
      libDbSrc.includes('veHardwareEncodeDefaultOffV1'),
    'veHardwareEncodeEnabled must default to false with one-time migration'
  );
  assert.ok(
    ffSrc.includes("const useHwCodec = options.useHwCodec === '1';"),
    'ffmpegOps must default useHwCodec to false unless explicitly enabled'
  );
  assert.ok(
    proTabSrc.includes("'Donanım hızlandırma'") && proTabSrc.includes("'Hardware acceleration'"),
    'Settings must expose Hardware acceleration toggle'
  );

  assert.ok(
    libDbSrc.includes('dlRecommendedEngineGlow: true') &&
      libDbSrc.includes('dlRecommendedGlowDefaultOnV1'),
    'dlRecommendedEngineGlow must default to true with one-time migration'
  );

  // 6. Error Logs card actions stay icon-only on a single non-wrapping row below the heading
  assert.ok(
    adminSrc.includes('<FileText className="h-3.5 w-3.5" />') &&
      adminSrc.includes('<FileJson className="h-3.5 w-3.5" />') &&
      adminSrc.includes('mt-2 flex flex-nowrap items-center gap-1.5'),
    'Error Logs header actions must render below the heading as single-row icon-only buttons'
  );
});

