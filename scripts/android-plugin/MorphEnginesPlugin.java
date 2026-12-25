package com.morphstudio.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.Dialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaMetadataRetriever;
import android.media.MediaMuxer;
import android.media.MediaScannerConnection;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.os.PowerManager;
import android.database.Cursor;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.text.InputType;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewParent;
import android.view.Window;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.MediaController;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.VideoView;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.yausername.ffmpeg.FFmpeg;
import com.yausername.youtubedl_android.YoutubeDL;
import com.yausername.youtubedl_android.YoutubeDLRequest;
import com.yausername.youtubedl_android.YoutubeDLResponse;
import java.io.BufferedInputStream;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.EOFException;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.lang.ref.WeakReference;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.net.URL;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.SecureRandom;
import javax.crypto.AEADBadTagException;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.Semaphore;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import javax.crypto.Cipher;
import javax.crypto.spec.IvParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import javax.annotation.Nonnull;
import kotlin.Unit;
import org.json.JSONArray;
import org.json.JSONObject;
import org.schabi.newpipe.extractor.Image;
import org.schabi.newpipe.extractor.InfoItem;
import org.schabi.newpipe.extractor.MediaFormat;
import org.schabi.newpipe.extractor.NewPipe;
import org.schabi.newpipe.extractor.downloader.Downloader;
import org.schabi.newpipe.extractor.downloader.Request;
import org.schabi.newpipe.extractor.downloader.Response;
import org.schabi.newpipe.extractor.exceptions.ReCaptchaException;
import org.schabi.newpipe.extractor.localization.Localization;
import org.schabi.newpipe.extractor.playlist.PlaylistInfo;
import org.schabi.newpipe.extractor.stream.AudioStream;
import org.schabi.newpipe.extractor.stream.StreamInfo;
import org.schabi.newpipe.extractor.stream.StreamInfoItem;
import org.schabi.newpipe.extractor.stream.VideoStream;

@CapacitorPlugin(name = "MorphEngines")
public class MorphEnginesPlugin extends Plugin {

    private static final String USER_AGENT =
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";
    private static final String PREFS_NAME = "morph_engines_native_prefs";
    private static final String KEY_YTDLP_READY = "ytdlp_ready";
    // 9 MB Range window avoids YouTube CDN bandwidth throttling on DASH streams
    private static final long RANGE_CHUNK_BYTES = 9L * 1024L * 1024L;

    private final ExecutorService executor = Executors.newCachedThreadPool();
    private final ExecutorService snifferProbeExecutor = Executors.newFixedThreadPool(2);
    private final ConcurrentHashMap<String, AtomicBoolean> newPipeJobs = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, ExecutorService> newPipePools = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Set<HttpURLConnection>> activeProcessConns = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, AtomicBoolean> diskJobs = new ConcurrentHashMap<>();
    private final Set<String> activeYtDlpIds = Collections.newSetFromMap(new ConcurrentHashMap<>());
    private final ConcurrentHashMap<String, AtomicBoolean> ytDlpCancelFlags = new ConcurrentHashMap<>();
    private final Set<String> activeHlsStageKeys = Collections.newSetFromMap(new ConcurrentHashMap<>());
    private final ConcurrentHashMap<String, CachedHlsManifest> cachedHlsManifests = new ConcurrentHashMap<>();
    private final List<WeakReference<Dialog>> activeDialogs = Collections.synchronizedList(new ArrayList<>());
    private final List<WeakReference<WebView>> activeWebViews = Collections.synchronizedList(new ArrayList<>());
    private static final AtomicInteger activeFgDownloads = new AtomicInteger(0);
    private static final AtomicInteger activeJsBgNotifs = new AtomicInteger(0);
    private static final AtomicLong lastNotifProgressMs = new AtomicLong(0L);
    private static volatile WeakReference<MorphEnginesPlugin> activePluginRef = new WeakReference<>(null);
    private static final AtomicBoolean notifPermissionRequested = new AtomicBoolean(false);
    private volatile boolean newPipeInitialized = false;
    private volatile boolean ytDlpInitialized = false;
    private volatile JSObject pendingSharePayload = null;
    private volatile int lastProcessedShareIntentId = 0;

    @Override
    public void load() {
        super.load();
        activePluginRef = new WeakReference<>(this);
        Context ctx = getContext();
        if (ctx != null) {
            final Context appCtx = ctx.getApplicationContext();
            executor.execute(() -> cleanupOrphanMorphParts(appCtx));
        }
        Activity act = getActivity();
        if (act != null && act.getIntent() != null) {
            captureShareIntent(act.getIntent(), false);
        }
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (intent != null) {
            Activity act = getActivity();
            if (act != null) {
                act.setIntent(intent);
            }
            captureShareIntent(intent, true);
        }
    }

    @PluginMethod
    public void minimizeApp(PluginCall call) {
        Activity act = getActivity();
        if (act != null) {
            act.runOnUiThread(() -> {
                try {
                    act.moveTaskToBack(true);
                } catch (Throwable ignored) {
                }
            });
        }
        JSObject ret = new JSObject();
        ret.put("minimized", true);
        call.resolve(ret);
    }

    private void requestNotificationPermissionIfNeeded() {
        activePluginRef = new WeakReference<>(this);
        if (Build.VERSION.SDK_INT < 33) return;
        Activity act = getActivity();
        if (act == null) return;
        try {
            if (act.checkSelfPermission("android.permission.POST_NOTIFICATIONS")
                == android.content.pm.PackageManager.PERMISSION_GRANTED) {
                return;
            }
            android.content.SharedPreferences sp = act.getApplicationContext()
                .getSharedPreferences("morph_engine_prefs", Context.MODE_PRIVATE);
            if (sp.getBoolean("notif_perm_prompted", false)) {
                return;
            }
            if (notifPermissionRequested.compareAndSet(false, true)) {
                sp.edit().putBoolean("notif_perm_prompted", true).apply();
                act.runOnUiThread(() -> {
                    try {
                        act.requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 7409);
                    } catch (Throwable ignored) {
                    }
                });
            }
        } catch (Throwable ignored) {
        }
    }

    public static void cancelAllActiveDownloads() {
        MorphEnginesPlugin inst = activePluginRef != null ? activePluginRef.get() : null;
        if (inst == null) return;
        for (Map.Entry<String, AtomicBoolean> entry : inst.newPipeJobs.entrySet()) {
            entry.getValue().set(true);
            inst.abortProcessResources(entry.getKey());
        }
        for (Map.Entry<String, AtomicBoolean> entry : inst.diskJobs.entrySet()) {
            entry.getValue().set(true);
            inst.abortProcessResources(entry.getKey());
        }
        for (Map.Entry<String, AtomicBoolean> entry : inst.ytDlpCancelFlags.entrySet()) {
            entry.getValue().set(true);
            inst.abortProcessResources(entry.getKey());
        }
        for (String procId : new ArrayList<>(inst.activeYtDlpIds)) {
            try {
                YoutubeDL.getInstance().destroyProcessById(procId);
            } catch (Throwable ignored) {
            }
            try {
                YoutubeDL.getInstance().destroyProcessById(procId + "-pair");
            } catch (Throwable ignored) {
            }
            inst.abortProcessResources(procId);
        }
    }

    public static void cancelAllActiveJobs() {
        cancelAllActiveDownloads();
        MorphEnginesPlugin inst = activePluginRef != null ? activePluginRef.get() : null;
        if (inst == null) return;
        for (Map.Entry<String, Process> entry : new ArrayList<>(inst.activeFfmpegProcs.entrySet())) {
            String fId = entry.getKey();
            Process p = entry.getValue();
            if (fId != null) inst.cancelledFfmpegIds.add(fId);
            if (p != null) {
                try {
                    p.destroyForcibly();
                } catch (Throwable ignored) {
                }
            }
            inst.activeFfmpegProcs.remove(fId);
        }
        try {
            inst.notifyListeners("bgJobCancelled", new JSObject());
        } catch (Throwable ignored) {
        }
    }

    private static final class CachedHlsManifest {
        final String body;
        final long storedAtMs;
        CachedHlsManifest(String body, long storedAtMs) {
            this.body = body;
            this.storedAtMs = storedAtMs;
        }
    }

    private void putCachedHlsManifest(String urlStr, String body) {
        if (urlStr == null || urlStr.isEmpty() || body == null) return;
        String trimmed = body.trim();
        boolean isHls = trimmed.startsWith("#EXTM3U");
        boolean isMpd = trimmed.contains("<MPD") || trimmed.contains("<mpd");
        if ((!isHls && !isMpd) || trimmed.length() > 1_500_000) return;
        if (cachedHlsManifests.size() >= 24) {
            long oldestTs = Long.MAX_VALUE;
            String oldestKey = null;
            for (Map.Entry<String, CachedHlsManifest> e : cachedHlsManifests.entrySet()) {
                if (e.getValue().storedAtMs < oldestTs) {
                    oldestTs = e.getValue().storedAtMs;
                    oldestKey = e.getKey();
                }
            }
            if (oldestKey != null) cachedHlsManifests.remove(oldestKey);
        }
        cachedHlsManifests.put(urlStr, new CachedHlsManifest(body, System.currentTimeMillis()));
    }

    private String getCachedHlsManifest(String urlStr) {
        if (urlStr == null || urlStr.isEmpty()) return null;
        CachedHlsManifest entry = cachedHlsManifests.get(urlStr);
        if (entry == null) return null;
        if (System.currentTimeMillis() - entry.storedAtMs > 20L * 60L * 1000L) {
            cachedHlsManifests.remove(urlStr);
            return null;
        }
        return entry.body;
    }

    private interface ByteProgressListener {
        void onProgress(long downloadedBytes, long totalBytes);
    }

    private interface RateLimitStatusListener {
        void onNotice(String message);
    }

    private static final class HttpStatusException extends IOException {
        final int statusCode;
        final long retryAfterMs;
        HttpStatusException(int statusCode, long retryAfterMs) {
            super("HTTP " + statusCode);
            this.statusCode = statusCode;
            this.retryAfterMs = retryAfterMs;
        }
    }

    private void registerProcessConn(String processId, HttpURLConnection conn) {
        if (processId == null || processId.isEmpty() || conn == null) return;
        activeProcessConns
            .computeIfAbsent(processId, k -> Collections.synchronizedSet(new HashSet<>()))
            .add(conn);
    }

    private void unregisterProcessConn(String processId, HttpURLConnection conn) {
        if (processId == null || processId.isEmpty() || conn == null) return;
        Set<HttpURLConnection> set = activeProcessConns.get(processId);
        if (set != null) set.remove(conn);
    }

    private void abortProcessResources(String processId) {
        if (processId == null || processId.isEmpty()) return;
        ExecutorService pool = newPipePools.remove(processId);
        if (pool != null) {
            try { pool.shutdownNow(); } catch (Exception ignored) {}
        }
        Set<HttpURLConnection> set = activeProcessConns.remove(processId);
        if (set != null) {
            List<HttpURLConnection> snapshot;
            synchronized (set) {
                snapshot = new ArrayList<>(set);
                set.clear();
            }
            for (HttpURLConnection c : snapshot) {
                if (c != null) {
                    executor.execute(() -> {
                        try { c.disconnect(); } catch (Exception ignored) {}
                    });
                }
            }
        }
    }

    private static final class HlsRateLimiter {
        final String processId;
        private final Semaphore sequentialGate = new Semaphore(1);
        private final Object paceLock = new Object();
        private final AtomicBoolean throttled;
        private final AtomicLong cooldownUntilMs = new AtomicLong(0L);
        private final AtomicLong adaptiveGapMs = new AtomicLong(240L);
        private final AtomicInteger consecutiveSuccess = new AtomicInteger(0);
        private final AtomicLong lastNoticeMs = new AtomicLong(0L);
        private final RateLimitStatusListener statusListener;
        private long nextPaceSlotMs = 0L;

        HlsRateLimiter(String processId, boolean startThrottled, RateLimitStatusListener statusListener) {
            this.processId = processId;
            this.throttled = new AtomicBoolean(startThrottled);
            this.statusListener = statusListener;
        }

        boolean isThrottled() {
            return throttled.get();
        }

        boolean enterSequentialIfThrottled(AtomicBoolean cancelFlag) throws InterruptedException {
            while (true) {
                if (cancelFlag != null && cancelFlag.get()) throw new InterruptedException("Cancelled");
                long now = System.currentTimeMillis();
                long waitDeadline = cooldownUntilMs.get();
                if (now >= waitDeadline) break;
                long remMs = waitDeadline - now;
                long prevNotice = lastNoticeMs.get();
                if (statusListener != null && remMs >= 300L && now - prevNotice >= 750L && lastNoticeMs.compareAndSet(prevNotice, now)) {
                    int secLeft = Math.max(1, (int) Math.ceil(remMs / 1000.0));
                    statusListener.onNotice("HTTP 429 hız sınırı — " + secLeft + " sn bekleniyor (deneme " + (lastAttempt.get() + 1) + "/7)");
                }
                Thread.sleep(Math.min(300L, remMs));
            }
            if (!throttled.get()) return false;
            sequentialGate.acquire();
            try {
                long now = System.currentTimeMillis();
                long waitUntil;
                synchronized (paceLock) {
                    long base = Math.max(now, Math.max(cooldownUntilMs.get(), nextPaceSlotMs));
                    long gap = adaptiveGapMs.get() + ThreadLocalRandom.current().nextLong(90L);
                    nextPaceSlotMs = base + gap;
                    waitUntil = base;
                }
                while (true) {
                    if (cancelFlag != null && cancelFlag.get()) {
                        sequentialGate.release();
                        throw new InterruptedException("Cancelled");
                    }
                    long cur = System.currentTimeMillis();
                    if (cur >= waitUntil) break;
                    long remMs = waitUntil - cur;
                    long prevNotice = lastNoticeMs.get();
                    if (statusListener != null && remMs >= 300L && cur - prevNotice >= 750L && lastNoticeMs.compareAndSet(prevNotice, cur)) {
                        int secLeft = Math.max(1, (int) Math.ceil(remMs / 1000.0));
                        statusListener.onNotice("HTTP 429 hız sınırı — " + secLeft + " sn bekleniyor (deneme " + (lastAttempt.get() + 1) + "/7)");
                    }
                    Thread.sleep(Math.min(280L, remMs));
                }
                return true;
            } catch (InterruptedException ie) {
                throw ie;
            } catch (Throwable t) {
                sequentialGate.release();
                throw t;
            }
        }

        void releaseSequential(boolean acquired) {
            if (acquired) {
                sequentialGate.release();
            }
        }

        void onSuccess() {
            if (!throttled.get()) return;
            if (consecutiveSuccess.incrementAndGet() >= 10) {
                consecutiveSuccess.set(0);
                long cur = adaptiveGapMs.get();
                if (cur > 140L) {
                    adaptiveGapMs.compareAndSet(cur, Math.max(140L, cur - 45L));
                }
            }
        }

        private final AtomicInteger lastAttempt = new AtomicInteger(0);

        void onRateLimited(long retryAfterMs, int attempt) {
            throttled.set(true);
            consecutiveSuccess.set(0);
            lastAttempt.set(Math.max(0, attempt));
            long curGap = adaptiveGapMs.get();
            long bumpedGap = Math.min(950L, Math.max(curGap + 120L, 340L));
            adaptiveGapMs.compareAndSet(curGap, bumpedGap);
            long baseBackoff = Math.min(8000L, 1200L * (1L << Math.min(attempt, 3)));
            long jitter = ThreadLocalRandom.current().nextLong(250L);
            long waitMs = retryAfterMs > 0L
                ? Math.min(120_000L, retryAfterMs)
                : (baseBackoff + jitter);
            long targetUntil = System.currentTimeMillis() + waitMs;
            boolean extended = false;
            while (true) {
                long prev = cooldownUntilMs.get();
                if (targetUntil <= prev) break;
                if (cooldownUntilMs.compareAndSet(prev, targetUntil)) {
                    extended = true;
                    break;
                }
            }
            long nowMs = System.currentTimeMillis();
            long prevNotice = lastNoticeMs.get();
            if (statusListener != null && (extended || nowMs - prevNotice >= 750L)) {
                lastNoticeMs.compareAndSet(prevNotice, nowMs);
                int waitSec = Math.max(1, (int) Math.ceil(waitMs / 1000.0));
                statusListener.onNotice("HTTP 429 hız sınırı — " + waitSec + " sn bekleniyor (deneme " + (attempt + 1) + "/7)");
            }
        }
    }

    private static final class RedirectResult {
        final HttpURLConnection conn;
        final String finalUrl;
        RedirectResult(HttpURLConnection conn, String finalUrl) {
            this.conn = conn;
            this.finalUrl = finalUrl;
        }
    }

    private static final class MorphHttpDownloader extends Downloader {
        @Override
        public Response execute(@Nonnull final Request request) throws IOException, ReCaptchaException {
            final String method = request.httpMethod();
            final String urlStr = request.url();
            final Map<String, List<String>> headers = request.headers();
            final byte[] body = request.dataToSend();

            HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
            conn.setConnectTimeout(20_000);
            conn.setReadTimeout(30_000);
            conn.setInstanceFollowRedirects(true);
            conn.setRequestMethod(method);
            conn.setRequestProperty("User-Agent", USER_AGENT);

            if (headers != null) {
                for (Map.Entry<String, List<String>> entry : headers.entrySet()) {
                    String key = entry.getKey();
                    List<String> vals = entry.getValue();
                    if (key == null || vals == null || vals.isEmpty()) continue;
                    conn.setRequestProperty(key, vals.get(0));
                    for (int i = 1; i < vals.size(); i++) {
                        conn.addRequestProperty(key, vals.get(i));
                    }
                }
            }

            if (body != null && body.length > 0) {
                conn.setDoOutput(true);
                conn.setFixedLengthStreamingMode(body.length);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(body);
                }
            }

            final int code = conn.getResponseCode();
            final String message = conn.getResponseMessage() != null ? conn.getResponseMessage() : "";
            if (code == 429) {
                conn.disconnect();
                throw new ReCaptchaException("HTTP 429 Too Many Requests", urlStr);
            }

            final Map<String, List<String>> respHeaders = new LinkedHashMap<>();
            for (Map.Entry<String, List<String>> h : conn.getHeaderFields().entrySet()) {
                if (h.getKey() != null && h.getValue() != null) {
                    respHeaders.put(h.getKey(), h.getValue());
                }
            }

            String respBody = "";
            if (!"HEAD".equalsIgnoreCase(method)) {
                InputStream stream = null;
                try {
                    stream = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
                    if (stream != null) {
                        ByteArrayOutputStream baos = new ByteArrayOutputStream();
                        byte[] buf = new byte[16 * 1024];
                        int r;
                        int totalRead = 0;
                        final int maxTextBytes = 12 * 1024 * 1024;
                        while ((r = stream.read(buf)) != -1) {
                            totalRead += r;
                            if (totalRead > maxTextBytes) {
                                conn.disconnect();
                                throw new IOException("Yanıt boyutu metin sınırını (12 MB) aştı.");
                            }
                            baos.write(buf, 0, r);
                        }
                        respBody = baos.toString(StandardCharsets.UTF_8.name());
                    }
                } finally {
                    if (stream != null) {
                        try {
                            stream.close();
                        } catch (IOException ignored) {}
                    }
                }
            }

            final String latestUrl = conn.getURL() != null ? conn.getURL().toString() : urlStr;
            return new Response(code, message, respHeaders, respBody, latestUrl);
        }
    }

    private synchronized void ensureNewPipeReady() {
        if (!newPipeInitialized) {
            NewPipe.init(new MorphHttpDownloader(), new Localization("tr", "TR"));
            newPipeInitialized = true;
        }
    }

    private volatile boolean nativeFfmpegInitialized = false;
    private volatile boolean nativeFfmpegPythonLibsInitialized = false;
    private volatile String verifiedNativeFfmpegPath = null;
    private final java.util.concurrent.ConcurrentHashMap<String, Process> activeFfmpegProcs =
        new java.util.concurrent.ConcurrentHashMap<>();
    private final Set<String> cancelledFfmpegIds = Collections.newSetFromMap(new ConcurrentHashMap<>());

    private String buildNativeFfmpegLdLibraryPath(Context appCtx, String existingLd) {
        java.util.LinkedHashSet<String> dirs = new java.util.LinkedHashSet<>();
        File noBackupDir = appCtx.getNoBackupFilesDir();
        if (noBackupDir != null) {
            File ffLib = new File(noBackupDir, "youtubedl-android/packages/ffmpeg/usr/lib");
            if (ffLib.isDirectory()) dirs.add(ffLib.getAbsolutePath());
            File pyLib = new File(noBackupDir, "youtubedl-android/packages/python/usr/lib");
            if (pyLib.isDirectory()) dirs.add(pyLib.getAbsolutePath());
            File pkgsRoot = new File(noBackupDir, "youtubedl-android/packages");
            File[] pkgDirs = pkgsRoot.isDirectory() ? pkgsRoot.listFiles() : null;
            if (pkgDirs != null) {
                for (File pkg : pkgDirs) {
                    if (pkg == null || !pkg.isDirectory()) continue;
                    File usrLib = new File(pkg, "usr/lib");
                    if (usrLib.isDirectory()) dirs.add(usrLib.getAbsolutePath());
                    File usrLib64 = new File(pkg, "usr/lib64");
                    if (usrLib64.isDirectory()) dirs.add(usrLib64.getAbsolutePath());
                }
            }
        }
        String nativeLibDir = appCtx.getApplicationInfo() != null ? appCtx.getApplicationInfo().nativeLibraryDir : null;
        if (nativeLibDir != null && !nativeLibDir.isEmpty()) {
            dirs.add(nativeLibDir);
        }
        if (existingLd != null && !existingLd.isEmpty()) {
            for (String part : existingLd.split(":")) {
                if (part != null && !part.trim().isEmpty()) {
                    dirs.add(part.trim());
                }
            }
        }
        return TextUtils.join(":", dirs);
    }

    private static boolean isNativeLinkerFailureText(String text) {
        if (text == null || text.isEmpty()) return false;
        String lower = text.toLowerCase(Locale.US);
        return lower.contains("cannot link executable")
            || lower.contains("dlopen failed")
            || lower.contains("cannot locate symbol")
            || (lower.contains("library") && lower.contains("not found"))
            || lower.contains("libexpat.so");
    }

    private String probeNativeFfmpegBinaryError(Context appCtx, File bin) {
        if (bin == null || !bin.exists() || !bin.canExecute()) {
            return "Native ffmpeg binary missing or not executable";
        }
        Process p = null;
        try {
            ProcessBuilder pb = new ProcessBuilder(bin.getAbsolutePath(), "-version");
            pb.redirectErrorStream(true);
            Map<String, String> env = pb.environment();
            String ld = buildNativeFfmpegLdLibraryPath(appCtx, env.get("LD_LIBRARY_PATH"));
            if (!ld.isEmpty()) {
                env.put("LD_LIBRARY_PATH", ld);
            }
            p = pb.start();
            StringBuilder out = new StringBuilder();
            try (java.io.BufferedReader br = new java.io.BufferedReader(
                new java.io.InputStreamReader(p.getInputStream(), StandardCharsets.UTF_8)
            )) {
                String line;
                int count = 0;
                while ((line = br.readLine()) != null && count < 20) {
                    if (out.length() > 0) out.append('\n');
                    out.append(line);
                    count++;
                }
            }
            boolean finished;
            try {
                finished = p.waitFor(4, TimeUnit.SECONDS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                finished = false;
            }
            if (!finished) {
                p.destroyForcibly();
                return "Native ffmpeg -version probe timed out";
            }
            int rc = p.exitValue();
            if (rc == 0) {
                return null;
            }
            String snippet = out.toString().trim();
            return snippet.isEmpty() ? ("Native ffmpeg -version failed (rc=" + rc + ")") : snippet;
        } catch (Throwable t) {
            return t.getMessage() != null ? t.getMessage() : t.getClass().getSimpleName();
        } finally {
            if (p != null) {
                try {
                    p.destroy();
                } catch (Throwable ignored) {}
            }
        }
    }

    private synchronized List<File> resolveNativeFfmpegCandidates(Context appCtx) {
        List<File> out = new ArrayList<>(2);
        String nativeLibDir = appCtx.getApplicationInfo() != null ? appCtx.getApplicationInfo().nativeLibraryDir : null;
        if (nativeLibDir != null && !nativeLibDir.isEmpty()) {
            // Prefer nativeLibraryDir/libffmpeg.so first: Android 10+ (W^X / SELinux) allows exec here,
            // whereas executing files inside noBackupFilesDir can fail with Permission denied (EACCES).
            File libBin = new File(nativeLibDir, "libffmpeg.so");
            if (libBin.exists() && libBin.length() > 0) {
                out.add(libBin);
            }
        }
        File pkgBin = new File(appCtx.getNoBackupFilesDir(), "youtubedl-android/packages/ffmpeg/usr/bin/ffmpeg");
        if (pkgBin.exists() && pkgBin.length() > 0) {
            if (!pkgBin.canExecute()) pkgBin.setExecutable(true, false);
            out.add(pkgBin);
        }
        return out;
    }

    private synchronized File ensureNativeFfmpegReady(Context appCtx) throws Exception {
        // YoutubeDL.init unpacks python/usr/lib (which bundles shared deps such as libexpat.so.1
        // required by libfontconfig/libffmpeg.so). Always ensure both packages are unpacked even when
        // Video Editor runs before any link download has happened.
        File pyLib = new File(appCtx.getNoBackupFilesDir(), "youtubedl-android/packages/python/usr/lib");
        if (!nativeFfmpegPythonLibsInitialized || !pyLib.isDirectory()) {
            try {
                YoutubeDL.getInstance().init(appCtx);
                nativeFfmpegPythonLibsInitialized = true;
                verifiedNativeFfmpegPath = null;
            } catch (Throwable ignored) {
                // Non-fatal: continue with FFmpeg.init and LD_LIBRARY_PATH probing
            }
        }
        if (!nativeFfmpegInitialized) {
            try {
                FFmpeg.getInstance().init(appCtx);
                nativeFfmpegInitialized = true;
                verifiedNativeFfmpegPath = null;
            } catch (Throwable initErr) {
                // If libffmpeg.so is already bundled in nativeLibraryDir we can still attempt it
                List<File> existing = resolveNativeFfmpegCandidates(appCtx);
                if (existing.isEmpty()) {
                    throw initErr instanceof Exception ? (Exception) initErr : new IOException(String.valueOf(initErr));
                }
                nativeFfmpegInitialized = true;
            }
        }
        List<File> candidates = resolveNativeFfmpegCandidates(appCtx);
        if (candidates.isEmpty()) {
            throw new IOException("Native ffmpeg binary not found after init");
        }
        if (verifiedNativeFfmpegPath != null) {
            for (File cand : candidates) {
                if (verifiedNativeFfmpegPath.equals(cand.getAbsolutePath()) && cand.exists() && cand.canExecute()) {
                    return cand;
                }
            }
            verifiedNativeFfmpegPath = null;
        }
        String lastProbeErr = null;
        for (File cand : candidates) {
            String err = probeNativeFfmpegBinaryError(appCtx, cand);
            if (err == null) {
                verifiedNativeFfmpegPath = cand.getAbsolutePath();
                return cand;
            }
            lastProbeErr = err;
        }
        throw new IOException(lastProbeErr != null ? lastProbeErr : "Native ffmpeg binary failed link check");
    }

    private static double parseTrimSeconds(String raw) {
        if (raw == null) return -1.0;
        String clean = raw.trim().replace(',', '.');
        if (clean.isEmpty()) return -1.0;
        try {
            if (!clean.contains(":")) {
                double v = Double.parseDouble(clean);
                return (Double.isFinite(v) && v >= 0.0) ? v : -1.0;
            }
            String[] parts = clean.split(":");
            if (parts.length != 2 && parts.length != 3) return -1.0;
            double total = 0.0;
            for (String p : parts) {
                double n = Double.parseDouble(p.trim());
                if (!Double.isFinite(n) || n < 0.0) return -1.0;
                total = total * 60.0 + n;
            }
            return total;
        } catch (Throwable ignored) {
            return -1.0;
        }
    }

    private static String formatTrimTimestamp(double sec) {
        double safe = Math.max(0.0, sec);
        long whole = (long) Math.floor(safe);
        double frac = safe - whole;
        long h = whole / 3600L;
        long m = (whole % 3600L) / 60L;
        long s = whole % 60L;
        if (frac >= 0.05) {
            int ms = (int) Math.min(999, Math.round(frac * 1000.0));
            return String.format(Locale.US, "%02d:%02d:%02d.%03d", h, m, s, ms);
        }
        return String.format(Locale.US, "%02d:%02d:%02d", h, m, s);
    }

    private interface FfmpegProgressListener {
        void onProgress(float frac, long bytesLoaded, long estTotalBytes, long speedBps);
    }

    private static long parseFfmpegOutTimeUs(String value) {
        if (value == null) return -1L;
        String trimmed = value.trim();
        if (trimmed.isEmpty() || "N/A".equalsIgnoreCase(trimmed) || trimmed.startsWith("-")) return -1L;
        if (trimmed.indexOf(':') >= 0) {
            String[] parts = trimmed.split(":");
            if (parts.length == 3) {
                try {
                    long h = Long.parseLong(parts[0].trim());
                    long m = Long.parseLong(parts[1].trim());
                    double s = Double.parseDouble(parts[2].trim());
                    if (h >= 0 && m >= 0 && s >= 0.0) {
                        return Math.round(((h * 3600.0) + (m * 60.0) + s) * 1_000_000.0);
                    }
                } catch (NumberFormatException ignored) {
                    return -1L;
                }
            }
            return -1L;
        }
        try {
            long parsed = Long.parseLong(trimmed);
            return parsed >= 0L ? parsed : -1L;
        } catch (NumberFormatException ignored) {
            return -1L;
        }
    }

    private static boolean usesHardwareVideoEncoderOrAccel(List<String> args) {
        if (args == null) return false;
        for (String a : args) {
            if ("h264_mediacodec".equals(a) || "hevc_mediacodec".equals(a) || "-hwaccel".equals(a)) {
                return true;
            }
        }
        return false;
    }

    private List<String> withSoftwareEncoderFallback(List<String> args) {
        return buildSoftwareFallbackFfmpegArgs(args);
    }

    private static List<String> buildSoftwareFallbackFfmpegArgs(List<String> args) {
        List<String> out = new ArrayList<>(args.size() + 8);
        boolean hasPixFmt = false;
        boolean hasMaxrate = false;
        boolean hasOverwrite = false;
        for (String a : args) {
            if ("-pix_fmt".equals(a)) hasPixFmt = true;
            else if ("-maxrate".equals(a)) hasMaxrate = true;
            else if ("-y".equals(a)) hasOverwrite = true;
        }
        if (!hasOverwrite) {
            out.add("-y");
        }
        boolean replacedCodec = false;
        for (int i = 0; i < args.size(); i++) {
            String cur = args.get(i);
            if ("-hwaccel".equals(cur) || "-hwaccel_output_format".equals(cur) || "-bf".equals(cur)
                || "-preset".equals(cur) || "-crf".equals(cur)) {
                if (i + 1 < args.size()) i++;
                continue;
            }
            if (!hasMaxrate && "-b:v".equals(cur)) {
                if (i + 1 < args.size()) i++;
                continue;
            }
            if ("h264_mediacodec".equals(cur) || "hevc_mediacodec".equals(cur)) {
                out.add("libx264");
                out.add("-preset");
                out.add("veryfast");
                out.add("-crf");
                out.add("23");
                if (!hasPixFmt) {
                    out.add("-pix_fmt");
                    out.add("yuv420p");
                    hasPixFmt = true;
                }
                replacedCodec = true;
                continue;
            }
            out.add(cur);
        }
        if (!replacedCodec && !out.isEmpty()) {
            int insertAt = Math.max(0, out.size() - 1);
            out.add(insertAt, "-preset");
            out.add(insertAt + 1, "veryfast");
            out.add(insertAt + 2, "-crf");
            out.add(insertAt + 3, "23");
            if (!hasPixFmt) {
                out.add(insertAt + 4, "-pix_fmt");
                out.add(insertAt + 5, "yuv420p");
            }
        }
        return out;
    }

    private static File resolveFfmpegOutputFileInWorkDir(File workDir, List<String> args) {
        if (workDir == null || args == null || args.size() < 2) return null;
        if (args.size() == 2 && "-i".equals(args.get(0))) return null;
        String last = args.get(args.size() - 1);
        if (last == null || last.isEmpty() || "-".equals(last) || last.startsWith("-")) return null;
        if ("null".equals(args.get(args.size() - 2)) || "-i".equals(args.get(args.size() - 2))) return null;
        try {
            File canonicalWork = workDir.getCanonicalFile();
            File candidate = new File(canonicalWork, last).getCanonicalFile();
            if (candidate.getPath().startsWith(canonicalWork.getPath() + File.separator)) {
                return candidate;
            }
        } catch (Throwable ignored) {}
        return null;
    }

    private boolean runInternalNativeFfmpeg(
        Context appCtx,
        File workDir,
        List<String> args,
        AtomicBoolean cancelFlag
    ) throws InterruptedException {
        return runInternalNativeFfmpegWithProgress(appCtx, workDir, args, 0.0, null, cancelFlag, null);
    }

    private boolean runInternalNativeFfmpegWithProgress(
        Context appCtx,
        File workDir,
        List<String> args,
        double expectedDurSec,
        File outputFile,
        AtomicBoolean cancelFlag,
        FfmpegProgressListener progressListener
    ) throws InterruptedException {
        boolean ok = runInternalNativeFfmpegWithProgressOnce(
            appCtx, workDir, args, expectedDurSec, outputFile, cancelFlag, progressListener
        );
        if (!ok && (cancelFlag == null || !cancelFlag.get()) && usesHardwareVideoEncoderOrAccel(args)) {
            if (outputFile != null && outputFile.exists()) {
                try {
                    outputFile.delete();
                } catch (Throwable ignored) {}
            }
            List<String> swArgs = withSoftwareEncoderFallback(args);
            ok = runInternalNativeFfmpegWithProgressOnce(
                appCtx, workDir, swArgs, expectedDurSec, outputFile, cancelFlag, progressListener
            );
        }
        return ok;
    }

    private boolean runInternalNativeFfmpegWithProgressOnce(
        Context appCtx,
        File workDir,
        List<String> args,
        double expectedDurSec,
        File outputFile,
        AtomicBoolean cancelFlag,
        FfmpegProgressListener progressListener
    ) throws InterruptedException {
        try {
            if (cancelFlag != null && cancelFlag.get()) {
                throw new InterruptedException("Cancelled");
            }
            ensureNativeFfmpegReady(appCtx);
            List<File> candidates = resolveNativeFfmpegCandidates(appCtx);
            for (File bin : candidates) {
                Process proc = null;
                Thread cancelWatcher = null;
                try {
                    List<String> cmd = new ArrayList<>(args.size() + 4);
                    cmd.add(bin.getAbsolutePath());
                    if (progressListener != null) {
                        cmd.add("-progress");
                        cmd.add("pipe:1");
                        cmd.add("-nostats");
                    }
                    cmd.addAll(args);

                    ProcessBuilder pb = new ProcessBuilder(cmd);
                    if (workDir != null && workDir.exists()) {
                        pb.directory(workDir);
                    }
                    pb.redirectErrorStream(true);

                    Map<String, String> env = pb.environment();
                    String ldPath = buildNativeFfmpegLdLibraryPath(appCtx, env.get("LD_LIBRARY_PATH"));
                    if (!ldPath.isEmpty()) {
                        env.put("LD_LIBRARY_PATH", ldPath);
                    }

                    final long startedAtMs = android.os.SystemClock.uptimeMillis();
                    final AtomicBoolean sawProgressPacket = new AtomicBoolean(false);
                    final AtomicLong lastEmitMs = new AtomicLong(startedAtMs);

                    proc = pb.start();
                    final Process startedProc = proc;
                    if (cancelFlag != null || progressListener != null) {
                        cancelWatcher = new Thread(() -> {
                            while (startedProc.isAlive()) {
                                if (cancelFlag != null && cancelFlag.get()) {
                                    try {
                                        startedProc.destroyForcibly();
                                    } catch (Throwable ignored) {}
                                    break;
                                }
                                if (progressListener != null && !sawProgressPacket.get()) {
                                    long nowMs = android.os.SystemClock.uptimeMillis();
                                    long elapsedMs = nowMs - startedAtMs;
                                    if (elapsedMs >= 800L && (nowMs - lastEmitMs.get()) >= 650L) {
                                        lastEmitMs.set(nowMs);
                                        long fileBytes = (outputFile != null && outputFile.exists()) ? outputFile.length() : 0L;
                                        double elapsedSec = Math.max(0.2, elapsedMs / 1000.0);
                                        long speed = fileBytes > 0L ? Math.round(fileBytes / elapsedSec) : 0L;
                                        float preFrac = (float) Math.min(0.14, 0.02 + (1.0 - Math.exp(-elapsedSec / 6.0)) * 0.12);
                                        try {
                                            progressListener.onProgress(preFrac, fileBytes, 0L, speed);
                                        } catch (Throwable ignored) {}
                                    }
                                }
                                try {
                                    Thread.sleep(150);
                                } catch (InterruptedException ie) {
                                    break;
                                }
                            }
                        });
                        cancelWatcher.setDaemon(true);
                        cancelWatcher.start();
                    }

                    long blockOutTimeUs = -1L;
                    long blockTotalSize = 0L;
                    try (java.io.BufferedReader br = new java.io.BufferedReader(
                        new java.io.InputStreamReader(proc.getInputStream(), StandardCharsets.UTF_8)
                    )) {
                        String line;
                        while ((line = br.readLine()) != null) {
                            if (cancelFlag != null && cancelFlag.get()) {
                                proc.destroyForcibly();
                                throw new InterruptedException("Cancelled");
                            }
                            if (progressListener == null) continue;
                            int eq = line.indexOf('=');
                            if (eq <= 0) continue;
                            String key = line.substring(0, eq).trim();
                            String val = line.substring(eq + 1).trim();
                            if ("out_time".equals(key)) {
                                long parsedUs = parseFfmpegOutTimeUs(val);
                                if (parsedUs >= 0L) blockOutTimeUs = parsedUs;
                            } else if ("out_time_us".equals(key) || ("out_time_ms".equals(key) && blockOutTimeUs < 0L)) {
                                long parsedUs = parseFfmpegOutTimeUs(val);
                                if (parsedUs >= 0L) blockOutTimeUs = parsedUs;
                            } else if ("total_size".equals(key)) {
                                if (!val.isEmpty() && !"N/A".equalsIgnoreCase(val)) {
                                    try {
                                        long sz = Long.parseLong(val);
                                        if (sz > 0L) blockTotalSize = sz;
                                    } catch (NumberFormatException ignored) {}
                                }
                            } else if ("progress".equals(key)) {
                                boolean isEnd = "end".equalsIgnoreCase(val);
                                long nowMs = android.os.SystemClock.uptimeMillis();
                                boolean firstPacket = sawProgressPacket.compareAndSet(false, true);
                                if (isEnd || firstPacket || (nowMs - lastEmitMs.get()) >= 220L) {
                                    lastEmitMs.set(nowMs);
                                    double elapsedSec = Math.max(0.15, (nowMs - startedAtMs) / 1000.0);
                                    long fileBytes = (outputFile != null && outputFile.exists()) ? outputFile.length() : 0L;
                                    long bytesLoaded = Math.max(blockTotalSize, fileBytes);
                                    float frac;
                                    if (isEnd) {
                                        frac = 1.0f;
                                    } else if (expectedDurSec > 0.0 && blockOutTimeUs > 0L) {
                                        double ratio = (blockOutTimeUs / 1_000_000.0) / expectedDurSec;
                                        frac = (float) Math.max(0.02, Math.min(0.98, ratio));
                                    } else {
                                        frac = (float) Math.min(0.92, 0.08 + (1.0 - Math.exp(-elapsedSec / 10.0)) * 0.84);
                                    }
                                    long speedBps = (elapsedSec >= 0.25 && bytesLoaded > 0L)
                                        ? Math.round(bytesLoaded / elapsedSec)
                                        : 0L;
                                    long estTotal = isEnd
                                        ? bytesLoaded
                                        : (frac >= 0.06f && bytesLoaded > 0L
                                            ? Math.max(bytesLoaded, Math.round(bytesLoaded / frac))
                                            : 0L);
                                    try {
                                        progressListener.onProgress(frac, bytesLoaded, estTotal, speedBps);
                                    } catch (Throwable ignored) {}
                                }
                                blockOutTimeUs = -1L;
                            }
                        }
                    }
                    int rc = proc.waitFor();
                    if (cancelWatcher != null) cancelWatcher.interrupt();
                    if (cancelFlag != null && cancelFlag.get()) {
                        throw new InterruptedException("Cancelled");
                    }
                    if (rc == 0) {
                        if (progressListener != null) {
                            long nowMs = android.os.SystemClock.uptimeMillis();
                            double elapsedSec = Math.max(0.15, (nowMs - startedAtMs) / 1000.0);
                            long finalBytes = (outputFile != null && outputFile.exists()) ? outputFile.length() : blockTotalSize;
                            long speedBps = finalBytes > 0L ? Math.round(finalBytes / elapsedSec) : 0L;
                            try {
                                progressListener.onProgress(1.0f, finalBytes, finalBytes, speedBps);
                            } catch (Throwable ignored) {}
                        }
                        return true;
                    }
                    // Process ran and exited non-zero (codec/URL error, not exec failure) -> don't retry same args
                    return false;
                } catch (InterruptedException ie) {
                    throw ie;
                } catch (Throwable ignored) {
                    // Exec failure (e.g. Android W^X EACCES) -> try next binary candidate
                } finally {
                    if (cancelWatcher != null) cancelWatcher.interrupt();
                    if (proc != null) {
                        try {
                            proc.destroy();
                        } catch (Throwable ignored) {}
                    }
                }
            }
            return false;
        } catch (InterruptedException ie) {
            throw ie;
        } catch (Throwable ignored) {
            return false;
        }
    }

    private boolean trimLocalMediaWithNativeFfmpeg(
        Context appCtx,
        File workDir,
        File inputFile,
        File outputFile,
        double startSec,
        double durSec,
        boolean audioOnly,
        AtomicBoolean cancelFlag
    ) throws InterruptedException {
        if (inputFile == null || !inputFile.exists() || durSec <= 0.1) return false;
        String startArg = String.format(Locale.US, "%.3f", Math.max(0.0, startSec));
        String durArg = String.format(Locale.US, "%.3f", durSec);
        String lowerOut = outputFile.getName().toLowerCase(Locale.ROOT);
        boolean isMp4Like = lowerOut.endsWith(".mp4") || lowerOut.endsWith(".m4a") || lowerOut.endsWith(".mov");

        // Attempt 1: Fast lossless stream copy
        List<String> copyArgs = new ArrayList<>();
        copyArgs.add("-y");
        copyArgs.add("-nostdin");
        copyArgs.add("-loglevel");
        copyArgs.add("error");
        if (startSec > 0.0) {
            copyArgs.add("-ss");
            copyArgs.add(startArg);
        }
        copyArgs.add("-i");
        copyArgs.add(inputFile.getAbsolutePath());
        copyArgs.add("-t");
        copyArgs.add(durArg);
        if (audioOnly) copyArgs.add("-vn");
        copyArgs.add("-c");
        copyArgs.add("copy");
        copyArgs.add("-avoid_negative_ts");
        copyArgs.add("make_zero");
        if (isMp4Like) {
            copyArgs.add("-movflags");
            copyArgs.add("+faststart");
        }
        copyArgs.add(outputFile.getAbsolutePath());

        if (outputFile.exists()) outputFile.delete();
        if (runInternalNativeFfmpeg(appCtx, workDir, copyArgs, cancelFlag)
            && outputFile.exists() && outputFile.length() > 1024L) {
            return true;
        }

        // Attempt 2: Fallback re-encode audio (or transcode audio-only) if stream copy fails
        List<String> fbArgs = new ArrayList<>();
        fbArgs.add("-y");
        fbArgs.add("-nostdin");
        fbArgs.add("-loglevel");
        fbArgs.add("error");
        if (startSec > 0.0) {
            fbArgs.add("-ss");
            fbArgs.add(startArg);
        }
        fbArgs.add("-i");
        fbArgs.add(inputFile.getAbsolutePath());
        fbArgs.add("-t");
        fbArgs.add(durArg);
        if (audioOnly) {
            fbArgs.add("-vn");
            fbArgs.add("-c:a");
            fbArgs.add(lowerOut.endsWith(".webm") || lowerOut.endsWith(".opus") ? "libopus" : "aac");
            fbArgs.add("-b:a");
            fbArgs.add("192k");
        } else {
            fbArgs.add("-c:v");
            fbArgs.add("copy");
            fbArgs.add("-c:a");
            fbArgs.add(lowerOut.endsWith(".webm") ? "libopus" : "aac");
            fbArgs.add("-b:a");
            fbArgs.add("192k");
        }
        fbArgs.add("-avoid_negative_ts");
        fbArgs.add("make_zero");
        if (isMp4Like) {
            fbArgs.add("-movflags");
            fbArgs.add("+faststart");
        }
        fbArgs.add(outputFile.getAbsolutePath());

        if (outputFile.exists()) outputFile.delete();
        if (runInternalNativeFfmpeg(appCtx, workDir, fbArgs, cancelFlag)
            && outputFile.exists() && outputFile.length() > 1024L) {
            return true;
        }

        // Attempt 3: Pure Android OS MediaExtractor + MediaMuxer local trim (zero FFmpeg / SELinux dependency)
        return trimSingleSourceWithAndroidMuxer(
            inputFile.getAbsolutePath(),
            false,
            outputFile,
            startSec,
            durSec,
            audioOnly,
            cancelFlag,
            null
        );
    }

    private static Map<String, String> buildRemoteExtractorHeaders(String mediaUrl) {
        Map<String, String> headers = new LinkedHashMap<>();
        headers.put("User-Agent", USER_AGENT);
        String origin = "https://www.youtube.com";
        String referer = "https://www.youtube.com/";
        if (mediaUrl != null && !mediaUrl.trim().isEmpty()) {
            try {
                Uri u = Uri.parse(mediaUrl.trim());
                String host = u.getHost() != null ? u.getHost().toLowerCase(Locale.ROOT) : "";
                String scheme = u.getScheme() != null ? u.getScheme().toLowerCase(Locale.ROOT) : "https";
                if (host.contains("googlevideo.com") || host.contains("youtube.com") || host.contains("youtu.be")) {
                    origin = "https://www.youtube.com";
                    referer = "https://www.youtube.com/";
                } else if (host.contains("soundcloud.com") || host.contains("sndcdn.com")) {
                    origin = "https://soundcloud.com";
                    referer = "https://soundcloud.com/";
                } else if (!host.isEmpty()) {
                    origin = scheme + "://" + host;
                    referer = origin + "/";
                }
            } catch (Exception ignored) {
            }
        }
        headers.put("Origin", origin);
        headers.put("Referer", referer);
        return headers;
    }

    /**
     * Pure Android OS native clip extractor/muxer for a single remote URL (HTTP Range seek)
     * or local file (muxed video+audio or audio-only). Never depends on external FFmpeg binaries.
     */
    private static boolean trimSingleSourceWithAndroidMuxer(
        String mediaSrc,
        boolean isRemote,
        File outputFile,
        double startSec,
        double durSec,
        boolean audioOnly,
        AtomicBoolean cancelFlag,
        MuxProgressListener progressCb
    ) throws InterruptedException {
        if (mediaSrc == null || mediaSrc.isEmpty() || outputFile == null || durSec <= 0.1) return false;
        if (outputFile.exists()) outputFile.delete();

        String lowerOut = outputFile.getName().toLowerCase(Locale.ROOT);
        boolean useWebm = lowerOut.endsWith(".webm") || lowerOut.endsWith(".opus");
        MediaExtractor extractor = new MediaExtractor();
        MediaMuxer muxer = null;

        try {
            if (cancelFlag != null && cancelFlag.get()) throw new InterruptedException("Cancelled");
            if (isRemote) {
                extractor.setDataSource(mediaSrc, buildRemoteExtractorHeaders(mediaSrc));
            } else {
                extractor.setDataSource(mediaSrc);
            }

            int srcVideoTrack = audioOnly ? -1 : selectTrackByPrefix(extractor, "video/");
            int srcAudioTrack = selectTrackByPrefix(extractor, "audio/");
            if (srcVideoTrack < 0 && srcAudioTrack < 0) return false;

            if (srcVideoTrack >= 0) extractor.selectTrack(srcVideoTrack);
            if (srcAudioTrack >= 0) extractor.selectTrack(srcAudioTrack);

            long targetStartUs = Math.max(0L, Math.round(startSec * 1_000_000.0));
            long durUs = Math.max(100_000L, Math.round(durSec * 1_000_000.0));
            if (targetStartUs > 0L) {
                extractor.seekTo(targetStartUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC);
            }
            long firstSampleUs = extractor.getSampleTime();
            if (firstSampleUs < 0L) return false;

            // If remote server ignored Range seek or drifted far before targetStartUs,
            // don't download a huge pre-roll over HTTP here — let caller fall back cleanly.
            if (isRemote && targetStartUs > 6_000_000L && firstSampleUs + 6_000_000L < targetStartUs) {
                return false;
            }

            if (targetStartUs > 0L && audioOnly) {
                // Audio frames are independently decodable: advance directly to exact targetStartUs
                while (extractor.getSampleTime() >= 0L && extractor.getSampleTime() + 40_000L < targetStartUs) {
                    if (cancelFlag != null && cancelFlag.get()) throw new InterruptedException("Cancelled");
                    if (!extractor.advance()) break;
                }
                firstSampleUs = extractor.getSampleTime();
                if (firstSampleUs < 0L) return false;
            }

            long actualStartUs = firstSampleUs;
            long requestedEndUs = targetStartUs + durUs;
            long clipEndUs = actualStartUs > targetStartUs ? (actualStartUs + durUs) : requestedEndUs;

            muxer = new MediaMuxer(
                outputFile.getAbsolutePath(),
                useWebm ? MediaMuxer.OutputFormat.MUXER_OUTPUT_WEBM : MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4
            );
            int dstVideoTrack = srcVideoTrack >= 0 ? muxer.addTrack(extractor.getTrackFormat(srcVideoTrack)) : -1;
            int dstAudioTrack = srcAudioTrack >= 0 ? muxer.addTrack(extractor.getTrackFormat(srcAudioTrack)) : -1;
            muxer.start();

            ByteBuffer buffer = ByteBuffer.allocate(2 * 1024 * 1024);
            MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
            long lastVideoPts = -1L;
            long lastAudioPts = -1L;
            int writtenSamples = 0;
            long lastEmitMs = android.os.SystemClock.uptimeMillis();
            boolean allowBFramePts = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O;

            while (true) {
                if (cancelFlag != null && cancelFlag.get()) throw new InterruptedException("Cancelled");
                int trackIdx = extractor.getSampleTrackIndex();
                if (trackIdx < 0) break;
                long sampleTimeUs = extractor.getSampleTime();
                if (sampleTimeUs < 0L) break;
                if (sampleTimeUs > clipEndUs + 250_000L) break;

                int dstTrack = trackIdx == srcVideoTrack ? dstVideoTrack : (trackIdx == srcAudioTrack ? dstAudioTrack : -1);
                if (dstTrack >= 0 && sampleTimeUs <= clipEndUs) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        buffer = ensureSampleBuffer(buffer, extractor.getSampleSize());
                    }
                    info.offset = 0;
                    info.size = extractor.readSampleData(buffer, 0);
                    if (info.size > 0) {
                        long normPts = Math.max(0L, sampleTimeUs - actualStartUs);
                        if (trackIdx == srcVideoTrack) {
                            if (!allowBFramePts && normPts <= lastVideoPts) normPts = lastVideoPts + 1000L;
                            if (normPts > lastVideoPts) lastVideoPts = normPts;
                        } else {
                            if (normPts <= lastAudioPts) normPts = lastAudioPts + 1000L;
                            lastAudioPts = normPts;
                        }
                        info.presentationTimeUs = normPts;
                        int exFlags = extractor.getSampleFlags();
                        info.flags = ((exFlags & MediaExtractor.SAMPLE_FLAG_SYNC) != 0)
                            ? MediaCodec.BUFFER_FLAG_KEY_FRAME
                            : 0;
                        muxer.writeSampleData(dstTrack, buffer, info);
                        writtenSamples++;

                        if (progressCb != null && (writtenSamples & 31) == 0) {
                            long nowMs = android.os.SystemClock.uptimeMillis();
                            if (nowMs - lastEmitMs >= 160L) {
                                lastEmitMs = nowMs;
                                float frac = Math.min(0.96f, Math.max(0.02f, (float) (sampleTimeUs - actualStartUs) / (float) Math.max(1L, clipEndUs - actualStartUs)));
                                int subPct = Math.min(99, Math.max(1, Math.round(frac * 100f)));
                                progressCb.onProgress(frac, (audioOnly ? "Ses kesiti hazırlanıyor (%" : "Video kesiti hazırlanıyor (%") + subPct + ")…");
                            }
                        }
                    }
                }
                if (!extractor.advance()) break;
            }

            if (writtenSamples <= 0) return false;
            muxer.stop();
            return outputFile.exists() && outputFile.length() > 1024L;
        } catch (InterruptedException ie) {
            throw ie;
        } catch (Throwable ignored) {
            if (outputFile.exists()) outputFile.delete();
            return false;
        } finally {
            if (muxer != null) {
                try { muxer.release(); } catch (Exception ignored) {}
            }
            try { extractor.release(); } catch (Exception ignored) {}
        }
    }

    /**
     * Pure Android OS native adaptive (separate video + audio) clip extractor/muxer.
     * Works both over remote HTTP Range URLs (downloading ONLY the requested clip window in seconds)
     * and on local tracks (muxing ONLY the clip window in <1s without processing the full video).
     */
    private static boolean trimAdaptiveWithAndroidMuxer(
        String videoSrc,
        String audioSrc,
        boolean isRemote,
        File outputFile,
        double startSec,
        double durSec,
        boolean useWebm,
        AtomicBoolean cancelFlag,
        MuxProgressListener progressCb
    ) throws InterruptedException {
        if (videoSrc == null || audioSrc == null || outputFile == null || durSec <= 0.1) return false;
        if (outputFile.exists()) outputFile.delete();

        final String containerLabel = useWebm ? "WebM" : "MP4";
        MediaExtractor videoExtractor = new MediaExtractor();
        MediaExtractor audioExtractor = new MediaExtractor();
        MediaMuxer muxer = null;

        try {
            if (cancelFlag != null && cancelFlag.get()) throw new InterruptedException("Cancelled");
            if (isRemote) {
                Map<String, String> vHeaders = buildRemoteExtractorHeaders(videoSrc);
                Map<String, String> aHeaders = buildRemoteExtractorHeaders(audioSrc);
                videoExtractor.setDataSource(videoSrc, vHeaders);
                audioExtractor.setDataSource(audioSrc, aHeaders);
            } else {
                videoExtractor.setDataSource(videoSrc);
                audioExtractor.setDataSource(audioSrc);
            }

            int srcVideoTrack = selectTrackByPrefix(videoExtractor, "video/");
            int srcAudioTrack = selectTrackByPrefix(audioExtractor, "audio/");
            if (srcVideoTrack < 0 || srcAudioTrack < 0) return false;

            videoExtractor.selectTrack(srcVideoTrack);
            audioExtractor.selectTrack(srcAudioTrack);
            android.media.MediaFormat videoFormat = videoExtractor.getTrackFormat(srcVideoTrack);
            android.media.MediaFormat audioFormat = audioExtractor.getTrackFormat(srcAudioTrack);

            long targetStartUs = Math.max(0L, Math.round(startSec * 1_000_000.0));
            long durUs = Math.max(100_000L, Math.round(durSec * 1_000_000.0));

            if (targetStartUs > 0L) {
                videoExtractor.seekTo(targetStartUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC);
            }
            long actualStartUs = videoExtractor.getSampleTime();
            if (actualStartUs < 0L) return false;

            // Guard against remote servers that ignore HTTP Range seeks or drift excessively before targetStartUs
            if (isRemote && targetStartUs > 5_000_000L && actualStartUs + 6_000_000L < targetStartUs) {
                return false;
            }

            long requestedEndUs = targetStartUs + durUs;
            long clipEndUs = actualStartUs > targetStartUs ? (actualStartUs + durUs) : requestedEndUs;
            if (actualStartUs > 0L) {
                audioExtractor.seekTo(actualStartUs, MediaExtractor.SEEK_TO_CLOSEST_SYNC);
                long firstAudioUs = audioExtractor.getSampleTime();
                if (firstAudioUs < 0L) return false;
                if (isRemote && actualStartUs > 6_000_000L && firstAudioUs + 6_000_000L < actualStartUs) {
                    return false;
                }
                // Advance audio cleanly if seek landed slightly before actualStartUs
                while (audioExtractor.getSampleTime() >= 0L && audioExtractor.getSampleTime() + 40_000L < actualStartUs) {
                    if (cancelFlag != null && cancelFlag.get()) throw new InterruptedException("Cancelled");
                    if (!audioExtractor.advance()) break;
                }
            }

            muxer = new MediaMuxer(
                outputFile.getAbsolutePath(),
                useWebm ? MediaMuxer.OutputFormat.MUXER_OUTPUT_WEBM : MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4
            );
            int dstVideoTrack = muxer.addTrack(videoFormat);
            int dstAudioTrack = muxer.addTrack(audioFormat);
            muxer.start();

            if (progressCb != null) {
                progressCb.onProgress(0.05f, (isRemote ? "Video kesiti indiriliyor (%0)…" : containerLabel + " kesiti birleştiriliyor (%0)…"));
            }

            ByteBuffer buffer = ByteBuffer.allocate(2 * 1024 * 1024);
            MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
            long rawV = videoExtractor.getSampleTime();
            long rawA = audioExtractor.getSampleTime();
            boolean hasV = rawV >= 0L && rawV <= clipEndUs;
            boolean hasA = rawA >= 0L && rawA <= clipEndUs;
            long lastV = -1L;
            long lastA = -1L;
            int writtenV = 0;
            long lastEmitMs = android.os.SystemClock.uptimeMillis();
            boolean allowBFramePts = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O;

            while (hasV || hasA) {
                if (cancelFlag != null && cancelFlag.get()) throw new InterruptedException("Cancelled");
                long normV = hasV ? Math.max(0L, rawV - actualStartUs) : Long.MAX_VALUE;
                long normA = hasA ? Math.max(0L, rawA - actualStartUs) : Long.MAX_VALUE;

                if (hasV && (!hasA || normV <= normA)) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        buffer = ensureSampleBuffer(buffer, videoExtractor.getSampleSize());
                    }
                    info.offset = 0;
                    info.size = videoExtractor.readSampleData(buffer, 0);
                    if (info.size > 0) {
                        long pts = normV;
                        if (!allowBFramePts && pts <= lastV) pts = lastV + 1000L;
                        if (pts > lastV) lastV = pts;
                        info.presentationTimeUs = pts;
                        int exFlags = videoExtractor.getSampleFlags();
                        info.flags = ((exFlags & MediaExtractor.SAMPLE_FLAG_SYNC) != 0)
                            ? MediaCodec.BUFFER_FLAG_KEY_FRAME
                            : 0;
                        muxer.writeSampleData(dstVideoTrack, buffer, info);
                        writtenV++;

                        if (progressCb != null && (writtenV & 15) == 0) {
                            long nowMs = android.os.SystemClock.uptimeMillis();
                            if (nowMs - lastEmitMs >= 160L) {
                                lastEmitMs = nowMs;
                                float frac = Math.min(0.95f, Math.max(0.05f, (float) (rawV - actualStartUs) / (float) Math.max(1L, clipEndUs - actualStartUs)));
                                int subPct = Math.min(99, Math.max(1, Math.round(frac * 100f)));
                                progressCb.onProgress(
                                    frac,
                                    (isRemote ? "Video kesiti indiriliyor (%" : containerLabel + " kesiti birleştiriliyor (%") + subPct + ")…"
                                );
                            }
                        }
                    }
                    hasV = videoExtractor.advance();
                    rawV = hasV ? videoExtractor.getSampleTime() : -1L;
                    if (rawV < 0L || rawV > clipEndUs) hasV = false;
                } else if (hasA) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        buffer = ensureSampleBuffer(buffer, audioExtractor.getSampleSize());
                    }
                    info.offset = 0;
                    info.size = audioExtractor.readSampleData(buffer, 0);
                    if (info.size > 0) {
                        long pts = normA;
                        if (pts <= lastA) pts = lastA + 1000L;
                        lastA = pts;
                        info.presentationTimeUs = pts;
                        int exFlags = audioExtractor.getSampleFlags();
                        info.flags = ((exFlags & MediaExtractor.SAMPLE_FLAG_SYNC) != 0)
                            ? MediaCodec.BUFFER_FLAG_KEY_FRAME
                            : 0;
                        muxer.writeSampleData(dstAudioTrack, buffer, info);
                    }
                    hasA = audioExtractor.advance();
                    rawA = hasA ? audioExtractor.getSampleTime() : -1L;
                    if (rawA < 0L || rawA > clipEndUs) hasA = false;
                }
            }

            if (writtenV <= 0) return false;
            if (progressCb != null) progressCb.onProgress(0.98f, containerLabel + " kesiti sonlandırılıyor (%98)…");
            muxer.stop();
            return outputFile.exists() && outputFile.length() > 4096L;
        } catch (InterruptedException ie) {
            throw ie;
        } catch (Throwable ignored) {
            if (outputFile.exists()) outputFile.delete();
            return false;
        } finally {
            if (muxer != null) {
                try { muxer.release(); } catch (Exception ignored) {}
            }
            try { videoExtractor.release(); } catch (Exception ignored) {}
            try { audioExtractor.release(); } catch (Exception ignored) {}
        }
    }

    private synchronized void ensureYtDlpReady(Context appCtx) throws Exception {
        if (!ytDlpInitialized) {
            YoutubeDL.getInstance().init(appCtx);
            try {
                FFmpeg.getInstance().init(appCtx);
                nativeFfmpegInitialized = true;
            } catch (Throwable ignored) {
            }
            ytDlpInitialized = true;
            appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putBoolean(KEY_YTDLP_READY, true)
                .apply();
        }
    }

    @PluginMethod
    public void getNetworkStatus(PluginCall call) {
        Context ctx = getContext();
        JSObject ret = new JSObject();
        if (ctx == null) {
            ret.put("connected", true);
            ret.put("connectionType", "unknown");
            ret.put("metered", false);
            call.resolve(ret);
            return;
        }
        try {
            ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) {
                ret.put("connected", true);
                ret.put("connectionType", "unknown");
                ret.put("metered", false);
                call.resolve(ret);
                return;
            }
            Network active = cm.getActiveNetwork();
            NetworkCapabilities caps = active != null ? cm.getNetworkCapabilities(active) : null;
            if (caps == null || !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)) {
                ret.put("connected", false);
                ret.put("connectionType", "none");
                ret.put("metered", false);
                call.resolve(ret);
                return;
            }
            String type = "unknown";
            if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                type = "wifi";
            } else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) {
                type = "ethernet";
            } else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) {
                type = "cellular";
            }
            boolean metered = cm.isActiveNetworkMetered() || "cellular".equals(type);
            ret.put("connected", true);
            ret.put("connectionType", type);
            ret.put("metered", metered);
            call.resolve(ret);
        } catch (Exception e) {
            ret.put("connected", true);
            ret.put("connectionType", "unknown");
            ret.put("metered", false);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void setScreenOrientation(PluginCall call) {
        final String orientation = call.getString("orientation", "auto");
        final Activity activity = getActivity();
        if (activity == null) {
            JSObject ret = new JSObject();
            ret.put("applied", false);
            ret.put("orientation", orientation);
            call.resolve(ret);
            return;
        }
        final int requested;
        if ("portrait".equalsIgnoreCase(orientation)) {
            requested = ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT;
        } else if ("landscape".equalsIgnoreCase(orientation)) {
            requested = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE;
        } else {
            requested = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED;
        }
        activity.runOnUiThread(() -> {
            try {
                activity.setRequestedOrientation(requested);
                JSObject ret = new JSObject();
                ret.put("applied", true);
                ret.put("orientation", orientation);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Ekran yönü ayarlanamadı: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void getEnginesStatus(PluginCall call) {
        final Context appCtx = getContext() != null ? getContext().getApplicationContext() : null;
        if (appCtx == null) {
            call.reject("Uygulama bağlamı hazır değil.");
            return;
        }
        executor.execute(() -> {
            try {
                boolean wasReady = appCtx
                    .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .getBoolean(KEY_YTDLP_READY, false);
            File ytdlpDir = new File(new File(appCtx.getNoBackupFilesDir(), YoutubeDL.baseName), YoutubeDL.ytdlpDirName);
            boolean binaryExists = new File(ytdlpDir, YoutubeDL.ytdlpBin).exists();
            String ver = null;
            try {
                ver = YoutubeDL.getInstance().version(appCtx);
            } catch (Exception ignored) {}

            JSObject ret = new JSObject();
            ret.put("ytdlpInstalled", wasReady || binaryExists);
            ret.put("ytdlpVersion", ver != null && !ver.isEmpty() ? ver : (binaryExists ? "bundled-0.18.1" : "0.18.1"));
            ret.put("newpipeReady", true);
            ret.put("newpipeVersion", "v0.27.1");
            call.resolve(ret);
            } catch (Exception e) {
                call.reject("Motor durumu okunamadı: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void initNewPipe(PluginCall call) {
        executor.execute(() -> {
            try {
                ensureNewPipeReady();
                JSObject ret = new JSObject();
                ret.put("ready", true);
                ret.put("version", "v0.27.1");
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("NewPipe başlatılamadı: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void installOrUpdateYtDlp(PluginCall call) {
        final String channel = call.getString("channel", "stable");
        executor.execute(() -> {
            Context appCtx = getContext().getApplicationContext();
            try {
                ensureYtDlpReady(appCtx);
                YoutubeDL.UpdateChannel ch = "nightly".equalsIgnoreCase(channel)
                    ? YoutubeDL.UpdateChannel._NIGHTLY
                    : YoutubeDL.UpdateChannel._STABLE;
                String statusStr = "READY";
                try {
                    YoutubeDL.UpdateStatus st = YoutubeDL.getInstance().updateYoutubeDL(appCtx, ch);
                    if (st != null) statusStr = st.name();
                } catch (Exception updateErr) {
                    statusStr = "BUNDLED_READY (" + updateErr.getMessage() + ")";
                }
                String ver = YoutubeDL.getInstance().version(appCtx);
                JSObject ret = new JSObject();
                ret.put("installed", true);
                ret.put("status", statusStr);
                ret.put("version", ver != null && !ver.isEmpty() ? ver : "bundled-0.18.1");
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("yt-dlp kurulamadı: " + e.getMessage(), e);
            }
        });
    }

    private static int scoreAudioTrackOriginality(AudioStream a) {
        if (a == null) return 0;
        try {
            org.schabi.newpipe.extractor.stream.AudioTrackType tt = a.getAudioTrackType();
            if (tt == org.schabi.newpipe.extractor.stream.AudioTrackType.ORIGINAL) return 3;
            if (tt == org.schabi.newpipe.extractor.stream.AudioTrackType.DUBBED
                || tt == org.schabi.newpipe.extractor.stream.AudioTrackType.DESCRIPTIVE) {
                return 1;
            }
        } catch (Throwable ignored) {
        }
        try {
            String tn = a.getAudioTrackName();
            if (tn != null) {
                String low = tn.toLowerCase(Locale.ROOT);
                if (low.contains("original") || low.contains("orijinal")) return 3;
                if (low.contains("dubbed") || low.contains("auto-dub") || low.contains("descriptive")) return 1;
            }
        } catch (Throwable ignored) {
        }
        return 2;
    }

    private static AudioStream pickBestAudioStream(List<AudioStream> audios) {
        if (audios == null || audios.isEmpty()) return null;
        AudioStream bestAudio = null;
        int bestOrigScore = -1;
        for (AudioStream a : audios) {
            if (!a.isUrl() || a.getContent() == null || a.getContent().isEmpty()) continue;
            int aOrig = scoreAudioTrackOriginality(a);
            if (bestAudio == null) {
                bestAudio = a;
                bestOrigScore = aOrig;
                continue;
            }
            if (aOrig > bestOrigScore) {
                bestAudio = a;
                bestOrigScore = aOrig;
                continue;
            }
            if (aOrig < bestOrigScore) {
                continue;
            }
            boolean aM4a = a.getFormat() == MediaFormat.M4A;
            boolean bM4a = bestAudio.getFormat() == MediaFormat.M4A;
            if (aM4a && !bM4a) {
                bestAudio = a;
            } else if (aM4a == bM4a && a.getAverageBitrate() > bestAudio.getAverageBitrate()) {
                bestAudio = a;
            }
        }
        return bestAudio;
    }

    private static VideoStream pickMuxedVideoStream(List<VideoStream> videos, int targetHeight) {
        if (videos == null || videos.isEmpty()) return null;
        List<VideoStream> muxed = new ArrayList<>();
        for (VideoStream v : videos) {
            if (!v.isVideoOnly() && v.isUrl() && v.getContent() != null && !v.getContent().isEmpty()) {
                muxed.add(v);
            }
        }
        if (muxed.isEmpty()) return null;
        Collections.sort(muxed, Comparator.comparingInt(VideoStream::getHeight).reversed());
        for (VideoStream v : muxed) {
            if (targetHeight <= 0 || v.getHeight() <= targetHeight) {
                return v;
            }
        }
        return muxed.get(muxed.size() - 1);
    }

    private static boolean isWebmMediaFormat(MediaFormat fmt) {
        if (fmt == null) return false;
        if (fmt == MediaFormat.WEBM) return true;
        String suffix = fmt.getSuffix() != null ? fmt.getSuffix().toLowerCase(Locale.ROOT) : "";
        String mime = fmt.getMimeType() != null ? fmt.getMimeType().toLowerCase(Locale.ROOT) : "";
        return suffix.contains("webm") || mime.contains("webm") || mime.contains("opus");
    }

    private static AudioStream pickBestAudioForContainer(List<AudioStream> audios, boolean preferWebm) {
        if (audios == null || audios.isEmpty()) return null;
        AudioStream bestAudio = null;
        int bestOrigScore = -1;
        for (AudioStream a : audios) {
            if (!a.isUrl() || a.getContent() == null || a.getContent().isEmpty()) continue;
            boolean matchesContainer = preferWebm
                ? isWebmMediaFormat(a.getFormat())
                : (a.getFormat() == MediaFormat.M4A);
            if (!matchesContainer) continue;
            int aOrig = scoreAudioTrackOriginality(a);
            if (bestAudio == null || aOrig > bestOrigScore) {
                bestAudio = a;
                bestOrigScore = aOrig;
            } else if (aOrig == bestOrigScore && a.getAverageBitrate() > bestAudio.getAverageBitrate()) {
                bestAudio = a;
            }
        }
        return bestAudio;
    }

    private static boolean isCodecSupportedForMux(String codecLower, boolean isWebm) {
        if (codecLower == null || codecLower.isEmpty()) return true;
        if (codecLower.startsWith("av01")) {
            // Android 10 (API 29) added MediaMuxer AV1 support for MP4/WebM
            return Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q;
        }
        if (isWebm) {
            return codecLower.startsWith("vp9") || codecLower.startsWith("vp09") || codecLower.startsWith("vp8") || codecLower.isEmpty();
        }
        if (codecLower.startsWith("vp9") || codecLower.startsWith("vp09") || codecLower.startsWith("vp8")) {
            return false;
        }
        return true;
    }

    private static int scoreVideoCodecCompatibility(VideoStream v) {
        String codec = v.getCodec() != null ? v.getCodec().toLowerCase(Locale.ROOT) : "";
        boolean isMp4 = v.getFormat() == MediaFormat.MPEG_4;
        if (isMp4 && codec.startsWith("avc1")) return 5; // Universal H.264 MP4
        if (isMp4 && (codec.startsWith("hvc1") || codec.startsWith("hev1"))) return 4; // HEVC MP4
        if (isWebmMediaFormat(v.getFormat()) && (codec.startsWith("vp9") || codec.startsWith("vp09"))) return 3; // VP9 WebM (1440p/4K)
        if (isMp4 && codec.startsWith("av01")) return 2; // AV1 MP4 (API 29+)
        if (isWebmMediaFormat(v.getFormat())) return 1;
        return 2;
    }

    private static VideoStream pickAdaptiveVideoStream(
        List<VideoStream> videoOnlyList,
        int targetHeight,
        boolean prefer60fps,
        boolean allowWebm
    ) {
        if (videoOnlyList == null || videoOnlyList.isEmpty()) return null;
        List<VideoStream> candidates = new ArrayList<>();
        for (VideoStream v : videoOnlyList) {
            if (!v.isUrl() || v.getContent() == null || v.getContent().isEmpty()) continue;
            boolean isMp4 = v.getFormat() == MediaFormat.MPEG_4;
            boolean isWebm = isWebmMediaFormat(v.getFormat());
            if (!isMp4 && !(allowWebm && isWebm)) continue;
            String codec = v.getCodec() != null ? v.getCodec().toLowerCase(Locale.ROOT) : "";
            if (!isCodecSupportedForMux(codec, isWebm)) continue;
            candidates.add(v);
        }
        if (candidates.isEmpty()) return null;

        Collections.sort(candidates, (a, b) -> {
            int cmp = Integer.compare(b.getHeight(), a.getHeight());
            if (cmp != 0) return cmp;
            if (prefer60fps) {
                boolean a60 = a.getFps() >= 50;
                boolean b60 = b.getFps() >= 50;
                if (a60 != b60) return Boolean.compare(b60, a60);
            }
            int codecCmp = Integer.compare(scoreVideoCodecCompatibility(b), scoreVideoCodecCompatibility(a));
            if (codecCmp != 0) return codecCmp;
            int fpsCmp = Integer.compare(b.getFps(), a.getFps());
            if (fpsCmp != 0) return fpsCmp;
            return Integer.compare(b.getBitrate(), a.getBitrate());
        });

        for (VideoStream v : candidates) {
            if (targetHeight <= 0 || v.getHeight() <= targetHeight) {
                return v;
            }
        }
        return candidates.get(candidates.size() - 1);
    }

    private static VideoStream pickAdaptiveMp4VideoStream(List<VideoStream> videoOnlyList, int targetHeight) {
        return pickAdaptiveVideoStream(videoOnlyList, targetHeight, false, false);
    }

    private static long estimateStreamBytes(int videoBitrate, int audioBitrate, long durationSec) {
        if (durationSec <= 0L) return 0L;
        long totalBps = Math.max(0L, (long) videoBitrate) + Math.max(0L, (long) audioBitrate);
        if (totalBps <= 0L) return 0L;
        return (totalBps * durationSec) / 8L;
    }

    @PluginMethod
    public void probeNewPipeFormats(PluginCall call) {
        final String url = call.getString("url", "");
        if (url == null || url.trim().isEmpty()) {
            call.reject("Bağlantı adresi boş.");
            return;
        }
        executor.execute(() -> {
            try {
                ensureNewPipeReady();
                StreamInfo info = StreamInfo.getInfo(url.trim());
                String rawTitle = info.getName() != null ? info.getName().trim() : "";
                String uploader = info.getUploaderName() != null ? info.getUploaderName().trim() : "";
                long durationSec = Math.max(0L, info.getDuration());

                String thumbUrl = null;
                List<Image> thumbs = info.getThumbnails();
                if (thumbs != null && !thumbs.isEmpty()) {
                    thumbUrl = thumbs.get(thumbs.size() - 1).getUrl();
                }

                AudioStream bestM4a = pickBestAudioForContainer(info.getAudioStreams(), false);
                AudioStream bestWebmAudio = pickBestAudioForContainer(info.getAudioStreams(), true);
                int m4aBps = bestM4a != null ? Math.max(0, bestM4a.getAverageBitrate()) : 128000;
                int webmAudioBps = bestWebmAudio != null ? Math.max(0, bestWebmAudio.getAverageBitrate()) : 160000;

                // Collect best playable video candidate per (height, highFps) slot
                Map<String, VideoStream> bestBySlot = new LinkedHashMap<>();
                List<VideoStream> combined = new ArrayList<>();
                if (info.getVideoOnlyStreams() != null) combined.addAll(info.getVideoOnlyStreams());
                if (info.getVideoStreams() != null) combined.addAll(info.getVideoStreams());

                for (VideoStream v : combined) {
                    if (v == null || !v.isUrl() || v.getContent() == null || v.getContent().isEmpty()) continue;
                    int h = v.getHeight();
                    if (h <= 0) continue;
                    boolean isWebm = isWebmMediaFormat(v.getFormat());
                    boolean isMp4 = v.getFormat() == MediaFormat.MPEG_4;
                    if (!isMp4 && !isWebm) continue;
                    String codec = v.getCodec() != null ? v.getCodec().toLowerCase(Locale.ROOT) : "";
                    if (!isCodecSupportedForMux(codec, isWebm)) continue;
                    // Require matching audio stream if video-only
                    if (v.isVideoOnly()) {
                        if (isWebm && bestWebmAudio == null) continue;
                        if (isMp4 && bestM4a == null) continue;
                    }
                    int fps = v.getFps() > 0 ? v.getFps() : 30;
                    boolean is60 = fps >= 50;
                    String slotKey = h + (is60 ? "p60" : "p");
                    VideoStream prev = bestBySlot.get(slotKey);
                    if (prev == null) {
                        bestBySlot.put(slotKey, v);
                    } else {
                        int prevScore = scoreVideoCodecCompatibility(prev) * 10 + (prev.isVideoOnly() ? 0 : 1);
                        int curScore = scoreVideoCodecCompatibility(v) * 10 + (v.isVideoOnly() ? 0 : 1);
                        if (curScore > prevScore || (curScore == prevScore && v.getBitrate() > prev.getBitrate())) {
                            bestBySlot.put(slotKey, v);
                        }
                    }
                }

                List<VideoStream> sortedVideos = new ArrayList<>(bestBySlot.values());
                Collections.sort(sortedVideos, (a, b) -> {
                    int hCmp = Integer.compare(b.getHeight(), a.getHeight());
                    if (hCmp != 0) return hCmp;
                    return Integer.compare(b.getFps(), a.getFps());
                });

                JSArray videoFormats = new JSArray();
                for (VideoStream v : sortedVideos) {
                    int h = v.getHeight();
                    int fps = v.getFps() > 0 ? v.getFps() : 30;
                    boolean is60 = fps >= 50;
                    boolean isWebm = isWebmMediaFormat(v.getFormat());
                    String id = is60 ? (h + "p60") : (h + "p");
                    int vBps = v.getBitrate() > 0 ? v.getBitrate() : 0;
                    int aBps = v.isVideoOnly() ? (isWebm ? webmAudioBps : m4aBps) : 0;
                    long estBytes = estimateStreamBytes(vBps, aBps, durationSec);

                    JSObject vf = new JSObject();
                    vf.put("id", id);
                    vf.put("height", h);
                    vf.put("fps", fps);
                    vf.put("codec", v.getCodec() != null ? v.getCodec() : (isWebm ? "vp9" : "avc1"));
                    vf.put("container", isWebm ? "webm" : "mp4");
                    vf.put("bitrate", vBps);
                    vf.put("estimatedBytes", estBytes);
                    vf.put("isAdaptive", v.isVideoOnly());
                    vf.put("itag", v.getItag());
                    videoFormats.put(vf);
                }

                JSArray audioFormats = new JSArray();
                if (info.getAudioStreams() != null) {
                    List<AudioStream> audios = new ArrayList<>();
                    for (AudioStream a : info.getAudioStreams()) {
                        if (a != null && a.isUrl() && a.getContent() != null && !a.getContent().isEmpty()) {
                            audios.add(a);
                        }
                    }
                    Collections.sort(audios, (a, b) -> {
                        int origCmp = Integer.compare(scoreAudioTrackOriginality(b), scoreAudioTrackOriginality(a));
                        if (origCmp != 0) return origCmp;
                        return Integer.compare(b.getAverageBitrate(), a.getAverageBitrate());
                    });
                    Set<String> seenAudio = new HashSet<>();
                    for (AudioStream a : audios) {
                        MediaFormat fmt = a.getFormat();
                        String container = fmt != null && fmt.getSuffix() != null ? fmt.getSuffix() : "m4a";
                        int kbps = Math.max(0, a.getAverageBitrate());
                        String key = container + "_" + kbps;
                        if (seenAudio.contains(key)) continue;
                        seenAudio.add(key);
                        long estBytes = estimateStreamBytes(0, kbps * 1000, durationSec);
                        JSObject af = new JSObject();
                        af.put("id", key);
                        af.put("codec", a.getCodec() != null ? a.getCodec() : container);
                        af.put("container", container);
                        af.put("bitrate", kbps * 1000);
                        af.put("estimatedBytes", estBytes);
                        audioFormats.put(af);
                        if (audioFormats.length() >= 6) break;
                    }
                }

                JSObject ret = new JSObject();
                ret.put("title", rawTitle);
                ret.put("uploader", uploader);
                ret.put("durationSec", durationSec);
                if (thumbUrl != null) ret.put("thumbnailUrl", thumbUrl);
                ret.put("videoFormats", videoFormats);
                ret.put("audioFormats", audioFormats);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("NewPipe format tarama hatası: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void extractWithNewPipe(PluginCall call) {
        final String url = call.getString("url", "");
        final String mode = call.getString("mode", "video");
        final String quality = call.getString("quality", "720p");
        if (url == null || url.trim().isEmpty()) {
            call.reject("Bağlantı adresi boş.");
            return;
        }

        executor.execute(() -> {
            try {
                ensureNewPipeReady();
                StreamInfo info = StreamInfo.getInfo(url.trim());
                String rawTitle = info.getName() != null ? info.getName().trim() : "morph-media";
                String safeBase = sanitizeBaseName(rawTitle);
                long durationSec = Math.max(0L, info.getDuration());

                String thumbUrl = null;
                List<Image> thumbs = info.getThumbnails();
                if (thumbs != null && !thumbs.isEmpty()) {
                    Image bestImg = thumbs.get(thumbs.size() - 1);
                    thumbUrl = bestImg.getUrl();
                }

                if ("thumbnail".equalsIgnoreCase(mode)) {
                    if (thumbUrl == null || thumbUrl.isEmpty()) {
                        call.reject("Bu içerikte kapak görseli bulunamadı.");
                        return;
                    }
                    JSObject ret = new JSObject();
                    ret.put("url", thumbUrl);
                    ret.put("title", rawTitle);
                    ret.put("suggestedName", safeBase + "-cover.jpg");
                    ret.put("mimeType", "image/jpeg");
                    ret.put("durationSec", durationSec);
                    ret.put("adaptiveMuxRequired", false);
                    ret.put("thumbnailUrl", thumbUrl);
                    call.resolve(ret);
                    return;
                }

                AudioStream bestAudio = pickBestAudioStream(info.getAudioStreams());

                if ("audio".equalsIgnoreCase(mode)) {
                    if (bestAudio != null) {
                        MediaFormat fmt = bestAudio.getFormat();
                        String ext = fmt != null && fmt.getSuffix() != null ? fmt.getSuffix() : "m4a";
                        String mime = fmt != null && fmt.getMimeType() != null ? fmt.getMimeType() : "audio/mp4";
                        JSObject ret = new JSObject();
                        ret.put("url", bestAudio.getContent());
                        ret.put("title", rawTitle);
                        ret.put("suggestedName", safeBase + "." + ext);
                        ret.put("mimeType", mime);
                        ret.put("durationSec", durationSec);
                        ret.put("adaptiveMuxRequired", false);
                        if (thumbUrl != null) ret.put("thumbnailUrl", thumbUrl);
                        call.resolve(ret);
                        return;
                    }
                    call.reject("Bu bağlantıda ses akışı bulunamadı.");
                    return;
                }

                int targetHeight = parseQualityHeight(quality);
                boolean prefer60 = wantsHighFps(quality);
                VideoStream muxedChosen = pickMuxedVideoStream(info.getVideoStreams(), targetHeight);
                VideoStream adaptiveMp4 = pickAdaptiveVideoStream(info.getVideoOnlyStreams(), targetHeight, prefer60, false);
                VideoStream adaptiveAny = pickAdaptiveVideoStream(info.getVideoOnlyStreams(), targetHeight, prefer60, true);
                AudioStream bestM4a = pickBestAudioForContainer(info.getAudioStreams(), false);
                AudioStream bestWebmAudio = pickBestAudioForContainer(info.getAudioStreams(), true);

                // Pick adaptive stream (WebM VP9 for 1440p/4K when MP4 cannot reach targetHeight, or MP4 H.264/HEVC/AV1)
                VideoStream chosenAdaptive = null;
                AudioStream chosenAdaptiveAudio = null;
                boolean chosenAdaptiveIsWebm = false;
                if (adaptiveAny != null && isWebmMediaFormat(adaptiveAny.getFormat()) && bestWebmAudio != null) {
                    if (adaptiveMp4 == null || adaptiveAny.getHeight() > adaptiveMp4.getHeight()) {
                        chosenAdaptive = adaptiveAny;
                        chosenAdaptiveAudio = bestWebmAudio;
                        chosenAdaptiveIsWebm = true;
                    }
                }
                if (chosenAdaptive == null && adaptiveMp4 != null && bestM4a != null) {
                    chosenAdaptive = adaptiveMp4;
                    chosenAdaptiveAudio = bestM4a;
                    chosenAdaptiveIsWebm = false;
                }

                // Prefer adaptive DASH over progressive 360p/720p whenever adaptive achieves higher quality (or muxed is absent)
                if (chosenAdaptive != null && chosenAdaptiveAudio != null &&
                    (muxedChosen == null || chosenAdaptive.getHeight() > muxedChosen.getHeight() ||
                     (prefer60 && chosenAdaptive.getHeight() == muxedChosen.getHeight() && chosenAdaptive.getFps() >= 50 && muxedChosen.getFps() < 50))) {
                    JSObject ret = new JSObject();
                    ret.put("url", chosenAdaptive.getContent());
                    ret.put("audioUrl", chosenAdaptiveAudio.getContent());
                    ret.put("title", rawTitle);
                    ret.put("suggestedName", safeBase + (chosenAdaptiveIsWebm ? ".webm" : ".mp4"));
                    ret.put("mimeType", chosenAdaptiveIsWebm ? "video/webm" : "video/mp4");
                    ret.put("durationSec", durationSec);
                    ret.put("adaptiveMuxRequired", true);
                    ret.put("resolution", chosenAdaptive.getHeight() + "p");
                    if (thumbUrl != null) ret.put("thumbnailUrl", thumbUrl);
                    call.resolve(ret);
                    return;
                }

                if (muxedChosen != null) {
                    MediaFormat fmt = muxedChosen.getFormat();
                    String ext = fmt != null && fmt.getSuffix() != null ? fmt.getSuffix() : "mp4";
                    String mime = fmt != null && fmt.getMimeType() != null ? fmt.getMimeType() : "video/mp4";
                    JSObject ret = new JSObject();
                    ret.put("url", muxedChosen.getContent());
                    ret.put("title", rawTitle);
                    ret.put("suggestedName", safeBase + "." + ext);
                    ret.put("mimeType", mime);
                    ret.put("durationSec", durationSec);
                    ret.put("adaptiveMuxRequired", false);
                    ret.put("resolution", muxedChosen.getHeight() + "p");
                    if (thumbUrl != null) ret.put("thumbnailUrl", thumbUrl);
                    call.resolve(ret);
                    return;
                }

                if (adaptiveMp4 != null) {
                    JSObject ret = new JSObject();
                    ret.put("url", adaptiveMp4.getContent());
                    ret.put("title", rawTitle);
                    ret.put("suggestedName", safeBase + ".mp4");
                    ret.put("mimeType", "video/mp4");
                    ret.put("durationSec", durationSec);
                    ret.put("adaptiveMuxRequired", false);
                    ret.put("resolution", adaptiveMp4.getHeight() + "p");
                    if (thumbUrl != null) ret.put("thumbnailUrl", thumbUrl);
                    call.resolve(ret);
                    return;
                }

                String hlsUrl = info.getHlsUrl();
                if (hlsUrl != null && !hlsUrl.isEmpty()) {
                    JSObject ret = new JSObject();
                    ret.put("url", hlsUrl);
                    ret.put("title", rawTitle);
                    ret.put("suggestedName", safeBase + ".mp4");
                    ret.put("mimeType", "application/vnd.apple.mpegurl");
                    ret.put("durationSec", durationSec);
                    ret.put("adaptiveMuxRequired", false);
                    if (thumbUrl != null) ret.put("thumbnailUrl", thumbUrl);
                    call.resolve(ret);
                    return;
                }

                call.reject("NewPipe bu bağlantı için indirilebilir akış bulamadı.");
            } catch (Exception e) {
                call.reject("NewPipe çözümleme hatası: " + e.getMessage(), e);
            }
        });
    }

    // [Roadmap 1.9] Real Playlist Expander (NewPipe PlaylistInfo + yt-dlp --flat-playlist -J fallback)
    @PluginMethod
    public void expandPlaylist(PluginCall call) {
        final String rawUrl = call.getString("url", "");
        final int maxItems = Math.max(1, Math.min(200, call.getInt("maxItems", 100)));
        final String trimmedUrl = rawUrl != null ? rawUrl.trim() : "";
        if (trimmedUrl.isEmpty() || !trimmedUrl.matches("(?i)^https?://.+")) {
            call.reject("Geçerli bir oynatma listesi bağlantısı girin.");
            return;
        }
        final Context appCtx = getContext() != null ? getContext().getApplicationContext() : null;
        if (appCtx == null) {
            call.reject("Uygulama bağlamı hazır değil.");
            return;
        }

        executor.execute(() -> {
            // Tier 1: NewPipe PlaylistInfo (fast, zero Python overhead for YouTube/SoundCloud/etc.)
            try {
                ensureNewPipeReady();
                PlaylistInfo plInfo = PlaylistInfo.getInfo(trimmedUrl);
                if (plInfo != null) {
                    List<StreamInfoItem> collected = new ArrayList<>();
                    List<StreamInfoItem> initial = plInfo.getRelatedItems();
                    if (initial != null) {
                        for (StreamInfoItem item : initial) {
                            if (item != null && item.getUrl() != null && !item.getUrl().trim().isEmpty()) {
                                collected.add(item);
                                if (collected.size() >= maxItems) break;
                            }
                        }
                    }
                    org.schabi.newpipe.extractor.Page nextPage = plInfo.getNextPage();
                    int pageGuard = 0;
                    while (nextPage != null && collected.size() < maxItems && pageGuard < 3) {
                        pageGuard++;
                        try {
                            org.schabi.newpipe.extractor.ListExtractor.InfoItemsPage<StreamInfoItem> more =
                                PlaylistInfo.getMoreItems(plInfo.getService(), plInfo.getUrl(), nextPage);
                            if (more == null || more.getItems() == null || more.getItems().isEmpty()) break;
                            for (StreamInfoItem item : more.getItems()) {
                                if (item != null && item.getUrl() != null && !item.getUrl().trim().isEmpty()) {
                                    collected.add(item);
                                    if (collected.size() >= maxItems) break;
                                }
                            }
                            nextPage = more.getNextPage();
                        } catch (Throwable ignored) {
                            break;
                        }
                    }
                    if (!collected.isEmpty()) {
                        JSArray itemsArr = new JSArray();
                        for (StreamInfoItem it : collected) {
                            JSObject obj = new JSObject();
                            obj.put("url", it.getUrl());
                            obj.put("title", it.getName() != null ? it.getName().trim() : it.getUrl());
                            obj.put("durationSec", Math.max(0L, it.getDuration()));
                            List<Image> thumbs = it.getThumbnails();
                            String thumb = (thumbs != null && !thumbs.isEmpty())
                                ? thumbs.get(thumbs.size() - 1).getUrl()
                                : "";
                            obj.put("thumbnail", thumb != null ? thumb : "");
                            itemsArr.put(obj);
                        }
                        JSObject ret = new JSObject();
                        ret.put("title", plInfo.getName() != null ? plInfo.getName().trim() : "Oynatma Listesi");
                        ret.put("count", collected.size());
                        ret.put("items", itemsArr);
                        ret.put("engine", "newpipe");
                        call.resolve(ret);
                        return;
                    }
                }
            } catch (Throwable ignored) {
                // Fall through to yt-dlp --flat-playlist -J
            }

            // Tier 2: yt-dlp --flat-playlist -J (supports YouTube Mix, SoundCloud, Vimeo, TikTok/IG collections, etc.)
            try {
                ensureYtDlpReady(appCtx);
                YoutubeDLRequest req = new YoutubeDLRequest(trimmedUrl);
                req.addOption("--flat-playlist");
                req.addOption("-J");
                req.addOption("--no-warnings");
                req.addOption("--playlist-end", String.valueOf(maxItems));
                YoutubeDLResponse resp = YoutubeDL.getInstance().execute(req, "pl-" + System.currentTimeMillis(), null);
                String out = resp != null ? resp.getOut() : "";
                if (out == null || out.trim().isEmpty()) {
                    call.reject("Oynatma listesi içeriği okunamadı.");
                    return;
                }
                JSONObject root = new JSONObject(out.trim());
                String plTitle = root.optString("title", "Oynatma Listesi");
                JSONArray entries = root.optJSONArray("entries");
                JSArray itemsArr = new JSArray();
                if (entries != null) {
                    int n = Math.min(entries.length(), maxItems);
                    for (int i = 0; i < n; i++) {
                        JSONObject e = entries.optJSONObject(i);
                        if (e == null) continue;
                        String itemUrl = e.optString("webpage_url", "");
                        if (itemUrl.isEmpty()) itemUrl = e.optString("url", "");
                        String idStr = e.optString("id", "");
                        if (!itemUrl.startsWith("http://") && !itemUrl.startsWith("https://")) {
                            if (!idStr.isEmpty() && (trimmedUrl.contains("youtube.com") || trimmedUrl.contains("youtu.be"))) {
                                itemUrl = "https://www.youtube.com/watch?v=" + idStr;
                            } else {
                                continue;
                            }
                        }
                        String itemTitle = e.optString("title", itemUrl);
                        long dur = Math.max(0L, Math.round(e.optDouble("duration", 0.0)));
                        String thumb = e.optString("thumbnail", "");
                        if (thumb.isEmpty()) {
                            JSONArray thArr = e.optJSONArray("thumbnails");
                            if (thArr != null && thArr.length() > 0) {
                                JSONObject lastTh = thArr.optJSONObject(thArr.length() - 1);
                                if (lastTh != null) thumb = lastTh.optString("url", "");
                            }
                        }
                        JSObject obj = new JSObject();
                        obj.put("url", itemUrl);
                        obj.put("title", itemTitle);
                        obj.put("durationSec", dur);
                        obj.put("thumbnail", thumb);
                        itemsArr.put(obj);
                    }
                }
                if (itemsArr.length() == 0) {
                    call.reject("Bu bağlantıda oynatma listesi öğesi bulunamadı.");
                    return;
                }
                JSObject ret = new JSObject();
                ret.put("title", plTitle);
                ret.put("count", itemsArr.length());
                ret.put("items", itemsArr);
                ret.put("engine", "ytdlp");
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Oynatma listesi çözümlenemedi: " + cleanYtDlpErrorMessage(e.getMessage()), e);
            }
        });
    }

    @PluginMethod
    public void downloadWithNewPipe(PluginCall call) {
        final String url = call.getString("url", "");
        final String mode = call.getString("mode", "video");
        final String quality = call.getString("quality", "720p");
        final String processId = call.getString("processId", "morph-np-" + System.currentTimeMillis());
        final String trimStart = call.getString("trimStart", "");
        final String trimEnd = call.getString("trimEnd", "");
        final boolean autoSubFolder = Boolean.TRUE.equals(call.getBoolean("autoSubFolder", false));
        final double rawTrimStartSec = parseTrimSeconds(trimStart);
        final double rawTrimEndSec = parseTrimSeconds(trimEnd);

        if (url == null || url.trim().isEmpty()) {
            call.reject("Bağlantı adresi boş.");
            return;
        }

        final AtomicBoolean cancelFlag = new AtomicBoolean(false);
        newPipeJobs.put(processId, cancelFlag);
        requestNotificationPermissionIfNeeded();

        executor.execute(() -> {
            Context appCtx = getContext().getApplicationContext();
            File stageDir = new File(appCtx.getCacheDir(), "newpipe-" + processId.replaceAll("[^a-zA-Z0-9_-]", ""));
            if (!stageDir.exists()) stageDir.mkdirs();
            PowerManager.WakeLock wakeLock = acquireWakeLockSafe(appCtx, "newpipe");
            WifiManager.WifiLock wifiLock = acquireWifiLockSafe(appCtx, "newpipe");
            startDownloadServiceSafe(appCtx, "Medya hazırlanıyor…");

            try {
                ensureNewPipeReady();
                emitNewPipeProgress(processId, 6f, "Akış çözümleniyor…");
                updateDownloadServiceProgressSafe(appCtx, "Akış çözümleniyor…", 6);

                StreamInfo info = StreamInfo.getInfo(url.trim());
                if (cancelFlag.get()) throw new InterruptedException("Cancelled");

                String rawTitle = info.getName() != null ? info.getName().trim() : "morph-media";
                String safeBase = sanitizeBaseName(rawTitle);
                final String notifTitle = rawTitle.length() > 48 ? rawTitle.substring(0, 48) + "…" : rawTitle;
                long streamDurationSec = Math.max(0L, info.getDuration());
                int requestedHeight = "video".equalsIgnoreCase(mode) ? parseQualityHeight(quality) : 0;

                double effTrimStartSec = rawTrimStartSec >= 0.0 ? rawTrimStartSec : -1.0;
                double effTrimEndSec = rawTrimEndSec >= 0.0
                    ? (streamDurationSec > 0L ? Math.min(rawTrimEndSec, (double) streamDurationSec) : rawTrimEndSec)
                    : -1.0;
                boolean isFullSpan = effTrimStartSec <= 0.1 && streamDurationSec > 0L && effTrimEndSec >= (streamDurationSec - 0.5);
                boolean hasTrimRange = !"thumbnail".equalsIgnoreCase(mode)
                    && !isFullSpan
                    && effTrimStartSec >= 0.0
                    && effTrimEndSec > effTrimStartSec + 0.1;
                double trimDurSec = hasTrimRange ? (effTrimEndSec - effTrimStartSec) : 0.0;
                String trimStartArg = hasTrimRange ? String.format(Locale.US, "%.3f", effTrimStartSec) : "";
                String trimDurArg = hasTrimRange ? String.format(Locale.US, "%.3f", trimDurSec) : "";

                File docsMorph = getPublicMorphSubDir(appCtx, autoSubFolder ? resolveSubFolderForMode(mode, "") : "");
                File producedFile;
                String finalMime;

                if ("thumbnail".equalsIgnoreCase(mode)) {
                    List<Image> thumbs = info.getThumbnails();
                    if (thumbs == null || thumbs.isEmpty()) {
                        throw new IOException("Bu içerikte kapak görseli bulunamadı.");
                    }
                    String thumbUrl = thumbs.get(thumbs.size() - 1).getUrl();
                    producedFile = new File(stageDir, safeBase + "-cover.jpg");
                    final long thumbStartMs = android.os.SystemClock.uptimeMillis();
                    downloadStreamRangeChunked(thumbUrl, producedFile, cancelFlag, (dl, tot) -> {
                        float pct = tot > 0 ? (10f + (dl * 86f / tot)) : 55f;
                        double elSec = Math.max(0.15, (android.os.SystemClock.uptimeMillis() - thumbStartMs) / 1000.0);
                        long spd = dl > 0L ? Math.round(dl / elSec) : 0L;
                        emitNewPipeProgress(processId, pct, "Kapak indiriliyor…", dl, Math.max(0L, tot), spd);
                        updateDownloadServiceProgressSafe(appCtx, notifTitle, Math.round(pct), spd, tot > dl && spd > 0 ? (int) ((tot - dl) / spd) : 0);
                    });
                    finalMime = "image/jpeg";
                } else if ("audio".equalsIgnoreCase(mode)) {
                    // [Roadmap 1.6] Honor requested audio format/quality (opus_160, mp3_320, mp3_192, m4a_256)
                    final String qLower = quality != null ? quality.trim().toLowerCase(Locale.ROOT) : "";
                    final boolean wantsOpus = qLower.contains("opus");
                    final boolean wantsMp3 = qLower.contains("mp3");
                    final String mp3Bitrate = qLower.contains("192") ? "192k" : (qLower.contains("128") ? "128k" : "320k");
                    AudioStream bestAudio = wantsOpus
                        ? pickBestAudioForContainer(info.getAudioStreams(), true)
                        : pickBestAudioForContainer(info.getAudioStreams(), false);
                    if (bestAudio == null) {
                        bestAudio = pickBestAudioStream(info.getAudioStreams());
                    }
                    if (bestAudio == null) {
                        throw new IOException("NewPipe uygun ses akışı bulamadı.");
                    }
                    MediaFormat fmt = bestAudio.getFormat();
                    String ext = fmt != null && fmt.getSuffix() != null ? fmt.getSuffix() : (wantsOpus ? "opus" : "m4a");
                    finalMime = fmt != null && fmt.getMimeType() != null ? fmt.getMimeType() : (wantsOpus ? "audio/webm" : "audio/mp4");
                    producedFile = new File(stageDir, safeBase + (hasTrimRange ? "-clip." : ".") + ext);

                    boolean trimmedFastOk = false;
                    if (hasTrimRange) {
                        emitNewPipeProgress(processId, 10f, "Ses kesiti hazırlanıyor…");
                        updateDownloadServiceProgressSafe(appCtx, notifTitle, 10);
                        List<String> ffArgs = new ArrayList<>();
                        ffArgs.add("-y");
                        ffArgs.add("-nostdin");
                        ffArgs.add("-loglevel");
                        ffArgs.add("error");
                        ffArgs.add("-reconnect");
                        ffArgs.add("1");
                        ffArgs.add("-reconnect_streamed");
                        ffArgs.add("1");
                        ffArgs.add("-reconnect_delay_max");
                        ffArgs.add("5");
                        ffArgs.add("-user_agent");
                        ffArgs.add(USER_AGENT);
                        ffArgs.add("-headers");
                        ffArgs.add("Origin: https://www.youtube.com\r\nReferer: https://www.youtube.com/\r\n");
                        if (effTrimStartSec > 0.0) {
                            ffArgs.add("-ss");
                            ffArgs.add(trimStartArg);
                        }
                        ffArgs.add("-i");
                        ffArgs.add(bestAudio.getContent());
                        ffArgs.add("-t");
                        ffArgs.add(trimDurArg);
                        ffArgs.add("-vn");
                        ffArgs.add("-c");
                        ffArgs.add("copy");
                        ffArgs.add("-avoid_negative_ts");
                        ffArgs.add("make_zero");
                        if ("m4a".equalsIgnoreCase(ext)) {
                            ffArgs.add("-movflags");
                            ffArgs.add("+faststart");
                        }
                        ffArgs.add(producedFile.getAbsolutePath());
                        trimmedFastOk = runInternalNativeFfmpegWithProgress(
                            appCtx,
                            stageDir,
                            ffArgs,
                            trimDurSec,
                            producedFile,
                            cancelFlag,
                            (frac, bytesLoaded, estTotal, speedBps) -> {
                                float pct = 12f + frac * 80f;
                                String status = bytesLoaded > 0L
                                    ? "Ses kesiti indiriliyor · " + formatBytesReadable(bytesLoaded)
                                        + (speedBps > 0L ? " · " + formatBytesReadable(speedBps) + "/sn" : "")
                                    : "Ses kesiti indiriliyor…";
                                emitNewPipeProgress(processId, pct, status, bytesLoaded, estTotal, speedBps);
                                updateDownloadServiceProgressSafe(appCtx, notifTitle, Math.round(pct));
                            }
                        ) && producedFile.exists() && producedFile.length() > 1024L;
                        if (trimmedFastOk) {
                            emitNewPipeProgress(processId, 95f, "Ses kesiti doğrulanıyor ve birleştiriliyor…", producedFile.length(), producedFile.length(), 0L);
                        }

                        // Tier 2: Pure Android OS HTTP Range seek clip (no FFmpeg needed, downloads only clip bytes)
                        if (!trimmedFastOk) {
                            final long muxStartMs = android.os.SystemClock.uptimeMillis();
                            final File clipOutFile = producedFile;
                            trimmedFastOk = trimSingleSourceWithAndroidMuxer(
                                bestAudio.getContent(),
                                true,
                                clipOutFile,
                                effTrimStartSec,
                                trimDurSec,
                                true,
                                cancelFlag,
                                (frac, stage) -> {
                                    float pct = 14f + frac * 80f;
                                    long curBytes = clipOutFile.exists() ? clipOutFile.length() : 0L;
                                    double elSec = Math.max(0.2, (android.os.SystemClock.uptimeMillis() - muxStartMs) / 1000.0);
                                    long spd = curBytes > 0L ? Math.round(curBytes / elSec) : 0L;
                                    long estTot = (frac >= 0.08f && curBytes > 0L) ? Math.max(curBytes, Math.round(curBytes / frac)) : 0L;
                                    emitNewPipeProgress(processId, pct, stage, curBytes, estTot, spd);
                                    updateDownloadServiceProgressSafe(appCtx, notifTitle, Math.round(pct));
                                }
                            );
                        }
                    }
                    if (!trimmedFastOk) {
                        File rawAudio = hasTrimRange ? new File(stageDir, "raw_audio." + ext) : producedFile;
                        final long audioDlStartMs = android.os.SystemClock.uptimeMillis();
                        downloadStreamRangeChunked(bestAudio.getContent(), rawAudio, cancelFlag, (dl, tot) -> {
                            float pct = tot > 0 ? (12f + (dl * (hasTrimRange ? 72f : 84f) / tot)) : 50f;
                            double elSec = Math.max(0.15, (android.os.SystemClock.uptimeMillis() - audioDlStartMs) / 1000.0);
                            long spd = dl > 0L ? Math.round(dl / elSec) : 0L;
                            emitNewPipeProgress(processId, pct, "Ses indiriliyor…", dl, Math.max(0L, tot), spd);
                            updateDownloadServiceProgressSafe(appCtx, notifTitle, Math.round(pct));
                        });
                        if (hasTrimRange) {
                            emitNewPipeProgress(processId, 86f, "Ses kesiti kırpılıyor…");
                            updateDownloadServiceProgressSafe(appCtx, notifTitle, 86);
                            if (!trimLocalMediaWithNativeFfmpeg(appCtx, stageDir, rawAudio, producedFile, effTrimStartSec, trimDurSec, true, cancelFlag)) {
                                throw new IOException("Ses kesiti kırpılamadı.");
                            }
                        }
                    }
                    // [Roadmap 1.6] Transcode to real MP3 (320k/192k) via bundled native FFmpeg when MP3 is requested
                    if (wantsMp3 && producedFile.exists() && !producedFile.getName().toLowerCase(Locale.ROOT).endsWith(".mp3")) {
                        emitNewPipeProgress(processId, 92f, "MP3 (" + mp3Bitrate + ") kodlanıyor…");
                        updateDownloadServiceProgressSafe(appCtx, notifTitle, 92);
                        File mp3Out = new File(stageDir, safeBase + (hasTrimRange ? "-clip.mp3" : ".mp3"));
                        List<String> mp3Args = new ArrayList<>();
                        mp3Args.add("-y");
                        mp3Args.add("-nostdin");
                        mp3Args.add("-loglevel");
                        mp3Args.add("error");
                        mp3Args.add("-i");
                        mp3Args.add(producedFile.getAbsolutePath());
                        mp3Args.add("-vn");
                        mp3Args.add("-c:a");
                        mp3Args.add("libmp3lame");
                        mp3Args.add("-b:a");
                        mp3Args.add(mp3Bitrate);
                        mp3Args.add("-id3v2_version");
                        mp3Args.add("3");
                        mp3Args.add("-metadata");
                        mp3Args.add("title=" + rawTitle);
                        if (info.getUploaderName() != null && !info.getUploaderName().trim().isEmpty()) {
                            mp3Args.add("-metadata");
                            mp3Args.add("artist=" + info.getUploaderName().trim());
                        }
                        mp3Args.add(mp3Out.getAbsolutePath());
                        if (runInternalNativeFfmpeg(appCtx, stageDir, mp3Args, cancelFlag)
                            && mp3Out.exists() && mp3Out.length() > 1024L) {
                            producedFile = mp3Out;
                            finalMime = "audio/mpeg";
                        }
                    }
                } else {
                    int targetHeight = parseQualityHeight(quality);
                    boolean prefer60 = wantsHighFps(quality);
                    VideoStream muxed = pickMuxedVideoStream(info.getVideoStreams(), targetHeight);

                    // Evaluate both MP4 (H.264/HEVC/AV1) and WebM (VP9 for 1440p/4K) adaptive DASH streams
                    VideoStream adaptiveMp4 = pickAdaptiveVideoStream(info.getVideoOnlyStreams(), targetHeight, prefer60, false);
                    VideoStream adaptiveAny = pickAdaptiveVideoStream(info.getVideoOnlyStreams(), targetHeight, prefer60, true);
                    AudioStream bestM4a = pickBestAudioForContainer(info.getAudioStreams(), false);
                    AudioStream bestWebmAudio = pickBestAudioForContainer(info.getAudioStreams(), true);

                    VideoStream adaptiveVideo = null;
                    AudioStream adaptiveAudio = null;
                    boolean useWebmMux = false;

                    if (adaptiveAny != null && isWebmMediaFormat(adaptiveAny.getFormat()) && bestWebmAudio != null) {
                        if (adaptiveMp4 == null || adaptiveAny.getHeight() > adaptiveMp4.getHeight()) {
                            adaptiveVideo = adaptiveAny;
                            adaptiveAudio = bestWebmAudio;
                            useWebmMux = true;
                        }
                    }
                    if (adaptiveVideo == null && adaptiveMp4 != null && bestM4a != null) {
                        adaptiveVideo = adaptiveMp4;
                        adaptiveAudio = bestM4a;
                        useWebmMux = false;
                    }

                    boolean preferAdaptiveOverMuxed =
                        adaptiveVideo != null && adaptiveAudio != null &&
                        (muxed == null ||
                         adaptiveVideo.getHeight() > muxed.getHeight() ||
                         (prefer60 && adaptiveVideo.getHeight() == muxed.getHeight() && adaptiveVideo.getFps() >= 50 && muxed.getFps() < 50));

                    if (preferAdaptiveOverMuxed) {
                        String outExt = useWebmMux ? ".webm" : ".mp4";
                        producedFile = new File(stageDir, safeBase + (hasTrimRange ? "-clip" : "") + outExt);
                        final String resLabel = adaptiveVideo.getHeight() + "p" + (adaptiveVideo.getFps() >= 50 ? "60" : "");
                        finalMime = useWebmMux ? "video/webm" : "video/mp4";

                        boolean trimmedFastOk = false;
                        if (hasTrimRange) {
                            emitNewPipeProgress(processId, 10f, "Video kesiti hazırlanıyor (" + resLabel + ")…");
                            updateDownloadServiceProgressSafe(appCtx, notifTitle + " (" + resLabel + ")", 10);
                            List<String> ffArgs = new ArrayList<>();
                            ffArgs.add("-y");
                            ffArgs.add("-nostdin");
                            ffArgs.add("-loglevel");
                            ffArgs.add("error");
                            ffArgs.add("-reconnect");
                            ffArgs.add("1");
                            ffArgs.add("-reconnect_streamed");
                            ffArgs.add("1");
                            ffArgs.add("-reconnect_delay_max");
                            ffArgs.add("5");
                            ffArgs.add("-user_agent");
                            ffArgs.add(USER_AGENT);
                            ffArgs.add("-headers");
                            ffArgs.add("Origin: https://www.youtube.com\r\nReferer: https://www.youtube.com/\r\n");
                            if (effTrimStartSec > 0.0) {
                                ffArgs.add("-ss");
                                ffArgs.add(trimStartArg);
                            }
                            ffArgs.add("-i");
                            ffArgs.add(adaptiveVideo.getContent());
                            ffArgs.add("-reconnect");
                            ffArgs.add("1");
                            ffArgs.add("-reconnect_streamed");
                            ffArgs.add("1");
                            ffArgs.add("-reconnect_delay_max");
                            ffArgs.add("5");
                            ffArgs.add("-user_agent");
                            ffArgs.add(USER_AGENT);
                            ffArgs.add("-headers");
                            ffArgs.add("Origin: https://www.youtube.com\r\nReferer: https://www.youtube.com/\r\n");
                            if (effTrimStartSec > 0.0) {
                                ffArgs.add("-ss");
                                ffArgs.add(trimStartArg);
                            }
                            ffArgs.add("-i");
                            ffArgs.add(adaptiveAudio.getContent());
                            ffArgs.add("-t");
                            ffArgs.add(trimDurArg);
                            ffArgs.add("-map");
                            ffArgs.add("0:v:0");
                            ffArgs.add("-map");
                            ffArgs.add("1:a:0");
                            ffArgs.add("-c");
                            ffArgs.add("copy");
                            ffArgs.add("-avoid_negative_ts");
                            ffArgs.add("make_zero");
                            ffArgs.add("-shortest");
                            if (!useWebmMux) {
                                ffArgs.add("-movflags");
                                ffArgs.add("+faststart");
                            }
                            ffArgs.add(producedFile.getAbsolutePath());
                            trimmedFastOk = runInternalNativeFfmpegWithProgress(
                                appCtx,
                                stageDir,
                                ffArgs,
                                trimDurSec,
                                producedFile,
                                cancelFlag,
                                (frac, bytesLoaded, estTotal, speedBps) -> {
                                    float pct = 12f + frac * 80f;
                                    String status = bytesLoaded > 0L
                                        ? "Video kesiti indiriliyor (" + resLabel + ") · " + formatBytesReadable(bytesLoaded)
                                            + (speedBps > 0L ? " · " + formatBytesReadable(speedBps) + "/sn" : "")
                                        : "Video kesiti indiriliyor (" + resLabel + ")…";
                                    emitNewPipeProgress(processId, pct, status, bytesLoaded, estTotal, speedBps);
                                    updateDownloadServiceProgressSafe(appCtx, notifTitle + " (" + resLabel + ")", Math.round(pct));
                                }
                            ) && producedFile.exists() && producedFile.length() > 4096L;
                            if (trimmedFastOk) {
                                emitNewPipeProgress(processId, 95f, "Kesit doğrulanıyor ve birleştiriliyor…", producedFile.length(), producedFile.length(), 0L);
                            }

                            // Tier 2: Pure Android OS HTTP Range seek clip (no FFmpeg binary needed,
                            // downloads ONLY the requested clip window instead of the entire video!)
                            if (!trimmedFastOk) {
                                final long muxStartMs = android.os.SystemClock.uptimeMillis();
                                final File clipOutFile = producedFile;
                                trimmedFastOk = trimAdaptiveWithAndroidMuxer(
                                    adaptiveVideo.getContent(),
                                    adaptiveAudio.getContent(),
                                    true,
                                    clipOutFile,
                                    effTrimStartSec,
                                    trimDurSec,
                                    useWebmMux,
                                    cancelFlag,
                                    (frac, stage) -> {
                                        float pct = 14f + frac * 80f;
                                        long curBytes = clipOutFile.exists() ? clipOutFile.length() : 0L;
                                        double elSec = Math.max(0.2, (android.os.SystemClock.uptimeMillis() - muxStartMs) / 1000.0);
                                        long spd = curBytes > 0L ? Math.round(curBytes / elSec) : 0L;
                                        long estTot = (frac >= 0.08f && curBytes > 0L) ? Math.max(curBytes, Math.round(curBytes / frac)) : 0L;
                                        emitNewPipeProgress(processId, pct, stage, curBytes, estTot, spd);
                                        updateDownloadServiceProgressSafe(appCtx, notifTitle + " (" + resLabel + ")", Math.round(pct));
                                    }
                                );
                            }
                        }

                        if (!trimmedFastOk) {
                            File videoPart = new File(stageDir, useWebmMux ? "video_track.webm" : "video_track.mp4");
                            File audioPart = new File(stageDir, useWebmMux ? "audio_track.webm" : "audio_track.m4a");

                            final long vidDlStartMs = android.os.SystemClock.uptimeMillis();
                            downloadStreamRangeChunked(adaptiveVideo.getContent(), videoPart, cancelFlag, (dl, tot) -> {
                                float pct = tot > 0 ? (10f + (dl * 50f / tot)) : 38f;
                                double elSec = Math.max(0.15, (android.os.SystemClock.uptimeMillis() - vidDlStartMs) / 1000.0);
                                long spd = dl > 0L ? Math.round(dl / elSec) : 0L;
                                emitNewPipeProgress(processId, pct, "Video akışı indiriliyor (" + resLabel + ")…", dl, Math.max(0L, tot), spd);
                                updateDownloadServiceProgressSafe(appCtx, notifTitle + " (" + resLabel + ")", Math.round(pct));
                            });

                            final long audDlStartMs = android.os.SystemClock.uptimeMillis();
                            downloadStreamRangeChunked(adaptiveAudio.getContent(), audioPart, cancelFlag, (dl, tot) -> {
                                float pct = tot > 0 ? (60f + (dl * 15f / tot)) : 70f;
                                double elSec = Math.max(0.15, (android.os.SystemClock.uptimeMillis() - audDlStartMs) / 1000.0);
                                long spd = dl > 0L ? Math.round(dl / elSec) : 0L;
                                emitNewPipeProgress(processId, pct, "Ses kanalı indiriliyor…", dl, Math.max(0L, tot), spd);
                                updateDownloadServiceProgressSafe(appCtx, notifTitle, Math.round(pct));
                            });

                            if (hasTrimRange) {
                                // Direct windowed clip mux straight from videoPart + audioPart (<1s instead of muxing full video!)
                                emitNewPipeProgress(processId, 78f, "Video kesiti birleştiriliyor…");
                                updateDownloadServiceProgressSafe(appCtx, notifTitle, 78);
                                boolean directClipOk = trimAdaptiveWithAndroidMuxer(
                                    videoPart.getAbsolutePath(),
                                    audioPart.getAbsolutePath(),
                                    false,
                                    producedFile,
                                    effTrimStartSec,
                                    trimDurSec,
                                    useWebmMux,
                                    cancelFlag,
                                    (frac, stage) -> {
                                        float pct = 78f + frac * 21f;
                                        emitNewPipeProgress(processId, pct, stage);
                                        updateDownloadServiceProgressSafe(appCtx, notifTitle, Math.round(pct));
                                    }
                                );
                                if (!directClipOk) {
                                    // Final safety fallback: full mux + local trim (with Android MediaMuxer fallback)
                                    File muxTarget = new File(stageDir, "mux_full" + outExt);
                                    emitNewPipeProgress(processId, 80f, useWebmMux ? "WebM video ve ses birleştiriliyor…" : "MP4 video ve ses birleştiriliyor…");
                                    muxMediaVideoAndAudioWithFfmpegFallback(appCtx, stageDir, videoPart, audioPart, muxTarget, cancelFlag, (frac, stage) -> {
                                        float pct = 80f + frac * 10f;
                                        emitNewPipeProgress(processId, pct, stage);
                                        updateDownloadServiceProgressSafe(appCtx, notifTitle, Math.round(pct));
                                    }, useWebmMux);
                                    emitNewPipeProgress(processId, 92f, "Kesit kırpılıyor…");
                                    if (!trimLocalMediaWithNativeFfmpeg(appCtx, stageDir, muxTarget, producedFile, effTrimStartSec, trimDurSec, false, cancelFlag)) {
                                        throw new IOException("Video kesiti kırpılamadı.");
                                    }
                                }
                            } else {
                                emitNewPipeProgress(processId, 76f, useWebmMux ? "WebM video ve ses birleştiriliyor…" : "MP4 video ve ses birleştiriliyor…");
                                updateDownloadServiceProgressSafe(appCtx, notifTitle, 78);
                                muxMediaVideoAndAudioWithFfmpegFallback(appCtx, stageDir, videoPart, audioPart, producedFile, cancelFlag, (frac, stage) -> {
                                    float pct = 76f + frac * 23f;
                                    emitNewPipeProgress(processId, pct, stage);
                                    updateDownloadServiceProgressSafe(appCtx, notifTitle, Math.round(pct));
                                }, useWebmMux);
                            }
                        }
                    } else if (muxed != null) {
                        MediaFormat fmt = muxed.getFormat();
                        String ext = fmt != null && fmt.getSuffix() != null ? fmt.getSuffix() : "mp4";
                        finalMime = fmt != null && fmt.getMimeType() != null ? fmt.getMimeType() : "video/mp4";
                        producedFile = new File(stageDir, safeBase + (hasTrimRange ? "-clip." : ".") + ext);

                        boolean trimmedFastOk = false;
                        if (hasTrimRange) {
                            final String muxResLabel = muxed.getHeight() + "p";
                            emitNewPipeProgress(processId, 10f, "Video kesiti hazırlanıyor (" + muxResLabel + ")…");
                            updateDownloadServiceProgressSafe(appCtx, notifTitle, 10);
                            List<String> ffArgs = new ArrayList<>();
                            ffArgs.add("-y");
                            ffArgs.add("-nostdin");
                            ffArgs.add("-loglevel");
                            ffArgs.add("error");
                            ffArgs.add("-reconnect");
                            ffArgs.add("1");
                            ffArgs.add("-reconnect_streamed");
                            ffArgs.add("1");
                            ffArgs.add("-reconnect_delay_max");
                            ffArgs.add("5");
                            ffArgs.add("-user_agent");
                            ffArgs.add(USER_AGENT);
                            ffArgs.add("-headers");
                            ffArgs.add("Origin: https://www.youtube.com\r\nReferer: https://www.youtube.com/\r\n");
                            if (effTrimStartSec > 0.0) {
                                ffArgs.add("-ss");
                                ffArgs.add(trimStartArg);
                            }
                            ffArgs.add("-i");
                            ffArgs.add(muxed.getContent());
                            ffArgs.add("-t");
                            ffArgs.add(trimDurArg);
                            ffArgs.add("-c");
                            ffArgs.add("copy");
                            ffArgs.add("-avoid_negative_ts");
                            ffArgs.add("make_zero");
                            if ("mp4".equalsIgnoreCase(ext)) {
                                ffArgs.add("-movflags");
                                ffArgs.add("+faststart");
                            }
                            ffArgs.add(producedFile.getAbsolutePath());
                            trimmedFastOk = runInternalNativeFfmpegWithProgress(
                                appCtx,
                                stageDir,
                                ffArgs,
                                trimDurSec,
                                producedFile,
                                cancelFlag,
                                (frac, bytesLoaded, estTotal, speedBps) -> {
                                    float pct = 12f + frac * 80f;
                                    String status = bytesLoaded > 0L
                                        ? "Video kesiti indiriliyor (" + muxResLabel + ") · " + formatBytesReadable(bytesLoaded)
                                            + (speedBps > 0L ? " · " + formatBytesReadable(speedBps) + "/sn" : "")
                                        : "Video kesiti indiriliyor (" + muxResLabel + ")…";
                                    emitNewPipeProgress(processId, pct, status, bytesLoaded, estTotal, speedBps);
                                    updateDownloadServiceProgressSafe(appCtx, notifTitle, Math.round(pct));
                                }
                            ) && producedFile.exists() && producedFile.length() > 4096L;
                            if (trimmedFastOk) {
                                emitNewPipeProgress(processId, 95f, "Kesit doğrulanıyor ve birleştiriliyor…", producedFile.length(), producedFile.length(), 0L);
                            }

                            // Tier 2: Pure Android OS HTTP Range seek clip for muxed stream
                            if (!trimmedFastOk) {
                                final long muxStartMs = android.os.SystemClock.uptimeMillis();
                                final File clipOutFile = producedFile;
                                trimmedFastOk = trimSingleSourceWithAndroidMuxer(
                                    muxed.getContent(),
                                    true,
                                    clipOutFile,
                                    effTrimStartSec,
                                    trimDurSec,
                                    false,
                                    cancelFlag,
                                    (frac, stage) -> {
                                        float pct = 14f + frac * 80f;
                                        long curBytes = clipOutFile.exists() ? clipOutFile.length() : 0L;
                                        double elSec = Math.max(0.2, (android.os.SystemClock.uptimeMillis() - muxStartMs) / 1000.0);
                                        long spd = curBytes > 0L ? Math.round(curBytes / elSec) : 0L;
                                        long estTot = (frac >= 0.08f && curBytes > 0L) ? Math.max(curBytes, Math.round(curBytes / frac)) : 0L;
                                        emitNewPipeProgress(processId, pct, stage, curBytes, estTot, spd);
                                        updateDownloadServiceProgressSafe(appCtx, notifTitle, Math.round(pct));
                                    }
                                );
                            }
                        }
                        if (!trimmedFastOk) {
                            File rawMuxed = hasTrimRange ? new File(stageDir, "raw_muxed." + ext) : producedFile;
                            final long muxDlStartMs = android.os.SystemClock.uptimeMillis();
                            downloadStreamRangeChunked(muxed.getContent(), rawMuxed, cancelFlag, (dl, tot) -> {
                                float pct = tot > 0 ? (10f + (dl * (hasTrimRange ? 74f : 86f) / tot)) : 50f;
                                double elSec = Math.max(0.15, (android.os.SystemClock.uptimeMillis() - muxDlStartMs) / 1000.0);
                                long spd = dl > 0L ? Math.round(dl / elSec) : 0L;
                                emitNewPipeProgress(processId, pct, "Video indiriliyor (" + muxed.getHeight() + "p)…", dl, Math.max(0L, tot), spd);
                                updateDownloadServiceProgressSafe(appCtx, notifTitle, Math.round(pct));
                            });
                            if (hasTrimRange) {
                                emitNewPipeProgress(processId, 88f, "Kesit kırpılıyor…");
                                updateDownloadServiceProgressSafe(appCtx, notifTitle, 88);
                                if (!trimLocalMediaWithNativeFfmpeg(appCtx, stageDir, rawMuxed, producedFile, effTrimStartSec, trimDurSec, false, cancelFlag)) {
                                    throw new IOException("Video kesiti kırpılamadı.");
                                }
                            }
                        }
                    } else {
                        throw new IOException("NewPipe bu video için uyumlu akış bulamadı.");
                    }
                }

                if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                if (!producedFile.exists() || producedFile.length() <= 0) {
                    throw new IOException("NewPipe çıktı dosyası oluşturulamadı.");
                }

                String cleanName = sanitizeFileName(producedFile.getName());
                File finalDest = uniqueDestinationFile(docsMorph, cleanName);
                moveOrCopyFile(producedFile, finalDest);
                scanFileInMediaStore(appCtx, finalDest, finalMime);
                notifyDownloadCompleteSafe(appCtx, finalDest.getName(), finalDest.getAbsolutePath(), finalMime);

                int[] probedMeta = probeMediaFileMeta(finalDest);
                int actualW = probedMeta[0];
                int actualH = probedMeta[1];
                int probedDurSec = probedMeta[2];

                JSObject ret = new JSObject();
                ret.put("filePath", finalDest.getAbsolutePath());
                ret.put("fileName", finalDest.getName());
                ret.put("mimeType", finalMime);
                ret.put("size", finalDest.length());
                ret.put("uri", Uri.fromFile(finalDest).toString());
                ret.put("title", rawTitle);
                if (actualW > 0) ret.put("actualWidth", actualW);
                if (actualH > 0) {
                    ret.put("actualHeight", actualH);
                    ret.put("resolution", actualH + "p");
                }
                if (requestedHeight > 0) ret.put("requestedHeight", requestedHeight);
                long finalDur = probedDurSec > 0 ? probedDurSec : streamDurationSec;
                if (finalDur > 0) ret.put("durationSec", finalDur);
                call.resolve(ret);
            } catch (InterruptedException ie) {
                call.reject("Cancelled", ie);
            } catch (Exception e) {
                if (cancelFlag.get()) {
                    call.reject("Cancelled", e);
                } else {
                    call.reject("NewPipe indirme hatası: " + e.getMessage(), e);
                }
            } finally {
                newPipeJobs.remove(processId);
                releaseWifiLockSafe(wifiLock);
                releaseWakeLockSafe(wakeLock);
                stopDownloadServiceSafe(appCtx);
                deleteDirRecursive(stageDir);
            }
        });
    }

    @PluginMethod
    public void cancelNewPipe(PluginCall call) {
        final String processId = call.getString("processId", "");
        boolean cancelled = false;
        if (processId != null && !processId.isEmpty()) {
            AtomicBoolean flag = newPipeJobs.get(processId);
            if (flag != null) {
                flag.set(true);
                cancelled = true;
            }
            if (newPipePools.containsKey(processId) || activeProcessConns.containsKey(processId)) {
                cancelled = true;
            }
            abortProcessResources(processId);
        }
        JSObject ret = new JSObject();
        ret.put("cancelled", cancelled);
        call.resolve(ret);
    }

    private void emitNewPipeProgress(String processId, float progress, String line) {
        emitNewPipeProgress(processId, progress, line, 0L, 0L, 0L);
    }

    private void emitNewPipeProgress(
        String processId,
        float progress,
        String line,
        long bytesLoaded,
        long bytesTotal,
        long speedBps
    ) {
        float clamped = Math.max(0f, Math.min(100f, progress));
        JSObject ev = new JSObject();
        ev.put("processId", processId);
        ev.put("progress", clamped);
        ev.put("line", line != null ? line : "");
        if (bytesLoaded > 0L) ev.put("bytes", bytesLoaded);
        if (bytesTotal > 0L) ev.put("total", bytesTotal);
        if (speedBps > 0L) ev.put("speedBps", speedBps);
        notifyListeners("newpipeProgress", ev);
        Context ctx = getContext();
        if (ctx != null) {
            updateDownloadServiceProgressSafe(
                ctx.getApplicationContext(),
                (line != null && !line.trim().isEmpty()) ? line.trim() : "Medya indiriliyor…",
                Math.round(clamped)
            );
        }
    }

    private static void downloadStreamRangeChunked(
        String streamUrl,
        File destFile,
        AtomicBoolean cancelFlag,
        ByteProgressListener onProgress
    ) throws IOException, InterruptedException {
        long downloaded = 0L;
        long totalBytes = -1L;
        boolean append = false;

        while (true) {
            if (cancelFlag.get()) throw new InterruptedException("Cancelled");

            long rangeEnd = totalBytes > 0
                ? Math.min(totalBytes - 1, downloaded + RANGE_CHUNK_BYTES - 1)
                : (downloaded + RANGE_CHUNK_BYTES - 1);

            HttpURLConnection conn = (HttpURLConnection) new URL(streamUrl).openConnection();
            conn.setConnectTimeout(20_000);
            conn.setReadTimeout(30_000);
            conn.setInstanceFollowRedirects(true);
            conn.setRequestMethod("GET");
            conn.setRequestProperty("User-Agent", USER_AGENT);
            if (streamUrl.contains("googlevideo.com")) {
                conn.setRequestProperty("Origin", "https://www.youtube.com");
                conn.setRequestProperty("Referer", "https://www.youtube.com/");
            }
            conn.setRequestProperty("Range", "bytes=" + downloaded + "-" + rangeEnd);

            int status = conn.getResponseCode();
            if (status < 200 || status >= 300) {
                long retryMs = parseRetryAfterMs(conn);
                conn.disconnect();
                throw new HttpStatusException(status, retryMs);
            }
            if (isHtmlHeadBytes(null, 0, conn.getContentType())) {
                conn.disconnect();
                throw new IOException("Medya akışı yerine HTML/koruma sayfası döndü.");
            }

            boolean isPartial = (status == HttpURLConnection.HTTP_PARTIAL);
            if (isPartial && totalBytes <= 0) {
                String contentRange = conn.getHeaderField("Content-Range");
                if (contentRange != null) {
                    int slash = contentRange.lastIndexOf('/');
                    if (slash > 0 && slash + 1 < contentRange.length()) {
                        String totPart = contentRange.substring(slash + 1).trim();
                        if (!"*".equals(totPart)) {
                            try {
                                totalBytes = Long.parseLong(totPart);
                            } catch (NumberFormatException ignored) {}
                        }
                    }
                }
            } else if (!isPartial && totalBytes <= 0) {
                long cl = conn.getContentLengthLong();
                if (cl > 0) totalBytes = cl;
                downloaded = 0L;
                append = false;
            }

            boolean firstBlock = !append;
            try (
                InputStream in = conn.getInputStream();
                FileOutputStream out = new FileOutputStream(destFile, append)
            ) {
                byte[] buf = new byte[64 * 1024];
                int r;
                long lastEmit = 0L;
                while ((r = in.read(buf)) != -1) {
                    if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                    if (firstBlock) {
                        firstBlock = false;
                        if (isHtmlHeadBytes(buf, r, conn.getContentType())) {
                            throw new IOException("Medya akışı yerine HTML/koruma yanıtı döndü.");
                        }
                    }
                    out.write(buf, 0, r);
                    downloaded += r;
                    long now = System.currentTimeMillis();
                    if (onProgress != null && now - lastEmit >= 160L) {
                        lastEmit = now;
                        onProgress.onProgress(downloaded, totalBytes);
                    }
                }
            } finally {
                conn.disconnect();
            }

            if (downloaded <= 0L) {
                throw new IOException("Medya akışı boş (0 B) yanıt döndürdü.");
            }
            if (onProgress != null) {
                onProgress.onProgress(downloaded, totalBytes);
            }

            append = true;
            if (!isPartial || totalBytes <= 0 || downloaded >= totalBytes) {
                break;
            }
        }
    }

    private static Class<?> resolveDownloadServiceClass(Context appCtx) throws ClassNotFoundException {
        String pkg = MorphEnginesPlugin.class.getPackage() != null
            ? MorphEnginesPlugin.class.getPackage().getName()
            : appCtx.getPackageName();
        try {
            return Class.forName(pkg + ".MorphDownloadService");
        } catch (ClassNotFoundException ignored) {
            return Class.forName(appCtx.getPackageName() + ".MorphDownloadService");
        }
    }

    private static void startDownloadServiceSafe(Context appCtx, String label) {
        startDownloadServiceSafe(appCtx, label, null);
    }

    private static void startDownloadServiceSafe(Context appCtx, String label, String customTitle) {
        activeFgDownloads.incrementAndGet();
        lastNotifProgressMs.set(0L);
        if (appCtx == null) return;
        try {
            Class<?> svcClass = resolveDownloadServiceClass(appCtx);
            Intent intent = new Intent(appCtx, svcClass);
            intent.setAction("com.morphstudio.app.START_DOWNLOAD");
            if (customTitle != null && !customTitle.trim().isEmpty()) {
                intent.putExtra("title", customTitle.trim());
            }
            intent.putExtra("label", (label != null && !label.trim().isEmpty()) ? label.trim() : "İndirme sürüyor");
            intent.putExtra("progress", -1);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                appCtx.startForegroundService(intent);
            } else {
                appCtx.startService(intent);
            }
        } catch (Throwable ignored) {
        }
    }

    private static void updateDownloadServiceProgressSafe(Context appCtx, String label, int progressPct) {
        updateDownloadServiceProgressSafe(appCtx, label, progressPct, 0L, 0, null);
    }

    private static void updateDownloadServiceProgressSafe(Context appCtx, String label, int progressPct, long speedBps, int etaSec) {
        updateDownloadServiceProgressSafe(appCtx, label, progressPct, speedBps, etaSec, null);
    }

    // [Roadmap 1.8 & 3C] Ongoing notification with live speed, ETA, and parallel active job count
    private static void updateDownloadServiceProgressSafe(Context appCtx, String label, int progressPct, long speedBps, int etaSec, String customTitle) {
        updateDownloadServiceProgressSafe(appCtx, label, progressPct, speedBps, etaSec, customTitle, null, null);
    }

    private static void updateDownloadServiceProgressSafe(
        Context appCtx,
        String label,
        int progressPct,
        long speedBps,
        int etaSec,
        String customTitle,
        String customSpeedText,
        String customEtaText
    ) {
        if (appCtx == null || activeFgDownloads.get() <= 0) return;
        long now = System.currentTimeMillis();
        long prev = lastNotifProgressMs.get();
        if (progressPct < 100 && (now - prev) < 550L) return;
        if (!lastNotifProgressMs.compareAndSet(prev, now)) return;
        try {
            Class<?> svcClass = resolveDownloadServiceClass(appCtx);
            Intent intent = new Intent(appCtx, svcClass);
            intent.setAction("com.morphstudio.app.PROGRESS_DOWNLOAD");
            if (customTitle != null && !customTitle.trim().isEmpty()) {
                intent.putExtra("title", customTitle.trim());
            }
            intent.putExtra("label", (label != null && !label.trim().isEmpty()) ? label.trim() : "Medya indiriliyor…");
            intent.putExtra("progress", progressPct >= 0 ? Math.max(0, Math.min(100, progressPct)) : -1);
            intent.putExtra("activeCount", Math.max(1, activeFgDownloads.get()));
            if (customSpeedText != null && !customSpeedText.trim().isEmpty()) {
                intent.putExtra("speedText", customSpeedText.trim());
            } else if (speedBps > 0L) {
                intent.putExtra("speedText", formatBytesReadable(speedBps) + "/sn");
            }
            if (customEtaText != null && !customEtaText.trim().isEmpty()) {
                intent.putExtra("etaText", customEtaText.trim());
            } else if (etaSec > 0) {
                String etaStr = etaSec >= 60
                    ? ("~" + (etaSec / 60) + "dk " + (etaSec % 60) + "sn")
                    : ("~" + etaSec + "sn");
                intent.putExtra("etaText", etaStr);
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                appCtx.startForegroundService(intent);
            } else {
                appCtx.startService(intent);
            }
        } catch (Throwable ignored) {
        }
    }

    private int cleanupOrphanMorphParts(Context appCtx) {
        if (appCtx == null || !diskJobs.isEmpty()) return 0;
        int removed = 0;
        final long maxAgeMs = 24L * 60L * 60L * 1000L;
        final long now = System.currentTimeMillis();
        try {
            List<File> dirsToScan = new ArrayList<>();
            File publicMorphDir = getPublicMorphDir(appCtx);
            dirsToScan.add(publicMorphDir);
            try {
                File dlMorph = new File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                    "Morph"
                );
                if (publicMorphDir == null || !dlMorph.getCanonicalPath().equals(publicMorphDir.getCanonicalPath())) {
                    dirsToScan.add(dlMorph);
                }
            } catch (Throwable ignored) {
            }

            // First inspect metadata checkpoint JSONs: keep valid, non-stale resumable downloads
            Set<String> validPartCanonicalPaths = new HashSet<>();
            File cacheDir = appCtx.getCacheDir();
            if (cacheDir != null && cacheDir.exists()) {
                File[] metas = cacheDir.listFiles((d, name) -> name != null && name.matches("^morphpart-[a-f0-9]{8,32}\\.json$"));
                if (metas != null) {
                    for (File mf : metas) {
                        if (mf == null || !mf.isFile()) continue;
                        boolean keepMeta = false;
                        try {
                            String raw = new String(java.nio.file.Files.readAllBytes(mf.toPath()), StandardCharsets.UTF_8);
                            JSONObject mj = new JSONObject(raw);
                            String partFileName = mj.optString("partFileName", "").trim();
                            String url = mj.optString("url", "").trim();
                            long updatedAt = mj.optLong("updatedAt", mf.lastModified());
                            boolean isFresh = updatedAt > 0L && (now - updatedAt) <= maxAgeMs;
                            if (!partFileName.isEmpty() && !url.isEmpty() && isFresh) {
                                for (File dir : dirsToScan) {
                                    if (dir == null || !dir.exists() || !dir.isDirectory()) continue;
                                    String dirBase = dir.getCanonicalPath() + File.separator;
                                    File partCandidate = new File(dir, partFileName).getCanonicalFile();
                                    if (partCandidate.getPath().startsWith(dirBase)
                                        && partCandidate.isFile()
                                        && partCandidate.length() > 0L) {
                                        validPartCanonicalPaths.add(partCandidate.getCanonicalPath());
                                        keepMeta = true;
                                        break;
                                    }
                                }
                            }
                        } catch (Throwable ignored) {
                            keepMeta = false;
                        }
                        if (!keepMeta && mf.delete()) {
                            removed++;
                        }
                    }
                }
            }

            // Only delete .morphpart files that have no valid, non-stale metadata checkpoint JSON
            for (File dir : dirsToScan) {
                if (dir == null || !dir.exists() || !dir.isDirectory()) continue;
                File[] parts = dir.listFiles((d, name) -> name != null && name.toLowerCase(Locale.ROOT).endsWith(".morphpart"));
                if (parts != null) {
                    for (File p : parts) {
                        if (p == null || !p.isFile()) continue;
                        String canon = p.getCanonicalPath();
                        if (!validPartCanonicalPaths.contains(canon) && p.delete()) {
                            removed++;
                        }
                    }
                }
            }
        } catch (Throwable ignored) {
        }
        return removed;
    }

    @PluginMethod
    public void cleanupOrphanPartialDownloads(PluginCall call) {
        final Context appCtx = getContext() != null ? getContext().getApplicationContext() : null;
        if (appCtx == null) {
            JSObject ret = new JSObject();
            ret.put("removed", 0);
            call.resolve(ret);
            return;
        }
        executor.execute(() -> {
            int removed = cleanupOrphanMorphParts(appCtx);
            JSObject ret = new JSObject();
            ret.put("removed", removed);
            call.resolve(ret);
        });
    }

    private void notifyDownloadCompleteSafe(Context appCtx, String fileName) {
        notifyDownloadCompleteSafe(appCtx, fileName, null, null);
    }

    private void notifyDownloadCompleteSafe(Context appCtx, String fileName, String filePath, String mimeType) {
        notifyDownloadCompleteSafe(appCtx, fileName, filePath, mimeType, null);
    }

    // [Roadmap 1.8 & 3C] Pass remaining active count + filePath/mimeType so foreground service stays alive in parallel queues and completion notification has Open & Share actions
    private void notifyDownloadCompleteSafe(Context appCtx, String fileName, String filePath, String mimeType, String customCompleteTitle) {
        if (appCtx == null) return;
        // Y1: Clean up any temporary .morphpart / morphpart-*.json files left after successful download/mux
        cleanupOrphanMorphParts(appCtx);
        try {
            int remaining = Math.max(0, activeFgDownloads.get() - 1);
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || activeFgDownloads.get() > 0) {
                Class<?> svcClass = resolveDownloadServiceClass(appCtx);
                Intent intent = new Intent(appCtx, svcClass);
                intent.setAction("com.morphstudio.app.COMPLETE_DOWNLOAD");
                intent.putExtra("label", fileName != null ? fileName : "");
                if (customCompleteTitle != null && !customCompleteTitle.trim().isEmpty()) {
                    intent.putExtra("completeTitle", customCompleteTitle.trim());
                }
                intent.putExtra("remaining", remaining);
                if (filePath != null && !filePath.trim().isEmpty()) {
                    intent.putExtra("filePath", filePath.trim());
                }
                if (mimeType != null && !mimeType.trim().isEmpty()) {
                    intent.putExtra("mimeType", mimeType.trim());
                }
                appCtx.startService(intent);
            }
        } catch (Throwable ignored) {
        }
    }

    private static void stopDownloadServiceSafe(Context appCtx) {
        int remaining = activeFgDownloads.decrementAndGet();
        if (remaining < 0) {
            activeFgDownloads.set(0);
            remaining = 0;
        }
        if (appCtx == null || remaining > 0) return;
        final Context safeCtx = appCtx.getApplicationContext();
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            if (activeFgDownloads.get() > 0) return;
            try {
                Class<?> svcClass = resolveDownloadServiceClass(safeCtx);
                Intent intent = new Intent(safeCtx, svcClass);
                safeCtx.stopService(intent);
            } catch (Throwable ignored) {
            }
        }, 450L);
    }

    private static PowerManager.WakeLock acquireWakeLockSafe(Context appCtx, String tag) {
        if (appCtx == null) return null;
        try {
            PowerManager pm = (PowerManager) appCtx.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                PowerManager.WakeLock wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Morph:" + tag);
                wl.setReferenceCounted(false);
                wl.acquire(45L * 60L * 1000L);
                return wl;
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private static void releaseWakeLockSafe(PowerManager.WakeLock wl) {
        if (wl != null) {
            try {
                if (wl.isHeld()) wl.release();
            } catch (Exception ignored) {
            }
        }
    }

    // [Roadmap 2.10] Acquire WifiLock during active downloads so screen-off doesn't throttle Wi-Fi
    @SuppressWarnings("deprecation")
    private static WifiManager.WifiLock acquireWifiLockSafe(Context appCtx, String tag) {
        if (appCtx == null) return null;
        try {
            WifiManager wm = (WifiManager) appCtx.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm != null) {
                int mode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                    ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                    : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
                WifiManager.WifiLock lock = wm.createWifiLock(mode, "MorphWifi:" + tag);
                lock.setReferenceCounted(false);
                lock.acquire();
                return lock;
            }
        } catch (Throwable ignored) {
        }
        return null;
    }

    private static void releaseWifiLockSafe(WifiManager.WifiLock lock) {
        if (lock != null) {
            try {
                if (lock.isHeld()) lock.release();
            } catch (Throwable ignored) {
            }
        }
    }

    // [Roadmap 2.10] Connectivity check & auto-network-resume wait helper
    private static boolean isDeviceNetworkAvailable(Context appCtx) {
        if (appCtx == null) return true;
        try {
            ConnectivityManager cm = (ConnectivityManager) appCtx.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Network active = cm.getActiveNetwork();
                if (active == null) return false;
                NetworkCapabilities caps = cm.getNetworkCapabilities(active);
                return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
            } else {
                android.net.NetworkInfo ni = cm.getActiveNetworkInfo();
                return ni != null && ni.isConnected();
            }
        } catch (Throwable ignored) {
            return true;
        }
    }

    private static boolean waitForNetworkReconnect(
        Context appCtx,
        AtomicBoolean cancelFlag,
        long maxWaitMs,
        Runnable onTick
    ) throws InterruptedException {
        long deadline = System.currentTimeMillis() + Math.max(5_000L, maxWaitMs);
        while (System.currentTimeMillis() < deadline) {
            if (cancelFlag != null && cancelFlag.get()) {
                throw new InterruptedException("Cancelled");
            }
            if (isDeviceNetworkAvailable(appCtx)) {
                Thread.sleep(600L);
                if (cancelFlag != null && cancelFlag.get()) {
                    throw new InterruptedException("Cancelled");
                }
                return true;
            }
            if (onTick != null) {
                try {
                    onTick.run();
                } catch (Throwable ignored) {
                }
            }
            Thread.sleep(1000L);
        }
        return isDeviceNetworkAvailable(appCtx);
    }

    // [Roadmap 2.10] Lightweight shared token-bucket bandwidth throttle (KB/s) for native disk & HLS transfers
    private static final class RateLimitThrottle {
        private final long bytesPerSec;
        private double tokens;
        private long lastRefillNs;

        RateLimitThrottle(int limitKbps) {
            this.bytesPerSec = limitKbps > 0 ? (long) limitKbps * 1024L : 0L;
            this.tokens = this.bytesPerSec > 0 ? Math.min(this.bytesPerSec, 128L * 1024L) : 0L;
            this.lastRefillNs = System.nanoTime();
        }

        void consume(int bytes, AtomicBoolean cancelFlag) throws InterruptedException {
            if (bytesPerSec <= 0L || bytes <= 0) return;
            while (true) {
                if (cancelFlag != null && cancelFlag.get()) {
                    throw new InterruptedException("Cancelled");
                }
                long sleepMs = 0L;
                synchronized (this) {
                    long now = System.nanoTime();
                    double elapsedSec = Math.max(0.0, (now - lastRefillNs) / 1_000_000_000.0);
                    lastRefillNs = now;
                    tokens = Math.min(bytesPerSec, tokens + elapsedSec * bytesPerSec);
                    if (tokens >= bytes) {
                        tokens -= bytes;
                        return;
                    }
                    double deficit = bytes - tokens;
                    tokens = 0.0;
                    sleepMs = Math.max(10L, Math.min(500L, (long) Math.ceil((deficit / bytesPerSec) * 1000.0)));
                }
                Thread.sleep(sleepMs);
            }
        }
    }

    private static ByteBuffer ensureSampleBuffer(ByteBuffer buf, long sampleSize) {
        if (sampleSize <= 0 || sampleSize <= buf.capacity()) return buf;
        int target = (int) Math.min(32L * 1024L * 1024L, Math.max(sampleSize + 65536L, (long) buf.capacity() * 2L));
        return ByteBuffer.allocate(target);
    }

    private static final class VideoTimestampSchedule {
        final long[] dtsUs;
        final long[] ctsOffsetUs;
        final long ctsShiftUs;
        final boolean hasBFrames;

        VideoTimestampSchedule(long[] dtsUs, long[] ctsOffsetUs, long ctsShiftUs, boolean hasBFrames) {
            this.dtsUs = dtsUs;
            this.ctsOffsetUs = ctsOffsetUs;
            this.ctsShiftUs = ctsShiftUs;
            this.hasBFrames = hasBFrames;
        }
    }

    private interface MuxProgressListener {
        void onProgress(float fraction, String stage);
    }

    private static long[] scanTrackSampleTimes(File mediaFile, int trackIndex, AtomicBoolean cancelFlag)
        throws IOException, InterruptedException {
        return scanTrackSampleTimes(mediaFile, trackIndex, cancelFlag, null);
    }

    private static long[] scanTrackSampleTimes(
        File mediaFile,
        int trackIndex,
        AtomicBoolean cancelFlag,
        MuxProgressListener progressCb
    ) throws IOException, InterruptedException {
        MediaExtractor ex = new MediaExtractor();
        try {
            ex.setDataSource(mediaFile.getAbsolutePath());
            ex.selectTrack(trackIndex);
            long durationUs = 0L;
            try {
                android.media.MediaFormat fmt = ex.getTrackFormat(trackIndex);
                if (fmt.containsKey(android.media.MediaFormat.KEY_DURATION)) {
                    durationUs = fmt.getLong(android.media.MediaFormat.KEY_DURATION);
                }
            } catch (Exception ignored) {}
            long[] buf = new long[1024];
            int count = 0;
            long lastEmitMs = android.os.SystemClock.uptimeMillis();
            while (true) {
                if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                long t = ex.getSampleTime();
                if (t < 0L) break;
                if (count == buf.length) {
                    buf = java.util.Arrays.copyOf(buf, buf.length * 2);
                }
                buf[count++] = t;
                if (progressCb != null && (count & 511) == 0) {
                    long nowMs = android.os.SystemClock.uptimeMillis();
                    if (nowMs - lastEmitMs >= 180L) {
                        lastEmitMs = nowMs;
                        float scanFrac = durationUs > 0L
                            ? Math.min(0.95f, Math.max(0.05f, (float) t / (float) durationUs))
                            : Math.min(0.9f, 0.1f + (count / 25000f) * 0.8f);
                        int scanPct = Math.min(99, Math.max(1, Math.round(scanFrac * 100f)));
                        progressCb.onProgress(scanFrac, "Zaman damgaları analiz ediliyor (%" + scanPct + ")…");
                    }
                }
                if (!ex.advance()) break;
            }
            return java.util.Arrays.copyOf(buf, count);
        } finally {
            try { ex.release(); } catch (Exception ignored) {}
        }
    }

    private static VideoTimestampSchedule computeVideoDtsSchedule(long[] rawPts, long basePtsUs, long stepUs) {
        int n = rawPts.length;
        if (n == 0) {
            return new VideoTimestampSchedule(new long[0], null, 0L, false);
        }
        long[] truePts = new long[n];
        long prevRaw = Long.MIN_VALUE;
        long maxRaw = Long.MIN_VALUE;
        long discOffset = 0L;
        long maxTrueSoFar = Long.MIN_VALUE;
        boolean hasOutOfOrder = false;

        for (int i = 0; i < n; i++) {
            long rp = rawPts[i];
            if (prevRaw != Long.MIN_VALUE && rp + 2_000_000L < prevRaw) {
                discOffset += (maxRaw + stepUs) - rp;
            }
            prevRaw = rp;
            if (rp > maxRaw) maxRaw = rp;
            long tp = Math.max(0L, (rp - basePtsUs) + discOffset);
            truePts[i] = tp;
            if (tp < maxTrueSoFar) {
                hasOutOfOrder = true;
            }
            if (tp > maxTrueSoFar) {
                maxTrueSoFar = tp;
            }
        }

        if (!hasOutOfOrder) {
            long[] monotonic = java.util.Arrays.copyOf(truePts, n);
            for (int i = 1; i < n; i++) {
                if (monotonic[i] <= monotonic[i - 1]) {
                    monotonic[i] = monotonic[i - 1] + stepUs;
                }
            }
            return new VideoTimestampSchedule(monotonic, null, 0L, false);
        }

        long[] dtsUs = java.util.Arrays.copyOf(truePts, n);
        java.util.Arrays.sort(dtsUs);
        long minTickStepUs = Math.max(1000L, Math.min(stepUs, 1000L));
        for (int i = 1; i < n; i++) {
            if (dtsUs[i] <= dtsUs[i - 1]) {
                dtsUs[i] = dtsUs[i - 1] + minTickStepUs;
            }
        }

        long minDelta = 0L;
        for (int i = 0; i < n; i++) {
            long delta = truePts[i] - dtsUs[i];
            if (delta < minDelta) minDelta = delta;
        }
        long ctsShiftUs = -minDelta;
        long[] ctsOffsetUs = new long[n];
        for (int i = 0; i < n; i++) {
            ctsOffsetUs[i] = Math.max(0L, (truePts[i] - dtsUs[i]) + ctsShiftUs);
        }
        return new VideoTimestampSchedule(dtsUs, ctsOffsetUs, ctsShiftUs, true);
    }

    private static long readUint32BE(RandomAccessFile raf, long pos) throws IOException {
        raf.seek(pos);
        int b0 = raf.readUnsignedByte();
        int b1 = raf.readUnsignedByte();
        int b2 = raf.readUnsignedByte();
        int b3 = raf.readUnsignedByte();
        return ((long) b0 << 24) | ((long) b1 << 16) | ((long) b2 << 8) | (long) b3;
    }

    private static String readFourCC(RandomAccessFile raf, long pos) throws IOException {
        raf.seek(pos);
        byte[] b = new byte[4];
        raf.readFully(b);
        return new String(b, StandardCharsets.US_ASCII);
    }

    private static void writeUint32BE(RandomAccessFile raf, long pos, long val) throws IOException {
        raf.seek(pos);
        raf.write((int) ((val >>> 24) & 0xFF));
        raf.write((int) ((val >>> 16) & 0xFF));
        raf.write((int) ((val >>> 8) & 0xFF));
        raf.write((int) (val & 0xFF));
    }

    private static long[] findChildAtom(RandomAccessFile raf, long start, long end, String targetType) throws IOException {
        long cursor = start;
        while (cursor + 8 <= end) {
            long sz = readUint32BE(raf, cursor);
            String type = readFourCC(raf, cursor + 4);
            long hdr = 8;
            if (sz == 1L && cursor + 16 <= end) {
                raf.seek(cursor + 8);
                long hi = readUint32BE(raf, cursor + 8);
                long lo = readUint32BE(raf, cursor + 12);
                sz = (hi << 32) | (lo & 0xFFFFFFFFL);
                hdr = 16;
            } else if (sz == 0L) {
                sz = end - cursor;
            }
            if (sz < hdr || cursor + sz > end) break;
            if (targetType.equals(type)) {
                return new long[]{cursor, cursor + sz, hdr};
            }
            cursor += sz;
        }
        return null;
    }

    private static void injectVideoCttsBox(File mp4File, long[] ctsOffsetUs) {
        if (mp4File == null || !mp4File.exists() || ctsOffsetUs == null || ctsOffsetUs.length == 0) return;
        try (RandomAccessFile raf = new RandomAccessFile(mp4File, "rw")) {
            long fileLen = raf.length();
            if (fileLen < 64L) return;

            long[] moov = null;
            long[] mdat = null;
            long cursor = 0L;
            while (cursor + 8 <= fileLen) {
                long sz = readUint32BE(raf, cursor);
                String type = readFourCC(raf, cursor + 4);
                long hdr = 8;
                if (sz == 1L && cursor + 16 <= fileLen) {
                    long hi = readUint32BE(raf, cursor + 8);
                    long lo = readUint32BE(raf, cursor + 12);
                    sz = (hi << 32) | (lo & 0xFFFFFFFFL);
                    hdr = 16;
                } else if (sz == 0L) {
                    sz = fileLen - cursor;
                }
                if (sz < hdr || cursor + sz > fileLen) break;
                if ("moov".equals(type)) moov = new long[]{cursor, cursor + sz, hdr};
                else if ("mdat".equals(type)) mdat = new long[]{cursor, cursor + sz, hdr};
                cursor += sz;
            }

            // Safety: Only inject when moov is after mdat (so mdat stco offsets remain 100% untouched) and uses 32-bit box header
            if (moov == null || moov[2] != 8L || (mdat != null && moov[0] < mdat[0])) return;

            long trakCursor = moov[0] + 8L;
            long moovEnd = moov[1];
            while (trakCursor + 8 <= moovEnd) {
                long trakSz = readUint32BE(raf, trakCursor);
                String trakType = readFourCC(raf, trakCursor + 4);
                long trakHdr = 8L;
                if (trakSz == 1L && trakCursor + 16 <= moovEnd) {
                    long hi = readUint32BE(raf, trakCursor + 8);
                    long lo = readUint32BE(raf, trakCursor + 12);
                    trakSz = (hi << 32) | (lo & 0xFFFFFFFFL);
                    trakHdr = 16L;
                }
                if (trakSz < trakHdr || trakCursor + trakSz > moovEnd) break;
                long trakEnd = trakCursor + trakSz;
                if ("trak".equals(trakType) && trakHdr == 8L) {
                    long[] mdia = findChildAtom(raf, trakCursor + 8L, trakEnd, "mdia");
                    if (mdia != null && mdia[2] == 8L) {
                        long[] hdlr = findChildAtom(raf, mdia[0] + 8L, mdia[1], "hdlr");
                        if (hdlr != null && (hdlr[1] - hdlr[0]) >= 20L && "vide".equals(readFourCC(raf, hdlr[0] + 16L))) {
                            long timescale = 90000L;
                            long[] mdhd = findChildAtom(raf, mdia[0] + 8L, mdia[1], "mdhd");
                            if (mdhd != null && (mdhd[1] - mdhd[0]) >= 24L) {
                                raf.seek(mdhd[0] + 8L);
                                int ver = raf.readUnsignedByte();
                                long tsOffset = (ver == 1 && (mdhd[1] - mdhd[0]) >= 32L) ? (mdhd[0] + 28L) : (mdhd[0] + 20L);
                                long readTs = readUint32BE(raf, tsOffset);
                                if (readTs > 0L && readTs <= 10_000_000L) timescale = readTs;
                            }

                            long[] minf = findChildAtom(raf, mdia[0] + 8L, mdia[1], "minf");
                            if (minf != null && minf[2] == 8L) {
                                long[] stbl = findChildAtom(raf, minf[0] + 8L, minf[1], "stbl");
                                if (stbl != null && stbl[2] == 8L) {
                                    if (findChildAtom(raf, stbl[0] + 8L, stbl[1], "ctts") != null) return;
                                    long[] stts = findChildAtom(raf, stbl[0] + 8L, stbl[1], "stts");
                                    if (stts != null && (stts[1] - stts[0]) >= 16L) {
                                        long sttsTotal = 0L;
                                        long sttsEntries = readUint32BE(raf, stts[0] + 12L);
                                        for (long ei = 0; ei < sttsEntries; ei++) {
                                            long ePos = stts[0] + 16L + ei * 8L;
                                            if (ePos + 8L <= stts[1]) {
                                                sttsTotal += readUint32BE(raf, ePos);
                                            }
                                        }
                                        int targetCount = sttsTotal > 0L ? (int) sttsTotal : ctsOffsetUs.length;
                                        if (targetCount <= 0) return;

                                        // Build RLE-compressed ctts v0 entries matching exact targetCount
                                        List<int[]> rle = new ArrayList<>();
                                        for (int i = 0; i < targetCount; i++) {
                                            long us = i < ctsOffsetUs.length ? ctsOffsetUs[i] : 0L;
                                            long ticks = Math.round((us * (double) timescale) / 1_000_000.0);
                                            if (ticks < 0L) ticks = 0L;
                                            if (ticks > 0x7FFF_FFFFL) ticks = 0x7FFF_FFFFL;
                                            int tInt = (int) ticks;
                                            if (!rle.isEmpty() && rle.get(rle.size() - 1)[1] == tInt) {
                                                rle.get(rle.size() - 1)[0] += 1;
                                            } else {
                                                rle.add(new int[]{1, tInt});
                                            }
                                        }

                                        int cttsSize = 16 + rle.size() * 8;
                                        ByteArrayOutputStream bos = new ByteArrayOutputStream(cttsSize);
                                        bos.write((cttsSize >>> 24) & 0xFF);
                                        bos.write((cttsSize >>> 16) & 0xFF);
                                        bos.write((cttsSize >>> 8) & 0xFF);
                                        bos.write(cttsSize & 0xFF);
                                        bos.write('c'); bos.write('t'); bos.write('t'); bos.write('s');
                                        bos.write(0); bos.write(0); bos.write(0); bos.write(0);
                                        int ec = rle.size();
                                        bos.write((ec >>> 24) & 0xFF);
                                        bos.write((ec >>> 16) & 0xFF);
                                        bos.write((ec >>> 8) & 0xFF);
                                        bos.write(ec & 0xFF);
                                        for (int[] pair : rle) {
                                            int sc = pair[0];
                                            int off = pair[1];
                                            bos.write((sc >>> 24) & 0xFF);
                                            bos.write((sc >>> 16) & 0xFF);
                                            bos.write((sc >>> 8) & 0xFF);
                                            bos.write(sc & 0xFF);
                                            bos.write((off >>> 24) & 0xFF);
                                            bos.write((off >>> 16) & 0xFF);
                                            bos.write((off >>> 8) & 0xFF);
                                            bos.write(off & 0xFF);
                                        }
                                        byte[] cttsBytes = bos.toByteArray();

                                        long insertPos = stts[1];
                                        long tailLen = fileLen - insertPos;
                                        if (tailLen < 0L || tailLen > 32L * 1024L * 1024L) return;
                                        byte[] tail = new byte[(int) tailLen];
                                        raf.seek(insertPos);
                                        raf.readFully(tail);
                                        raf.seek(insertPos);
                                        raf.write(cttsBytes);
                                        raf.write(tail);

                                        writeUint32BE(raf, stbl[0], (stbl[1] - stbl[0]) + cttsBytes.length);
                                        writeUint32BE(raf, minf[0], (minf[1] - minf[0]) + cttsBytes.length);
                                        writeUint32BE(raf, mdia[0], (mdia[1] - mdia[0]) + cttsBytes.length);
                                        writeUint32BE(raf, trakCursor, trakSz + cttsBytes.length);
                                        writeUint32BE(raf, moov[0], (moov[1] - moov[0]) + cttsBytes.length);
                                    }
                                }
                            }
                            return;
                        }
                    }
                }
                trakCursor += trakSz;
            }
        } catch (Exception ignored) {
        }
    }

    private static int selectTrackByPrefix(MediaExtractor extractor, String mimePrefix) {
        int count = extractor.getTrackCount();
        for (int i = 0; i < count; i++) {
            android.media.MediaFormat fmt = extractor.getTrackFormat(i);
            String mime = fmt.getString(android.media.MediaFormat.KEY_MIME);
            if (mime != null && mime.startsWith(mimePrefix)) {
                return i;
            }
        }
        return -1;
    }

    private static void muxMp4VideoAndAudio(
        File videoFile,
        File audioFile,
        File outputFile,
        AtomicBoolean cancelFlag
    ) throws IOException, InterruptedException {
        muxMp4VideoAndAudio(videoFile, audioFile, outputFile, cancelFlag, null);
    }

    private void muxMediaVideoAndAudioWithFfmpegFallback(
        Context appCtx,
        File workDir,
        File videoFile,
        File audioFile,
        File outputFile,
        AtomicBoolean cancelFlag,
        MuxProgressListener progressCb,
        boolean useWebm
    ) throws IOException, InterruptedException {
        boolean muxedOk = false;
        Exception muxErr = null;
        try {
            muxMediaVideoAndAudio(videoFile, audioFile, outputFile, cancelFlag, progressCb, useWebm);
            muxedOk = outputFile.exists() && outputFile.length() > 1024L
                && mediaHasVideoTrack(outputFile) && mediaHasAudioTrack(outputFile);
        } catch (InterruptedException ie) {
            throw ie;
        } catch (Exception me) {
            muxErr = me;
        }

        // Fallback to bundled native FFmpeg if Android MediaMuxer fails (e.g. 4K WebM/VP9/AV1 or incompatible codec/container)
        if (!muxedOk) {
            if (cancelFlag != null && cancelFlag.get()) {
                throw new InterruptedException("Cancelled");
            }
            if (outputFile.exists()) outputFile.delete();
            if (progressCb != null) {
                progressCb.onProgress(0.55f, useWebm ? "FFmpeg ile WebM birleştiriliyor…" : "FFmpeg ile MP4 birleştiriliyor…");
            }
            List<String> ffCopyArgs = new ArrayList<>();
            ffCopyArgs.add("-y");
            ffCopyArgs.add("-nostdin");
            ffCopyArgs.add("-loglevel");
            ffCopyArgs.add("error");
            ffCopyArgs.add("-i");
            ffCopyArgs.add(videoFile.getAbsolutePath());
            ffCopyArgs.add("-i");
            ffCopyArgs.add(audioFile.getAbsolutePath());
            ffCopyArgs.add("-map");
            ffCopyArgs.add("0:v:0");
            ffCopyArgs.add("-map");
            ffCopyArgs.add("1:a:0");
            // [Roadmap 1.7] Preserve subtitles, chapters and metadata on manual FFmpeg mux fallback
            ffCopyArgs.add("-map");
            ffCopyArgs.add("0:s?");
            ffCopyArgs.add("-map_metadata");
            ffCopyArgs.add("0");
            ffCopyArgs.add("-map_chapters");
            ffCopyArgs.add("0");
            ffCopyArgs.add("-c");
            ffCopyArgs.add("copy");
            ffCopyArgs.add("-shortest");
            if (!useWebm) {
                ffCopyArgs.add("-movflags");
                ffCopyArgs.add("+faststart");
            }
            ffCopyArgs.add(outputFile.getAbsolutePath());
            if (runInternalNativeFfmpeg(appCtx, workDir, ffCopyArgs, cancelFlag)
                && outputFile.exists() && outputFile.length() > 1024L
                && mediaHasVideoTrack(outputFile) && mediaHasAudioTrack(outputFile)) {
                muxedOk = true;
            }
        }

        if (!muxedOk) {
            if (cancelFlag != null && cancelFlag.get()) {
                throw new InterruptedException("Cancelled");
            }
            if (outputFile.exists()) outputFile.delete();
            if (progressCb != null) {
                progressCb.onProgress(0.75f, useWebm ? "FFmpeg ile ses uyarlanıp birleştiriliyor…" : "FFmpeg ile MP4 ses uyarlanıyor…");
            }
            List<String> ffReencArgs = new ArrayList<>();
            ffReencArgs.add("-y");
            ffReencArgs.add("-nostdin");
            ffReencArgs.add("-loglevel");
            ffReencArgs.add("error");
            ffReencArgs.add("-i");
            ffReencArgs.add(videoFile.getAbsolutePath());
            ffReencArgs.add("-i");
            ffReencArgs.add(audioFile.getAbsolutePath());
            ffReencArgs.add("-map");
            ffReencArgs.add("0:v:0");
            ffReencArgs.add("-map");
            ffReencArgs.add("1:a:0");
            // [Roadmap 1.7] Preserve subtitles, chapters and metadata on FFmpeg re-encode mux fallback
            ffReencArgs.add("-map");
            ffReencArgs.add("0:s?");
            ffReencArgs.add("-map_metadata");
            ffReencArgs.add("0");
            ffReencArgs.add("-map_chapters");
            ffReencArgs.add("0");
            ffReencArgs.add("-c:v");
            ffReencArgs.add("copy");
            ffReencArgs.add("-c:a");
            ffReencArgs.add(useWebm ? "libopus" : "aac");
            ffReencArgs.add("-b:a");
            ffReencArgs.add(useWebm ? "128k" : "192k");
            ffReencArgs.add("-shortest");
            if (!useWebm) {
                ffReencArgs.add("-movflags");
                ffReencArgs.add("+faststart");
            }
            ffReencArgs.add(outputFile.getAbsolutePath());
            if (runInternalNativeFfmpeg(appCtx, workDir, ffReencArgs, cancelFlag)
                && outputFile.exists() && outputFile.length() > 1024L
                && mediaHasVideoTrack(outputFile) && mediaHasAudioTrack(outputFile)) {
                muxedOk = true;
            }
        }

        if (!muxedOk) {
            if (outputFile.exists()) outputFile.delete();
            String detail = muxErr != null && muxErr.getMessage() != null ? muxErr.getMessage() : "uyumsuz kodek veya kapsayıcı";
            throw new IOException("Video ve ses izleri birleştirilemedi (sessiz video kaydedilmedi): " + detail, muxErr);
        }
        if (progressCb != null) {
            progressCb.onProgress(1.0f, useWebm ? "WebM birleştirme tamamlandı" : "MP4 birleştirme tamamlandı");
        }
    }

    private static void muxMp4VideoAndAudio(
        File videoFile,
        File audioFile,
        File outputFile,
        AtomicBoolean cancelFlag,
        MuxProgressListener progressCb
    ) throws IOException, InterruptedException {
        muxMediaVideoAndAudio(videoFile, audioFile, outputFile, cancelFlag, progressCb, false);
    }

    private static void muxMediaVideoAndAudio(
        File videoFile,
        File audioFile,
        File outputFile,
        AtomicBoolean cancelFlag,
        MuxProgressListener progressCb,
        boolean useWebm
    ) throws IOException, InterruptedException {
        final String containerLabel = useWebm ? "WebM" : "MP4";
        MediaExtractor videoExtractor = new MediaExtractor();
        MediaExtractor audioExtractor = new MediaExtractor();
        MediaMuxer muxer = null;
        VideoTimestampSchedule vSchedule = null;
        // Android 8+ (API 26) MediaMuxer natively supports B-frame PTS in MP4, and WebM does not use MP4 ctts.
        // Restrict synthetic DTS overwrite + audio shift + ctts injection strictly to pre-API 26 MP4.
        final boolean useLegacyDtsCtts = !useWebm && Build.VERSION.SDK_INT < Build.VERSION_CODES.O;

        try {
            videoExtractor.setDataSource(videoFile.getAbsolutePath());
            int srcVideoTrack = selectTrackByPrefix(videoExtractor, "video/");
            if (srcVideoTrack < 0) {
                throw new IOException("Video izi okunamadı.");
            }
            videoExtractor.selectTrack(srcVideoTrack);
            android.media.MediaFormat videoFormat = videoExtractor.getTrackFormat(srcVideoTrack);

            audioExtractor.setDataSource(audioFile.getAbsolutePath());
            int srcAudioTrack = selectTrackByPrefix(audioExtractor, "audio/");
            if (srcAudioTrack < 0) {
                throw new IOException("Ses izi okunamadı.");
            }
            audioExtractor.selectTrack(srcAudioTrack);
            android.media.MediaFormat audioFormat = audioExtractor.getTrackFormat(srcAudioTrack);

            long firstVideoPts = videoExtractor.getSampleTime();
            long firstAudioPts = audioExtractor.getSampleTime();
            long videoBasePtsUs = 0L;
            long audioBasePtsUs = 0L;
            if (firstVideoPts >= 0L && firstAudioPts >= 0L) {
                if (Math.abs(firstVideoPts - firstAudioPts) <= 2_000_000L) {
                    long minPts = Math.min(firstVideoPts, firstAudioPts);
                    long shared = minPts > 500_000L ? minPts : 0L;
                    videoBasePtsUs = shared;
                    audioBasePtsUs = shared;
                } else {
                    videoBasePtsUs = firstVideoPts > 500_000L ? firstVideoPts : 0L;
                    audioBasePtsUs = firstAudioPts > 500_000L ? firstAudioPts : 0L;
                }
            } else {
                if (firstVideoPts > 500_000L) videoBasePtsUs = firstVideoPts;
                if (firstAudioPts > 500_000L) audioBasePtsUs = firstAudioPts;
            }

            long videoStepUs = 33_333L;
            try {
                if (videoFormat.containsKey(android.media.MediaFormat.KEY_FRAME_RATE)) {
                    int fps = videoFormat.getInteger(android.media.MediaFormat.KEY_FRAME_RATE);
                    if (fps > 0 && fps <= 240) {
                        videoStepUs = Math.max(4_000L, 1_000_000L / fps);
                    }
                }
            } catch (Exception ignored) {}

            long audioStepUs = 21_333L;
            try {
                if (audioFormat.containsKey(android.media.MediaFormat.KEY_SAMPLE_RATE)) {
                    int sr = audioFormat.getInteger(android.media.MediaFormat.KEY_SAMPLE_RATE);
                    if (sr >= 8000 && sr <= 192000) {
                        audioStepUs = Math.max(5_000L, (1024L * 1_000_000L) / sr);
                    }
                }
            } catch (Exception ignored) {}

            long videoDurationUs = 0L;
            try {
                if (videoFormat.containsKey(android.media.MediaFormat.KEY_DURATION)) {
                    videoDurationUs = videoFormat.getLong(android.media.MediaFormat.KEY_DURATION);
                }
            } catch (Exception ignored) {}

            if (useLegacyDtsCtts) {
                if (progressCb != null) progressCb.onProgress(0.02f, containerLabel + " izleri analiz ediliyor (%2)…");
                long[] rawVideoTimes = scanTrackSampleTimes(
                    videoFile,
                    srcVideoTrack,
                    cancelFlag,
                    progressCb != null
                        ? (f, st) -> progressCb.onProgress(0.02f + f * 0.14f, st)
                        : null
                );
                vSchedule = computeVideoDtsSchedule(rawVideoTimes, videoBasePtsUs, videoStepUs);
            }

            muxer = new MediaMuxer(
                outputFile.getAbsolutePath(),
                useWebm ? MediaMuxer.OutputFormat.MUXER_OUTPUT_WEBM : MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4
            );
            int dstVideoTrack = muxer.addTrack(videoFormat);
            int dstAudioTrack = muxer.addTrack(audioFormat);
            muxer.start();
            if (progressCb != null) progressCb.onProgress(useLegacyDtsCtts ? 0.18f : 0.05f, containerLabel + " birleştiriliyor (%0)…");

            ByteBuffer buffer = ByteBuffer.allocate(2 * 1024 * 1024);
            MediaCodec.BufferInfo bufferInfo = new MediaCodec.BufferInfo();

            int vIdx = 0;
            int totalV = useLegacyDtsCtts && vSchedule != null ? Math.max(1, vSchedule.dtsUs.length) : 1;
            long lastEmitMs = android.os.SystemClock.uptimeMillis();
            long lastV = -1L;
            long maxWrittenV = 0L;
            long prevRawV = Long.MIN_VALUE;
            long maxRawV = Long.MIN_VALUE;
            long vDiscOffsetUs = 0L;
            long nextRawV = videoExtractor.getSampleTime();
            boolean hasV = nextRawV >= 0L;

            long audioShiftUs = (useLegacyDtsCtts && vSchedule != null) ? vSchedule.ctsShiftUs : 0L;
            long lastA = -1L;
            long prevRawA = Long.MIN_VALUE;
            long maxRawA = Long.MIN_VALUE;
            long aDiscOffsetUs = 0L;
            long nextRawA = audioExtractor.getSampleTime();
            boolean hasA = nextRawA >= 0L;

            while (hasV || hasA) {
                if (cancelFlag.get()) throw new InterruptedException("Cancelled");

                long candVPts = Long.MAX_VALUE;
                long nextVPrevRaw = prevRawV;
                long nextVMaxRaw = maxRawV;
                long nextVDisc = vDiscOffsetUs;
                if (hasV) {
                    if (useLegacyDtsCtts && vSchedule != null) {
                        candVPts = vIdx < vSchedule.dtsUs.length ? vSchedule.dtsUs[vIdx] : (lastV + videoStepUs);
                    } else {
                        if (nextVPrevRaw != Long.MIN_VALUE && nextRawV + 2_000_000L < nextVPrevRaw) {
                            nextVDisc += (nextVMaxRaw + videoStepUs) - nextRawV;
                        }
                        nextVPrevRaw = nextRawV;
                        if (nextRawV > nextVMaxRaw) nextVMaxRaw = nextRawV;
                        candVPts = Math.max(0L, (nextRawV - videoBasePtsUs) + nextVDisc);
                    }
                }

                long candAPts = Long.MAX_VALUE;
                long nextAPrevRaw = prevRawA;
                long nextAMaxRaw = maxRawA;
                long nextADisc = aDiscOffsetUs;
                if (hasA) {
                    if (nextAPrevRaw != Long.MIN_VALUE && nextRawA + 2_000_000L < nextAPrevRaw) {
                        nextADisc += (nextAMaxRaw + audioStepUs) - nextRawA;
                    }
                    nextAPrevRaw = nextRawA;
                    if (nextRawA > nextAMaxRaw) nextAMaxRaw = nextRawA;
                    candAPts = Math.max(0L, (nextRawA - audioBasePtsUs) + nextADisc) + audioShiftUs;
                    if (candAPts <= lastA) candAPts = lastA + audioStepUs;
                }

                if (hasV && (!hasA || candVPts <= candAPts)) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        buffer = ensureSampleBuffer(buffer, videoExtractor.getSampleSize());
                    }
                    bufferInfo.offset = 0;
                    bufferInfo.size = videoExtractor.readSampleData(buffer, 0);
                    if (bufferInfo.size < 0) {
                        hasV = false;
                        continue;
                    }
                    long pts = candVPts;
                    if (useLegacyDtsCtts) {
                        if (pts <= lastV) pts = lastV + 1000L;
                    } else {
                        prevRawV = nextVPrevRaw;
                        maxRawV = nextVMaxRaw;
                        vDiscOffsetUs = nextVDisc;
                    }
                    lastV = pts;
                    if (pts > maxWrittenV) maxWrittenV = pts;
                    bufferInfo.presentationTimeUs = pts;
                    int exFlags = videoExtractor.getSampleFlags();
                    bufferInfo.flags = ((exFlags & MediaExtractor.SAMPLE_FLAG_SYNC) != 0)
                        ? MediaCodec.BUFFER_FLAG_KEY_FRAME
                        : 0;
                    muxer.writeSampleData(dstVideoTrack, buffer, bufferInfo);
                    vIdx++;
                    if (progressCb != null && (vIdx & 127) == 0) {
                        long nowMs = android.os.SystemClock.uptimeMillis();
                        if (nowMs - lastEmitMs >= 180L) {
                            lastEmitMs = nowMs;
                            float progressRatio;
                            if (useLegacyDtsCtts) {
                                progressRatio = Math.min(1f, (float) vIdx / (float) totalV);
                            } else if (videoDurationUs > 0L) {
                                progressRatio = Math.min(1f, Math.max(0f, (float) maxWrittenV / (float) videoDurationUs));
                            } else {
                                progressRatio = Math.min(0.95f, vIdx / (float) (vIdx + 500));
                            }
                            float muxFrac = (useLegacyDtsCtts ? 0.18f : 0.05f) + (useLegacyDtsCtts ? 0.76f : 0.90f) * progressRatio;
                            int subPct = Math.min(99, Math.max(1, Math.round(progressRatio * 100f)));
                            progressCb.onProgress(muxFrac, containerLabel + " birleştiriliyor (%" + subPct + ")…");
                        }
                    }
                    hasV = videoExtractor.advance();
                    nextRawV = hasV ? videoExtractor.getSampleTime() : -1L;
                    if (nextRawV < 0L) hasV = false;
                } else if (hasA) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        buffer = ensureSampleBuffer(buffer, audioExtractor.getSampleSize());
                    }
                    bufferInfo.offset = 0;
                    bufferInfo.size = audioExtractor.readSampleData(buffer, 0);
                    if (bufferInfo.size < 0) {
                        hasA = false;
                        continue;
                    }
                    prevRawA = nextAPrevRaw;
                    maxRawA = nextAMaxRaw;
                    aDiscOffsetUs = nextADisc;
                    lastA = candAPts;
                    bufferInfo.presentationTimeUs = candAPts;
                    int exFlags = audioExtractor.getSampleFlags();
                    bufferInfo.flags = ((exFlags & MediaExtractor.SAMPLE_FLAG_SYNC) != 0)
                        ? MediaCodec.BUFFER_FLAG_KEY_FRAME
                        : 0;
                    muxer.writeSampleData(dstAudioTrack, buffer, bufferInfo);
                    hasA = audioExtractor.advance();
                    nextRawA = hasA ? audioExtractor.getSampleTime() : -1L;
                    if (nextRawA < 0L) hasA = false;
                }
            }

            if (progressCb != null) progressCb.onProgress(0.95f, containerLabel + " sonlandırılıyor (%95)…");
            muxer.stop();
        } finally {
            if (muxer != null) {
                try {
                    muxer.release();
                } catch (Exception ignored) {}
            }
            try {
                videoExtractor.release();
            } catch (Exception ignored) {}
            try {
                audioExtractor.release();
            } catch (Exception ignored) {}
        }

        if (useLegacyDtsCtts && vSchedule != null && vSchedule.hasBFrames && vSchedule.ctsOffsetUs != null) {
            if (progressCb != null) progressCb.onProgress(0.98f, "MP4 kare zamanlaması kaydediliyor (%98)…");
            injectVideoCttsBox(outputFile, vSchedule.ctsOffsetUs);
        }
        if (progressCb != null) progressCb.onProgress(1.0f, containerLabel + " hazır (%100)");
    }

    private static boolean mediaHasAudioTrack(File file) {
        if (file == null || !file.exists() || file.length() <= 0) return false;
        MediaExtractor ex = new MediaExtractor();
        try {
            ex.setDataSource(file.getAbsolutePath());
            return selectTrackByPrefix(ex, "audio/") >= 0;
        } catch (Exception ignored) {
            return false;
        } finally {
            try { ex.release(); } catch (Exception ignored) {}
        }
    }

    private static boolean mediaHasVideoTrack(File file) {
        if (file == null || !file.exists() || file.length() <= 0) return false;
        MediaExtractor ex = new MediaExtractor();
        try {
            ex.setDataSource(file.getAbsolutePath());
            return selectTrackByPrefix(ex, "video/") >= 0;
        } catch (Exception ignored) {
            return false;
        } finally {
            try { ex.release(); } catch (Exception ignored) {}
        }
    }

    private static String parseHlsAttr(String line, String attrName) {
        if (line == null || attrName == null) return "";
        String upper = line.toUpperCase(Locale.ROOT);
        String key = attrName.toUpperCase(Locale.ROOT) + "=";
        int idx = upper.indexOf(key);
        if (idx < 0) return "";
        int valStart = idx + key.length();
        if (valStart >= line.length()) return "";
        if (line.charAt(valStart) == '"') {
            int endQ = line.indexOf('"', valStart + 1);
            return endQ > valStart + 1 ? line.substring(valStart + 1, endQ).trim() : "";
        }
        String rest = line.substring(valStart);
        String[] tok = rest.split("[,\\s]");
        return tok.length > 0 ? tok[0].trim() : "";
    }

    private static boolean looksLikeAudioOnlyUrl(String urlStr) {
        if (urlStr == null || urlStr.isEmpty()) return false;
        String lower = urlStr.toLowerCase(Locale.ROOT);
        String pathOnly = lower.split("\\?")[0];
        if (
            pathOnly.endsWith(".m4a") ||
            pathOnly.endsWith(".mp3") ||
            pathOnly.endsWith(".aac") ||
            pathOnly.endsWith(".ogg") ||
            pathOnly.endsWith(".opus") ||
            pathOnly.endsWith(".flac") ||
            pathOnly.endsWith(".wav")
        ) {
            return true;
        }
        return (
            lower.contains("mime=audio") ||
            lower.contains("dash_audio") ||
            lower.contains("audio_only") ||
            lower.contains("audio-only") ||
            lower.contains("/audio/") ||
            lower.contains("_audio.") ||
            lower.contains("-audio.") ||
            lower.contains("type=audio") ||
            lower.contains("itag=140") ||
            lower.contains("itag=139") ||
            lower.contains("itag=141") ||
            lower.contains("itag=249") ||
            lower.contains("itag=250") ||
            lower.contains("itag=251")
        );
    }

    private static String sniffMp4TrackKind(byte[] buf, int len) {
        if (buf == null || len < 64) return "";
        int scanLen = Math.min(len, 65536);
        String ascii = new String(buf, 0, scanLen, StandardCharsets.ISO_8859_1);
        if (!ascii.contains("moov") && !ascii.contains("trak")) return "";
        boolean hasVide = ascii.contains("vide");
        boolean hasSoun = ascii.contains("soun");
        if (hasSoun && !hasVide) return "audio";
        if (hasVide && !hasSoun) return "video";
        return "";
    }

    private static String sha256Hex(String text) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] dig = md.digest(text.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : dig) {
                sb.append(String.format(Locale.ROOT, "%02x", b));
            }
            return sb.toString();
        } catch (Exception e) {
            return Integer.toHexString(text.hashCode());
        }
    }

    private static boolean isHtmlHeadBytes(byte[] head, int len, String contentType) {
        String ct = contentType != null ? contentType.toLowerCase(Locale.ROOT) : "";
        if (ct.contains("text/html") || ct.contains("application/xhtml")) return true;
        if (head != null && len > 0) {
            String s = new String(head, 0, Math.min(len, 512), StandardCharsets.UTF_8)
                .replace("\uFEFF", "")
                .trim()
                .toLowerCase(Locale.ROOT);
            if (
                s.startsWith("<!doctype") ||
                s.startsWith("<html") ||
                s.startsWith("<head") ||
                s.startsWith("<body") ||
                s.contains("just a moment") ||
                s.contains("challenge-platform") ||
                s.contains("cf-browser-verification") ||
                s.startsWith("{\"error\"") ||
                s.startsWith("{\"detail\"") ||
                s.startsWith("{\"message\"") ||
                s.startsWith("{\"status\":\"fail\"") ||
                s.startsWith("{\"require_login\"")
            ) {
                return true;
            }
        }
        return false;
    }

    private static String extractFilenameFromContentDisposition(String cd) {
        if (cd == null || cd.isEmpty()) return "";
        try {
            int starIdx = cd.toLowerCase(Locale.ROOT).indexOf("filename*=");
            if (starIdx >= 0) {
                String raw = cd.substring(starIdx + 10).split(";")[0].trim().replace("\"", "");
                int quote2 = raw.indexOf("''");
                if (quote2 >= 0) raw = raw.substring(quote2 + 2);
                String dec = Uri.decode(raw);
                if (dec != null && !dec.trim().isEmpty()) return dec.trim();
            }
            int idx = cd.toLowerCase(Locale.ROOT).indexOf("filename=");
            if (idx >= 0) {
                String raw = cd.substring(idx + 9).split(";")[0].trim().replace("\"", "");
                if (!raw.isEmpty()) return raw;
            }
        } catch (Exception ignored) {
        }
        return "";
    }

    private static String extFromMimeSimple(String mime) {
        if (mime == null) return "";
        String m = mime.toLowerCase(Locale.ROOT).split(";")[0].trim();
        if (m.contains("mp4")) return ".mp4";
        if (m.contains("webm")) return ".webm";
        if (m.contains("quicktime")) return ".mov";
        if (m.contains("matroska")) return ".mkv";
        if (m.contains("mpeg") && m.startsWith("audio")) return ".mp3";
        if (m.contains("audio/mp4") || m.contains("aac")) return ".m4a";
        if (m.contains("ogg")) return ".ogg";
        if (m.contains("jpeg")) return ".jpg";
        if (m.contains("png")) return ".png";
        if (m.contains("webp")) return ".webp";
        if (m.contains("application/pdf")) return ".pdf";
        if (m.contains("application/zip") || m.contains("x-zip-compressed")) return ".zip";
        if (m.contains("x-rar")) return ".rar";
        if (m.contains("x-7z")) return ".7z";
        if (m.contains("android.package-archive")) return ".apk";
        if (m.contains("epub+zip")) return ".epub";
        if (m.contains("x-tar")) return ".tar";
        if (m.contains("gzip")) return ".gz";
        if (m.contains("text/csv")) return ".csv";
        if (m.contains("text/plain")) return ".txt";
        if (m.contains("application/json")) return ".json";
        return "";
    }

    private static String sanitizeHeaderValue(String val, int maxLen) {
        if (val == null) return "";
        String cleaned;
        try {
            cleaned = val.replaceAll("[\\r\\n\\x00]+", " ").trim();
        } catch (RuntimeException e) {
            cleaned = val.replaceAll("[\\r\\n]+", " ").trim();
        }
        return cleaned.length() > maxLen ? cleaned.substring(0, maxLen) : cleaned;
    }

    private static Map<String, String> parseSafeExtraHeaders(JSObject rawObj) {
        Map<String, String> out = new LinkedHashMap<>();
        if (rawObj == null) return out;
        java.util.Iterator<String> keys = rawObj.keys();
        while (keys != null && keys.hasNext()) {
            String key = keys.next();
            if (key == null) continue;
            String cleanKey;
            try {
                cleanKey = key.replaceAll("[\\r\\n\\x00:\\s]+", "").trim();
            } catch (RuntimeException e) {
                cleanKey = key.replaceAll("[\\r\\n:\\s]+", "").trim();
            }
            if (cleanKey.isEmpty() || cleanKey.length() > 64) continue;
            String lower = cleanKey.toLowerCase(Locale.ROOT);
            if (
                "host".equals(lower) ||
                "content-length".equals(lower) ||
                "range".equals(lower) ||
                "transfer-encoding".equals(lower) ||
                "connection".equals(lower) ||
                "upgrade".equals(lower) ||
                "proxy-connection".equals(lower) ||
                "te".equals(lower)
            ) {
                continue;
            }
            String val = sanitizeHeaderValue(rawObj.optString(key, ""), 4096);
            if (!val.isEmpty()) {
                out.put(cleanKey, val);
            }
        }
        return out;
    }

    private static void writePartialMetaFile(
        File metaFile,
        String hashKey,
        String url,
        String finalUrl,
        String fileName,
        String partFileName,
        String referer,
        String origin,
        String userAgent,
        String mimeType,
        long totalBytes,
        long downloadedBytes,
        long chunkSize,
        String etag,
        String lastModified,
        boolean[] doneChunks
    ) {
        try {
            JSONObject mj = new JSONObject();
            mj.put("hashKey", hashKey);
            mj.put("url", url);
            mj.put("finalUrl", finalUrl != null ? finalUrl : url);
            mj.put("fileName", fileName);
            mj.put("partFileName", partFileName);
            if (referer != null && !referer.isEmpty()) mj.put("referer", referer);
            if (origin != null && !origin.isEmpty()) mj.put("origin", origin);
            if (userAgent != null && !userAgent.isEmpty()) mj.put("userAgent", userAgent);
            if (mimeType != null && !mimeType.isEmpty()) mj.put("mimeType", mimeType);
            mj.put("totalBytes", totalBytes);
            mj.put("downloadedBytes", Math.max(0L, downloadedBytes));
            if (chunkSize > 0) mj.put("chunkSize", chunkSize);
            mj.put("etag", etag != null ? etag : "");
            mj.put("lastModified", lastModified != null ? lastModified : "");
            mj.put("updatedAt", System.currentTimeMillis());
            if (doneChunks != null) {
                JSONArray ja = new JSONArray();
                for (boolean dc : doneChunks) ja.put(dc);
                mj.put("done", ja);
            }
            try (FileOutputStream mfos = new FileOutputStream(metaFile)) {
                mfos.write(mj.toString().getBytes(StandardCharsets.UTF_8));
            }
        } catch (Exception ignored) {
        }
    }

    private void emitDiskProgress(String processId, long bytes, long total, long speedBps, int etaSec, String state) {
        emitDiskProgressEx(processId, bytes, total, speedBps, etaSec, state, 0, 0, 0);
    }

    private void emitDiskProgressEx(
        String processId,
        long bytes,
        long total,
        long speedBps,
        int etaSec,
        String state,
        int httpStatus,
        int retryAfterSec,
        int attempt
    ) {
        JSObject ev = new JSObject();
        ev.put("processId", processId);
        ev.put("bytes", bytes);
        ev.put("total", total);
        ev.put("speedBps", speedBps);
        ev.put("etaSec", etaSec);
        ev.put("state", state != null ? state : "downloading");
        if (httpStatus > 0) ev.put("httpStatus", httpStatus);
        if (retryAfterSec > 0) ev.put("retryAfterSec", retryAfterSec);
        if (attempt > 0) ev.put("attempt", attempt);
        notifyListeners("diskProgress", ev);
        Context ctx = getContext();
        if (ctx != null && "downloading".equals(state) && total > 0L) {
            int pct = Math.max(0, Math.min(100, Math.round((bytes * 100f) / total)));
            updateDownloadServiceProgressSafe(
                ctx.getApplicationContext(),
                formatBytesReadable(bytes) + " / " + formatBytesReadable(total),
                pct
            );
        }
    }

    @PluginMethod
    public void cancelDiskDownload(PluginCall call) {
        final String processId = call.getString("processId", "");
        boolean cancelled = false;
        if (processId != null && !processId.isEmpty()) {
            AtomicBoolean flag = diskJobs.get(processId);
            if (flag != null) {
                flag.set(true);
                cancelled = true;
            }
            abortProcessResources(processId);
        }
        JSObject ret = new JSObject();
        ret.put("cancelled", cancelled);
        call.resolve(ret);
    }

    @PluginMethod
    public void trimDownloadedMedia(PluginCall call) {
        final String rawFilePath = call.getString("filePath", "");
        final String trimStart = call.getString("trimStart", "");
        final String trimEnd = call.getString("trimEnd", "");
        final boolean audioOnly = Boolean.TRUE.equals(call.getBoolean("audioOnly", false));
        final boolean deleteSource = !Boolean.FALSE.equals(call.getBoolean("deleteSource", true));
        final String processId = call.getString("processId", "morph-trim-" + System.currentTimeMillis());

        final double rawStartSec = parseTrimSeconds(trimStart);
        final double rawEndSec = parseTrimSeconds(trimEnd);
        final boolean isOpenEndedTrim = rawStartSec > 0.0 && rawEndSec <= 0.0;
        if (rawFilePath == null || rawFilePath.trim().isEmpty()) {
            call.reject("Kırpılacak medya dosyası belirtilmedi.");
            return;
        }
        if (rawStartSec < 0.0 || (!isOpenEndedTrim && rawEndSec <= rawStartSec + 0.1)) {
            call.reject("Geçersiz kesit aralığı.");
            return;
        }

        final Context appCtx = getContext() != null ? getContext().getApplicationContext() : null;
        if (appCtx == null) {
            call.reject("Uygulama bağlamı hazır değil.");
            return;
        }

        final AtomicBoolean cancelFlag = new AtomicBoolean(false);
        newPipeJobs.put(processId, cancelFlag);
        String rawSafeProcId = processId != null ? processId.replaceAll("[^a-zA-Z0-9_-]", "") : "";
        final String safeProcId = rawSafeProcId.isEmpty()
            ? UUID.randomUUID().toString().substring(0, 8)
            : rawSafeProcId;

        executor.execute(() -> {
            File stageDir = new File(appCtx.getCacheDir(), "trim-" + safeProcId);
            if (!stageDir.exists()) stageDir.mkdirs();
            PowerManager.WakeLock wakeLock = acquireWakeLockSafe(appCtx, "trim");
            try {
                File docsMorph = getPublicMorphDir(appCtx);
                List<String> allowedRoots = new ArrayList<>();
                allowedRoots.add(docsMorph.getCanonicalPath() + File.separator);
                try {
                    File publicDocs = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS);
                    if (publicDocs != null) {
                        allowedRoots.add(new File(publicDocs, "Morph").getCanonicalPath() + File.separator);
                    }
                } catch (Throwable ignored) {
                }
                try {
                    File extFiles = appCtx.getExternalFilesDir(null);
                    if (extFiles != null) {
                        allowedRoots.add(new File(extFiles, "Morph").getCanonicalPath() + File.separator);
                    }
                } catch (Throwable ignored) {
                }
                try {
                    File cacheDir = appCtx.getCacheDir();
                    if (cacheDir != null) {
                        allowedRoots.add(cacheDir.getCanonicalPath() + File.separator);
                    }
                } catch (Throwable ignored) {
                }

                String candidatePath = rawFilePath.trim();
                if (candidatePath.startsWith("file://")) {
                    Uri parsedUri = Uri.parse(candidatePath);
                    if (parsedUri.getPath() != null) {
                        candidatePath = parsedUri.getPath();
                    }
                }
                File inputFile;
                if (candidatePath.startsWith("/")) {
                    inputFile = new File(candidatePath);
                } else {
                    String relName = candidatePath
                        .replaceFirst("^Download/Morph/", "")
                        .replaceFirst("^Morph/", "");
                    inputFile = new File(docsMorph, new File(relName).getName());
                }

                if (!inputFile.exists() || !inputFile.isFile()) {
                    throw new IOException("Kırpılacak dosya bulunamadı.");
                }
                String inputCanonical = inputFile.getCanonicalPath();
                boolean withinAllowedRoot = false;
                for (String root : allowedRoots) {
                    if (inputCanonical.startsWith(root)) {
                        withinAllowedRoot = true;
                        break;
                    }
                }
                if (!withinAllowedRoot) {
                    throw new IOException("Yalnızca Morph indirme klasöründeki dosyalar kırpılabilir.");
                }

                int[] probed = probeMediaFileMeta(inputFile);
                int probedDurSec = probed[2];
                double effStartSec = Math.max(0.0, rawStartSec);
                double effEndSec;
                if (isOpenEndedTrim) {
                    effEndSec = probedDurSec > 0 ? (double) probedDurSec : -1.0;
                } else {
                    effEndSec = probedDurSec > 0 ? Math.min(rawEndSec, (double) probedDurSec) : rawEndSec;
                }

                boolean isFullSpan =
                    effStartSec <= 0.1 && probedDurSec > 0 && effEndSec >= (probedDurSec - 0.5);
                if (isFullSpan) {
                    String mime = guessMimeFromFile(inputFile.getName());
                    JSObject ret = new JSObject();
                    ret.put("filePath", inputFile.getAbsolutePath());
                    ret.put("fileName", inputFile.getName());
                    ret.put("mimeType", mime);
                    ret.put("size", inputFile.length());
                    ret.put("uri", Uri.fromFile(inputFile).toString());
                    if (probedDurSec > 0) ret.put("durationSec", probedDurSec);
                    ret.put("skippedFullSpan", true);
                    call.resolve(ret);
                    return;
                }

                if (effEndSec <= effStartSec + 0.1) {
                    throw new IOException("Kesit başlangıcı medya süresini aşıyor.");
                }

                String origName = inputFile.getName();
                int dotIdx = origName.lastIndexOf('.');
                String baseName = dotIdx > 0 ? origName.substring(0, dotIdx) : origName;
                String extWithDot = dotIdx > 0 ? origName.substring(dotIdx) : (audioOnly ? ".m4a" : ".mp4");
                if (audioOnly && (".mp4".equalsIgnoreCase(extWithDot) || ".mov".equalsIgnoreCase(extWithDot))) {
                    extWithDot = ".m4a";
                }
                String clipName = sanitizeFileName(baseName + "-clip" + extWithDot);
                File stagedOut = new File(stageDir, clipName);

                boolean ok = trimLocalMediaWithNativeFfmpeg(
                    appCtx,
                    stageDir,
                    inputFile,
                    stagedOut,
                    effStartSec,
                    effEndSec - effStartSec,
                    audioOnly,
                    cancelFlag
                );
                if (cancelFlag.get()) {
                    throw new InterruptedException("Cancelled");
                }
                if (!ok || !stagedOut.exists() || stagedOut.length() <= 1024L) {
                    throw new IOException("Medya kesiti kırpılamadı.");
                }

                File finalDest = uniqueDestinationFile(docsMorph, clipName);
                moveOrCopyFile(stagedOut, finalDest);
                String mime = guessMimeFromFile(finalDest.getName());
                scanFileInMediaStore(appCtx, finalDest, mime);

                if (deleteSource && !inputCanonical.equals(finalDest.getCanonicalPath())) {
                    try {
                        if (inputFile.delete()) {
                            try {
                                appCtx.getContentResolver().delete(
                                    MediaStore.Files.getContentUri("external"),
                                    MediaStore.MediaColumns.DATA + "=?",
                                    new String[]{inputFile.getAbsolutePath()}
                                );
                            } catch (Throwable ignored) {
                            }
                            scanFileInMediaStore(appCtx, inputFile, guessMimeFromFile(inputFile.getName()));
                        }
                    } catch (Throwable ignored) {
                    }
                }

                int[] finalMeta = probeMediaFileMeta(finalDest);
                JSObject ret = new JSObject();
                ret.put("filePath", finalDest.getAbsolutePath());
                ret.put("fileName", finalDest.getName());
                ret.put("mimeType", mime);
                ret.put("size", finalDest.length());
                ret.put("uri", Uri.fromFile(finalDest).toString());
                if (finalMeta[2] > 0) ret.put("durationSec", finalMeta[2]);
                ret.put("skippedFullSpan", false);
                call.resolve(ret);
            } catch (InterruptedException ie) {
                call.reject("Cancelled");
            } catch (Exception ex) {
                if (cancelFlag.get()) {
                    call.reject("Cancelled");
                } else {
                    String msg = ex.getMessage() != null && !ex.getMessage().isEmpty()
                        ? ex.getMessage()
                        : "Kesit kırpma başarısız oldu.";
                    call.reject(msg);
                }
            } finally {
                newPipeJobs.remove(processId);
                deleteDirRecursive(stageDir);
                releaseWakeLockSafe(wakeLock);
            }
        });
    }

    @PluginMethod
    public void listPartialDownloads(PluginCall call) {
        final Context appCtx = getContext() != null ? getContext().getApplicationContext() : null;
        if (appCtx == null) {
            JSObject ret = new JSObject();
            ret.put("items", new JSArray());
            call.resolve(ret);
            return;
        }
        executor.execute(() -> {
            try {
                File docsMorph = getPublicMorphDir(appCtx);
                String docsBase = docsMorph.getCanonicalPath() + File.separator;
                File cacheDir = appCtx.getCacheDir();
                File[] metaFiles = cacheDir.listFiles((dir, name) -> name != null && name.matches("^morphpart-[a-f0-9]{8,32}\\.json$"));
                List<JSONObject> foundList = new ArrayList<>();
                if (metaFiles != null) {
                    for (File mf : metaFiles) {
                        try {
                            String raw = new String(java.nio.file.Files.readAllBytes(mf.toPath()), StandardCharsets.UTF_8);
                            JSONObject mj = new JSONObject(raw);
                            String hashKey = mj.optString("hashKey", "");
                            if (!hashKey.matches("^[a-f0-9]{8,32}$")) {
                                String fn = mf.getName();
                                hashKey = fn.substring("morphpart-".length(), fn.length() - ".json".length());
                            }
                            if (!hashKey.matches("^[a-f0-9]{8,32}$")) continue;
                            String partFileName = mj.optString("partFileName", "");
                            String url = mj.optString("url", "");
                            if (partFileName.isEmpty() || url.isEmpty()) continue;
                            File partCandidate = new File(docsMorph, partFileName).getCanonicalFile();
                            if (!partCandidate.getPath().startsWith(docsBase) || !partCandidate.exists() || partCandidate.length() <= 0L) {
                                // Clean up orphaned metadata file if .morphpart is no longer on disk
                                //noinspection ResultOfMethodCallIgnored
                                mf.delete();
                                continue;
                            }
                            long totalBytes = mj.optLong("totalBytes", -1L);
                            long downloadedBytes = mj.optLong("downloadedBytes", 0L);
                            JSONArray doneArr = mj.optJSONArray("done");
                            long chunkSize = mj.optLong("chunkSize", 0L);
                            if (doneArr != null && chunkSize > 0 && totalBytes > 0) {
                                long sum = 0L;
                                for (int i = 0; i < doneArr.length(); i++) {
                                    if (doneArr.optBoolean(i, false)) {
                                        long s = i * chunkSize;
                                        long e = Math.min(totalBytes - 1L, s + chunkSize - 1L);
                                        if (e >= s) sum += (e - s + 1L);
                                    }
                                }
                                downloadedBytes = Math.max(downloadedBytes, sum);
                            } else if (chunkSize <= 0L) {
                                downloadedBytes = Math.max(downloadedBytes, partCandidate.length());
                            }
                            if (downloadedBytes <= 0L) {
                                continue;
                            }
                            JSONObject entry = new JSONObject();
                            entry.put("hashKey", hashKey);
                            entry.put("url", url);
                            entry.put("fileName", mj.optString("fileName", partFileName));
                            entry.put("referer", mj.optString("referer", ""));
                            entry.put("mimeType", mj.optString("mimeType", ""));
                            entry.put("totalBytes", totalBytes > 0 ? totalBytes : 0L);
                            entry.put("downloadedBytes", downloadedBytes);
                            entry.put("updatedAt", mj.optLong("updatedAt", mf.lastModified()));
                            entry.put("resumable", downloadedBytes > 0L);
                            foundList.add(entry);
                        } catch (Exception ignored) {
                        }
                    }
                }
                Collections.sort(foundList, (a, b) -> Long.compare(b.optLong("updatedAt", 0L), a.optLong("updatedAt", 0L)));
                JSArray arr = new JSArray();
                for (JSONObject obj : foundList) {
                    arr.put(obj);
                }
                JSObject ret = new JSObject();
                ret.put("items", arr);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Yarım kalan indirmeler listelenemedi: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void deletePartialDownload(PluginCall call) {
        final String hashKey = call.getString("hashKey", "").trim();
        if (!hashKey.matches("^[a-f0-9]{8,32}$")) {
            call.reject("Geçersiz indirme anahtarı.");
            return;
        }
        final Context appCtx = getContext() != null ? getContext().getApplicationContext() : null;
        if (appCtx == null) {
            call.reject("Uygulama bağlamı hazır değil.");
            return;
        }
        executor.execute(() -> {
            boolean deletedAny = false;
            try {
                File docsMorph = getPublicMorphDir(appCtx);
                String docsBase = docsMorph.getCanonicalPath() + File.separator;
                File metaFile = new File(appCtx.getCacheDir(), "morphpart-" + hashKey + ".json").getCanonicalFile();
                String cacheBase = appCtx.getCacheDir().getCanonicalPath() + File.separator;
                if (metaFile.getPath().startsWith(cacheBase) && metaFile.exists()) {
                    try {
                        String raw = new String(java.nio.file.Files.readAllBytes(metaFile.toPath()), StandardCharsets.UTF_8);
                        JSONObject mj = new JSONObject(raw);
                        String partName = mj.optString("partFileName", "");
                        if (!partName.isEmpty()) {
                            File pFile = new File(docsMorph, partName).getCanonicalFile();
                            if (pFile.getPath().startsWith(docsBase) && pFile.getName().endsWith("." + hashKey + ".morphpart") && pFile.exists()) {
                                if (pFile.delete()) deletedAny = true;
                            }
                        }
                    } catch (Exception ignored) {
                    }
                    if (metaFile.delete()) deletedAny = true;
                }
                File[] strayParts = docsMorph.listFiles((dir, name) -> name != null && name.endsWith("." + hashKey + ".morphpart"));
                if (strayParts != null) {
                    for (File sp : strayParts) {
                        File csp = sp.getCanonicalFile();
                        if (csp.getPath().startsWith(docsBase) && csp.delete()) {
                            deletedAny = true;
                        }
                    }
                }
                JSObject ret = new JSObject();
                ret.put("deleted", deletedAny);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Yarım kalan dosya silinemedi: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void downloadUrlToDisk(PluginCall call) {
        final String rawUrl = call.getString("url", "");
        final String requestedName = call.getString("fileName", "");
        final String referer = call.getString("referer", "");
        final String origin = call.getString("origin", "");
        final String cookie = call.getString("cookie", "");
        final String customUa = call.getString("userAgent", "");
        final Map<String, String> userExtraHeaders = parseSafeExtraHeaders(call.getObject("extraHeaders"));
        final Integer connObj = call.getInt("connections", 4);
        final int connections = connObj != null ? Math.max(1, Math.min(8, connObj)) : 4;
        final String processId = call.getString("processId", "disk-" + System.currentTimeMillis());
        // [Roadmap 2.10, 2.11, 3C] Auto network resume, bandwidth rate limit, resumeHashKey refresh, auto subfolder
        final boolean autoNetworkResume = !Boolean.FALSE.equals(call.getBoolean("autoNetworkResume", true));
        final boolean integrityGuard = !Boolean.FALSE.equals(call.getBoolean("integrityGuard", true));
        final boolean tokenRefresh = !Boolean.FALSE.equals(call.getBoolean("tokenRefresh", true));
        final Integer rateLimitObj = call.getInt("rateLimitKbps", 0);
        final int rateLimitKbps = rateLimitObj != null ? Math.max(0, rateLimitObj) : 0;
        final String resumeHashKeyRaw = call.getString("resumeHashKey", "");
        final String resumeHashKey = resumeHashKeyRaw != null ? resumeHashKeyRaw.replaceAll("[^a-fA-F0-9_-]", "") : "";
        final boolean autoSubFolder = Boolean.TRUE.equals(call.getBoolean("autoSubFolder", false));

        final String trimmedUrl = rawUrl != null ? rawUrl.trim() : "";
        if (!trimmedUrl.matches("(?i)^https?://.+")) {
            call.reject("Geçerli bir http/https bağlantısı girin.");
            return;
        }
        final Context appCtx = getContext() != null ? getContext().getApplicationContext() : null;
        if (appCtx == null) {
            call.reject("Uygulama bağlamı hazır değil.");
            return;
        }
        if (executor.isShutdown()) {
            call.reject("İndirme yürütücüsü kapalı.");
            return;
        }

        final AtomicBoolean cancelFlag = new AtomicBoolean(false);
        diskJobs.put(processId, cancelFlag);
        requestNotificationPermissionIfNeeded();

        executor.execute(() -> {
            PowerManager.WakeLock wakeLock = acquireWakeLockSafe(appCtx, "disk");
            WifiManager.WifiLock wifiLock = acquireWifiLockSafe(appCtx, "disk");
            final RateLimitThrottle throttle = rateLimitKbps > 0 ? new RateLimitThrottle(rateLimitKbps) : null;
            startDownloadServiceSafe(appCtx, requestedName != null && !requestedName.isEmpty() ? requestedName : "Medya indiriliyor");
            ExecutorService chunkPool = null;
            File activePartFile = null;
            File activeMetaFile = null;
            final AtomicLong actualDownloadedBytes = new AtomicLong(0L);
            boolean completed = false;
            boolean cleanupPartial = false;
            try {
                final String ua = (customUa != null && !customUa.trim().isEmpty()) ? sanitizeHeaderValue(customUa, 512) : USER_AGENT;
                final String ref = sanitizeHeaderValue(referer, 2048);
                final String effOrigin = sanitizeHeaderValue(origin, 512);
                final String effCookie = sanitizeHeaderValue(cookie, 4096);

                // Probe metadata via HEAD then fallback to GET Range 0-511
                String finalUrl = trimmedUrl;
                long totalBytes = -1L;
                boolean acceptRanges = false;
                String etag = "";
                String lastMod = "";
                String cdHeader = "";
                String contentType = "";

                try {
                    Map<String, String> headHdr = new HashMap<>(userExtraHeaders);
                    if (!effOrigin.isEmpty()) headHdr.put("Origin", effOrigin);
                    if (!effCookie.isEmpty()) headHdr.put("Cookie", effCookie);
                    RedirectResult headRes = openFollowingRedirectsEx("HEAD", trimmedUrl, ref, ua, headHdr, 20000);
                    try {
                        finalUrl = headRes.finalUrl;
                        long cl = headRes.conn.getContentLengthLong();
                        if (cl > 0) totalBytes = cl;
                        String ar = headRes.conn.getHeaderField("Accept-Ranges");
                        acceptRanges = ar != null && ar.toLowerCase(Locale.ROOT).contains("bytes");
                        etag = headRes.conn.getHeaderField("ETag");
                        lastMod = headRes.conn.getHeaderField("Last-Modified");
                        cdHeader = headRes.conn.getHeaderField("Content-Disposition");
                        contentType = headRes.conn.getContentType();
                    } finally {
                        headRes.conn.disconnect();
                    }
                } catch (Exception ignored) {
                }

                if (contentType != null && contentType.toLowerCase(Locale.ROOT).contains("mpegurl")) {
                    throw new IOException("HLS_MANIFEST_DETECTED");
                }
                if (isHtmlHeadBytes(null, 0, contentType)) {
                    throw new IOException("Sunucu medya yerine HTML web sayfası döndürdü. Akış Avcısı ile gerçek video akışını yakalayın.");
                }

                if (totalBytes <= 0 || !acceptRanges || contentType == null || contentType.isEmpty()) {
                    Map<String, String> probeHdr = new HashMap<>(userExtraHeaders);
                    probeHdr.put("Range", "bytes=0-511");
                    if (!effOrigin.isEmpty()) probeHdr.put("Origin", effOrigin);
                    if (!effCookie.isEmpty()) probeHdr.put("Cookie", effCookie);
                    RedirectResult rRes = openFollowingRedirectsEx("GET", finalUrl, ref, ua, probeHdr, 25000);
                    try {
                        finalUrl = rRes.finalUrl;
                        int code = rRes.conn.getResponseCode();
                        if (contentType == null || contentType.isEmpty()) contentType = rRes.conn.getContentType();
                        if (cdHeader == null || cdHeader.isEmpty()) cdHeader = rRes.conn.getHeaderField("Content-Disposition");
                        if (etag == null || etag.isEmpty()) etag = rRes.conn.getHeaderField("ETag");
                        if (lastMod == null || lastMod.isEmpty()) lastMod = rRes.conn.getHeaderField("Last-Modified");
                        String ar = rRes.conn.getHeaderField("Accept-Ranges");
                        if (ar != null && ar.toLowerCase(Locale.ROOT).contains("bytes")) acceptRanges = true;
                        if (code == HttpURLConnection.HTTP_PARTIAL) {
                            acceptRanges = true;
                            String cr = rRes.conn.getHeaderField("Content-Range");
                            if (cr != null && cr.contains("/")) {
                                String totStr = cr.substring(cr.lastIndexOf('/') + 1).trim();
                                if (!"*".equals(totStr)) {
                                    try { totalBytes = Long.parseLong(totStr); } catch (NumberFormatException ignored) {}
                                }
                            }
                        } else if (totalBytes <= 0) {
                            long cl = rRes.conn.getContentLengthLong();
                            if (cl > 0) totalBytes = cl;
                        }
                        byte[] sniff = new byte[512];
                        int sn = 0;
                        try (InputStream pin = rRes.conn.getInputStream()) {
                            sn = pin.read(sniff);
                        } catch (Exception ignored) {
                        }
                        if (sn > 6) {
                            String headTxt = new String(sniff, 0, Math.min(sn, 64), StandardCharsets.UTF_8).trim();
                            if (headTxt.startsWith("#EXTM3U") || (contentType != null && contentType.toLowerCase(Locale.ROOT).contains("mpegurl"))) {
                                throw new IOException("HLS_MANIFEST_DETECTED");
                            }
                        }
                        if (isHtmlHeadBytes(sniff, Math.max(0, sn), contentType)) {
                            throw new IOException("Sunucu medya yerine HTML/koruma sayfası döndürdü. Akış Avcısı veya yt-dlp kullanın.");
                        }
                    } finally {
                        rRes.conn.disconnect();
                    }
                }

                String resolvedName = (requestedName != null && !requestedName.trim().isEmpty())
                    ? requestedName.trim()
                    : extractFilenameFromContentDisposition(cdHeader);
                if (resolvedName.isEmpty()) {
                    String lastSeg = Uri.parse(finalUrl).getLastPathSegment();
                    if (lastSeg != null && !lastSeg.trim().isEmpty()) {
                        resolvedName = lastSeg.trim();
                    }
                }
                if (resolvedName.isEmpty()) {
                    resolvedName = "morph-" + System.currentTimeMillis();
                }
                resolvedName = sanitizeFileName(resolvedName);
                if (!resolvedName.contains(".") || resolvedName.endsWith(".")) {
                    String ext = extFromMimeSimple(contentType);
                    resolvedName = resolvedName + (!ext.isEmpty() ? ext : ".mp4");
                }

                File docsMorph = getPublicMorphDir(appCtx);
                // [Roadmap 2.11] Allow refreshing expired URL while reusing existing .morphpart checkpoint via resumeHashKey
                final String hashKey = !resumeHashKey.isEmpty()
                    ? resumeHashKey
                    : sha256Hex(trimmedUrl).substring(0, 16);
                final File metaFile = new File(appCtx.getCacheDir(), "morphpart-" + hashKey + ".json");
                File resolvedPartFile = new File(docsMorph, resolvedName + "." + hashKey + ".morphpart");
                if (!resumeHashKey.isEmpty() && metaFile.exists()) {
                    try {
                        String rawOldMeta = new String(java.nio.file.Files.readAllBytes(metaFile.toPath()), StandardCharsets.UTF_8);
                        JSONObject oldMj = new JSONObject(rawOldMeta);
                        String oldPartName = oldMj.optString("partFileName", "").trim();
                        if (!oldPartName.isEmpty() && !oldPartName.contains("/") && !oldPartName.contains("..")) {
                            File existingPart = new File(docsMorph, oldPartName);
                            if (existingPart.exists() && existingPart.isFile()) {
                                resolvedPartFile = existingPart;
                            }
                        }
                        if (requestedName == null || requestedName.trim().isEmpty()) {
                            String oldFileName = oldMj.optString("fileName", "").trim();
                            if (!oldFileName.isEmpty()) {
                                resolvedName = sanitizeFileName(oldFileName);
                            }
                        }
                    } catch (Exception ignored) {
                    }
                }
                final File partFile = resolvedPartFile;
                activeMetaFile = metaFile;
                activePartFile = partFile;
                final String effMime = (contentType != null && !contentType.isEmpty()) ? contentType.split(";")[0].trim() : "";

                boolean useMulti = acceptRanges && totalBytes >= 1_500_000L && connections > 1;
                long startMs = System.currentTimeMillis();

                if (useMulti) {
                    final long chunkSize = Math.max(1_048_576L, Math.min(8L * 1024L * 1024L, (totalBytes + (connections * 4L) - 1) / (connections * 4L)));
                    final int numChunks = (int) ((totalBytes + chunkSize - 1) / chunkSize);
                    final boolean[] doneChunks = new boolean[numChunks];
                    long alreadyBytes = 0L;

                    if (partFile.exists() && partFile.length() == totalBytes && metaFile.exists()) {
                        try {
                            String rawMeta = new String(java.nio.file.Files.readAllBytes(metaFile.toPath()), StandardCharsets.UTF_8);
                            JSONObject mj = new JSONObject(rawMeta);
                            boolean sameTotal = mj.optLong("totalBytes", -1L) == totalBytes;
                            String prevEtag = mj.optString("etag", "");
                            boolean sameEtag = (etag == null || etag.isEmpty() || prevEtag.isEmpty() || etag.equals(prevEtag));
                            if (sameTotal && sameEtag) {
                                JSONArray arr = mj.optJSONArray("done");
                                if (arr != null && arr.length() == numChunks) {
                                    for (int i = 0; i < numChunks; i++) {
                                        doneChunks[i] = arr.optBoolean(i, false);
                                        if (doneChunks[i]) {
                                            long s = i * chunkSize;
                                            long e = Math.min(totalBytes - 1, s + chunkSize - 1);
                                            alreadyBytes += (e - s + 1);
                                        }
                                    }
                                }
                            }
                        } catch (Exception ignored) {
                        }
                    }

                    if (alreadyBytes == 0L) {
                        try (RandomAccessFile raf = new RandomAccessFile(partFile, "rw")) {
                            raf.setLength(totalBytes);
                        }
                    }

                    actualDownloadedBytes.set(alreadyBytes);
                    final AtomicLong downloadedAtomic = actualDownloadedBytes;
                    final AtomicLong lastEmitMs = new AtomicLong(0L);
                    final Object metaLock = new Object();
                    final String effUrl = finalUrl;
                    final String effEtag = etag != null ? etag : "";
                    final String effLastMod = lastMod != null ? lastMod : "";
                    final String effResolvedName = resolvedName;
                    final long effTotalBytes = totalBytes;

                    writePartialMetaFile(
                        metaFile, hashKey, trimmedUrl, effUrl, effResolvedName, partFile.getName(),
                        ref, effOrigin, ua, effMime, effTotalBytes, alreadyBytes, chunkSize, effEtag, effLastMod, doneChunks
                    );

                    chunkPool = Executors.newFixedThreadPool(connections);
                    newPipePools.put(processId, chunkPool);
                    final AtomicBoolean rangeNotSupported = new AtomicBoolean(false);
                    final AtomicReference<String> multiActiveCookie = new AtomicReference<>(effCookie);
                    final AtomicBoolean multiTokenRefreshed = new AtomicBoolean(false);
                    List<Future<?>> futures = new ArrayList<>();
                    for (int idx = 0; idx < numChunks; idx++) {
                        if (doneChunks[idx]) continue;
                        final int cIdx = idx;
                        final long cStart = cIdx * chunkSize;
                        final long cEnd = Math.min(effTotalBytes - 1, cStart + chunkSize - 1);
                        futures.add(chunkPool.submit(() -> {
                            IOException lastErr = null;
                            boolean chunkUsedRefreshedCookie = false;
                            for (int attempt = 0; attempt < 4; attempt++) {
                                if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                                if (rangeNotSupported.get()) return null;
                                HttpURLConnection cConn = null;
                                long chunkRead = 0L;
                                String sentCookie = multiActiveCookie.get();
                                if (sentCookie == null) sentCookie = "";
                                try {
                                    Map<String, String> chHdr = new HashMap<>(userExtraHeaders);
                                    chHdr.put("Range", "bytes=" + cStart + "-" + cEnd);
                                    if (!effOrigin.isEmpty()) chHdr.put("Origin", effOrigin);
                                    if (!sentCookie.isEmpty()) chHdr.put("Cookie", sentCookie);
                                    RedirectResult rr = openFollowingRedirectsEx("GET", effUrl, ref, ua, chHdr, 35000);
                                    cConn = rr.conn;
                                    registerProcessConn(processId, cConn);
                                    int cCode = cConn.getResponseCode();
                                    if (cCode != HttpURLConnection.HTTP_PARTIAL) {
                                        rangeNotSupported.set(true);
                                        throw new IOException("Sunucu Range/206 desteklemiyor (HTTP " + cCode + ")");
                                    }
                                    try (InputStream in = cConn.getInputStream(); RandomAccessFile raf = new RandomAccessFile(partFile, "rw")) {
                                        raf.seek(cStart);
                                        byte[] buf = new byte[64 * 1024];
                                        int n;
                                        long expectedLen = (cEnd - cStart) + 1;
                                        while ((n = in.read(buf)) > 0) {
                                            if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                                            if (rangeNotSupported.get()) return null;
                                            if (cIdx == 0 && chunkRead == 0L && isHtmlHeadBytes(buf, n, cConn.getContentType())) {
                                                throw new IOException("Sunucu medya yerine HTML yanıtı döndürdü.");
                                            }
                                            if (throttle != null) {
                                                throttle.consume(n, cancelFlag);
                                            }
                                            raf.write(buf, 0, n);
                                            chunkRead += n;
                                            long totNow = downloadedAtomic.addAndGet(n);
                                            long now = System.currentTimeMillis();
                                            long prev = lastEmitMs.get();
                                            if (now - prev >= 180L && lastEmitMs.compareAndSet(prev, now)) {
                                                long elapsedMs = Math.max(1L, now - startMs);
                                                long bps = (totNow * 1000L) / elapsedMs;
                                                int eta = bps > 0 ? (int) ((effTotalBytes - totNow) / bps) : 0;
                                                emitDiskProgress(processId, totNow, effTotalBytes, bps, eta, "downloading");
                                                int pctInt = effTotalBytes > 0 ? (int) Math.min(99L, (totNow * 100L) / effTotalBytes) : -1;
                                                updateDownloadServiceProgressSafe(appCtx, effResolvedName, pctInt, bps, eta);
                                            }
                                        }
                                        if (chunkRead < expectedLen) {
                                            throw new IOException("Parça eksik indi (" + chunkRead + "/" + expectedLen + ")");
                                        }
                                    }
                                    synchronized (metaLock) {
                                        doneChunks[cIdx] = true;
                                        writePartialMetaFile(
                                            metaFile, hashKey, trimmedUrl, effUrl, effResolvedName, partFile.getName(),
                                            ref, effOrigin, ua, effMime, effTotalBytes, downloadedAtomic.get(), chunkSize, effEtag, effLastMod, doneChunks
                                        );
                                    }
                                    return null;
                                } catch (IOException ioe) {
                                    if (chunkRead > 0) downloadedAtomic.addAndGet(-chunkRead);
                                    if (rangeNotSupported.get()) return null;
                                    lastErr = ioe;
                                    if (ioe instanceof HttpStatusException) {
                                        int hs = ((HttpStatusException) ioe).statusCode;
                                        if ((hs == 401 || hs == 403) && tokenRefresh && !chunkUsedRefreshedCookie) {
                                            chunkUsedRefreshedCookie = true;
                                            if (multiTokenRefreshed.compareAndSet(false, true)) {
                                                String refreshed = sanitizeHeaderValue(getMergedCookieForUrl(effUrl, ref), 4096);
                                                if (!refreshed.isEmpty() && !refreshed.equals(sentCookie)) {
                                                    multiActiveCookie.set(refreshed);
                                                    continue;
                                                }
                                            } else {
                                                String latest = multiActiveCookie.get();
                                                if (latest != null && !latest.isEmpty() && !latest.equals(sentCookie)) {
                                                    continue;
                                                }
                                            }
                                        }
                                        if (hs == 401 || hs == 403 || hs == 404 || hs == 410) {
                                            break;
                                        }
                                    }
                                    if (attempt < 3) {
                                        boolean is429Retry = ioe instanceof HttpStatusException && ((HttpStatusException) ioe).statusCode == 429;
                                        long explicitRetryMs = is429Retry ? ((HttpStatusException) ioe).retryAfterMs : 0L;
                                        long cappedWait = is429Retry
                                            ? (explicitRetryMs > 0L
                                                ? Math.min(120_000L, explicitRetryMs)
                                                : Math.min(15_000L, 1500L * (attempt + 1)))
                                            : Math.min(10_000L, 500L * (attempt + 1));
                                        if (is429Retry) {
                                            long waitEnd = System.currentTimeMillis() + cappedWait;
                                            int lastRemSec = -1;
                                            while (true) {
                                                if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                                                if (rangeNotSupported.get()) return null;
                                                long rem = waitEnd - System.currentTimeMillis();
                                                if (rem <= 0) break;
                                                int remSec = Math.max(1, (int) Math.ceil(rem / 1000.0));
                                                if (remSec != lastRemSec) {
                                                    lastRemSec = remSec;
                                                    emitDiskProgressEx(processId, downloadedAtomic.get(), effTotalBytes, 0L, remSec, "rate_limited", 429, remSec, attempt + 1);
                                                }
                                                Thread.sleep(Math.min(250L, rem));
                                            }
                                        } else {
                                            // [Roadmap 2.10] Auto network resume: wait for connectivity if offline
                                            if (autoNetworkResume && !isDeviceNetworkAvailable(appCtx)) {
                                                emitDiskProgress(processId, downloadedAtomic.get(), effTotalBytes, 0L, 0, "offline_wait");
                                                updateDownloadServiceProgressSafe(appCtx, "Bağlantı bekleniyor… " + effResolvedName, -1, 0L, 0);
                                                waitForNetworkReconnect(appCtx, cancelFlag, 90_000L, () ->
                                                    emitDiskProgress(processId, downloadedAtomic.get(), effTotalBytes, 0L, 0, "offline_wait")
                                                );
                                            } else {
                                                long waitEnd = System.currentTimeMillis() + cappedWait;
                                                while (true) {
                                                    if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                                                    if (rangeNotSupported.get()) return null;
                                                    long rem = waitEnd - System.currentTimeMillis();
                                                    if (rem <= 0) break;
                                                    Thread.sleep(Math.min(250L, rem));
                                                }
                                            }
                                        }
                                    }
                                } finally {
                                    if (cConn != null) {
                                        unregisterProcessConn(processId, cConn);
                                        cConn.disconnect();
                                    }
                                }
                            }
                            throw lastErr != null ? lastErr : new IOException("Parça indirilemedi");
                        }));
                    }
                    for (Future<?> f : futures) {
                        f.get();
                    }
                    if (rangeNotSupported.get()) {
                        newPipePools.remove(processId);
                        chunkPool.shutdownNow();
                        chunkPool = null;
                        if (partFile.exists()) {
                            //noinspection ResultOfMethodCallIgnored
                            partFile.delete();
                        }
                        if (metaFile.exists()) {
                            //noinspection ResultOfMethodCallIgnored
                            metaFile.delete();
                        }
                        acceptRanges = false;
                        useMulti = false;
                    }
                }
                if (!useMulti) {
                    // Sequential single-stream download (with resume + HTTP 429 retry/countdown + tokenRefresh cookie retry)
                    IOException seqLastErr = null;
                    boolean seqCompleted = false;
                    String seqActiveCookie = effCookie;
                    boolean seqTokenRefreshed = false;
                    for (int seqAttempt = 0; seqAttempt < 4; seqAttempt++) {
                        if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                        long existing = (acceptRanges && partFile.exists() && (totalBytes <= 0 || partFile.length() < totalBytes)) ? partFile.length() : 0L;
                        actualDownloadedBytes.set(existing);
                        Map<String, String> hdr = new HashMap<>(userExtraHeaders);
                        if (existing > 0) {
                            hdr.put("Range", "bytes=" + existing + "-");
                        }
                        if (!effOrigin.isEmpty()) hdr.put("Origin", effOrigin);
                        if (!seqActiveCookie.isEmpty()) hdr.put("Cookie", seqActiveCookie);
                        HttpURLConnection conn = null;
                        long written = existing;
                        try {
                            RedirectResult rr = openFollowingRedirectsEx("GET", finalUrl, ref, ua, hdr, 45000);
                            conn = rr.conn;
                            registerProcessConn(processId, conn);
                            finalUrl = rr.finalUrl;
                            int code = conn.getResponseCode();
                            boolean resuming = existing > 0 && code == HttpURLConnection.HTTP_PARTIAL;
                            written = resuming ? existing : 0L;
                            actualDownloadedBytes.set(written);
                            if (totalBytes <= 0) {
                                long cl = conn.getContentLengthLong();
                                if (cl > 0) totalBytes = resuming ? (existing + cl) : cl;
                            }
                            writePartialMetaFile(
                                metaFile, hashKey, trimmedUrl, finalUrl, resolvedName, partFile.getName(),
                                ref, effOrigin, ua, effMime, totalBytes, written, 0L, etag, lastMod, null
                            );
                            try (InputStream in = conn.getInputStream(); FileOutputStream fos = new FileOutputStream(partFile, resuming)) {
                                byte[] buf = new byte[64 * 1024];
                                int n;
                                boolean firstBlock = !resuming;
                                long lastEmit = 0L;
                                long lastMetaFlushBytes = written;
                                while ((n = in.read(buf)) > 0) {
                                    if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                                    if (firstBlock) {
                                        firstBlock = false;
                                        if (isHtmlHeadBytes(buf, n, conn.getContentType())) {
                                            throw new IOException("Sunucu medya yerine HTML sayfası döndürdü.");
                                        }
                                    }
                                    if (throttle != null) {
                                        throttle.consume(n, cancelFlag);
                                    }
                                    fos.write(buf, 0, n);
                                    written += n;
                                    actualDownloadedBytes.set(written);
                                    long now = System.currentTimeMillis();
                                    if (written - lastMetaFlushBytes >= 524_288L) {
                                        lastMetaFlushBytes = written;
                                        writePartialMetaFile(
                                            metaFile, hashKey, trimmedUrl, finalUrl, resolvedName, partFile.getName(),
                                            ref, effOrigin, ua, effMime, totalBytes, written, 0L, etag, lastMod, null
                                        );
                                    }
                                    if (now - lastEmit >= 180L) {
                                        lastEmit = now;
                                        long elapsedMs = Math.max(1L, now - startMs);
                                        long bps = (written * 1000L) / elapsedMs;
                                        int eta = (totalBytes > 0 && bps > 0) ? (int) ((totalBytes - written) / bps) : 0;
                                        emitDiskProgress(processId, written, totalBytes, bps, eta, "downloading");
                                        int pctInt = totalBytes > 0 ? (int) Math.min(99L, (written * 100L) / totalBytes) : -1;
                                        updateDownloadServiceProgressSafe(appCtx, resolvedName, pctInt, bps, eta);
                                    }
                                }
                            }
                            if (written <= 0 || (totalBytes > 0 && written < totalBytes)) {
                                writePartialMetaFile(
                                    metaFile, hashKey, trimmedUrl, finalUrl, resolvedName, partFile.getName(),
                                    ref, effOrigin, ua, effMime, totalBytes, partFile.exists() ? partFile.length() : written, 0L, etag, lastMod, null
                                );
                                throw new IOException("İndirme eksik tamamlandı (" + written + "/" + totalBytes + " B).");
                            }
                            seqCompleted = true;
                            break;
                        } catch (IOException seqIo) {
                            seqLastErr = seqIo;
                            if (partFile.exists() && partFile.length() > 0L) {
                                writePartialMetaFile(
                                    metaFile, hashKey, trimmedUrl, finalUrl, resolvedName, partFile.getName(),
                                    ref, effOrigin, ua, effMime, totalBytes, partFile.length(), 0L, etag, lastMod, null
                                );
                            }
                            boolean is429Seq = (seqIo instanceof HttpStatusException && ((HttpStatusException) seqIo).statusCode == 429)
                                || (seqIo.getMessage() != null && seqIo.getMessage().contains("HTTP 429"));
                            if (seqIo instanceof HttpStatusException) {
                                int hs = ((HttpStatusException) seqIo).statusCode;
                                if ((hs == 401 || hs == 403) && tokenRefresh && !seqTokenRefreshed) {
                                    seqTokenRefreshed = true;
                                    String refreshed = sanitizeHeaderValue(getMergedCookieForUrl(finalUrl, ref), 4096);
                                    if (!refreshed.isEmpty() && !refreshed.equals(seqActiveCookie)) {
                                        seqActiveCookie = refreshed;
                                        continue;
                                    }
                                }
                                if (hs == 401 || hs == 403 || hs == 404 || hs == 410) {
                                    throw seqIo;
                                }
                            }
                            if (seqAttempt < 3) {
                                long bytesSoFar = partFile.exists() ? partFile.length() : written;
                                // [Roadmap 2.10] Auto network resume for sequential downloads
                                if (autoNetworkResume && !is429Seq && !isDeviceNetworkAvailable(appCtx)) {
                                    final long finalTotSeq = totalBytes;
                                    emitDiskProgress(processId, bytesSoFar, finalTotSeq, 0L, 0, "offline_wait");
                                    updateDownloadServiceProgressSafe(appCtx, "Bağlantı bekleniyor… " + resolvedName, -1, 0L, 0);
                                    waitForNetworkReconnect(appCtx, cancelFlag, 90_000L, () ->
                                        emitDiskProgress(processId, bytesSoFar, finalTotSeq, 0L, 0, "offline_wait")
                                    );
                                } else {
                                    long explicitMs = (seqIo instanceof HttpStatusException) ? ((HttpStatusException) seqIo).retryAfterMs : 0L;
                                    long waitMs = is429Seq
                                        ? (explicitMs > 0L ? Math.min(120_000L, explicitMs) : Math.min(15_000L, 1500L * (seqAttempt + 1)))
                                        : Math.min(8_000L, 600L * (seqAttempt + 1));
                                    long waitEnd = System.currentTimeMillis() + waitMs;
                                    int lastRemSec = -1;
                                    while (true) {
                                        if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                                        long rem = waitEnd - System.currentTimeMillis();
                                        if (rem <= 0L) break;
                                        if (is429Seq) {
                                            int remSec = Math.max(1, (int) Math.ceil(rem / 1000.0));
                                            if (remSec != lastRemSec) {
                                                lastRemSec = remSec;
                                                emitDiskProgressEx(processId, bytesSoFar, totalBytes, 0L, remSec, "rate_limited", 429, remSec, seqAttempt + 1);
                                            }
                                        }
                                        Thread.sleep(Math.min(250L, rem));
                                    }
                                }
                            }
                        } finally {
                            if (conn != null) {
                                unregisterProcessConn(processId, conn);
                                conn.disconnect();
                            }
                        }
                    }
                    if (!seqCompleted && seqLastErr != null) {
                        throw seqLastErr;
                    }
                }

                if (!partFile.exists() || partFile.length() <= 0) {
                    throw new IOException("İndirilen dosya boş.");
                }
                if (integrityGuard) {
                    String lowerResolved = resolvedName != null ? resolvedName.toLowerCase(Locale.ROOT) : "";
                    if (!lowerResolved.endsWith(".html") && !lowerResolved.endsWith(".htm") && !lowerResolved.endsWith(".xhtml")
                        && !lowerResolved.endsWith(".txt") && !lowerResolved.endsWith(".xml")) {
                        verifyDownloadedMediaIntegrity(partFile);
                    }
                }

                String finalMime = guessMimeFromFile(resolvedName);
                if ((finalMime == null || finalMime.equals("application/octet-stream")) && contentType != null && !contentType.isEmpty()) {
                    finalMime = contentType.split(";")[0].trim();
                }
                File targetDir = autoSubFolder
                    ? getPublicMorphSubDir(appCtx, resolveSubFolderForMode("", finalMime != null && !finalMime.isEmpty() ? finalMime : resolvedName))
                    : docsMorph;
                File finalDest = uniqueDestinationFile(targetDir, resolvedName);
                moveOrCopyFile(partFile, finalDest);
                if (partFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    partFile.delete();
                }
                if (metaFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    metaFile.delete();
                }
                emitDiskProgress(processId, finalDest.length(), finalDest.length(), 0L, 0, "done");

                try {
                    MediaScannerConnection.scanFile(
                        appCtx,
                        new String[]{finalDest.getAbsolutePath()},
                        new String[]{finalMime},
                        null
                    );
                } catch (Exception ignored) {
                }

                String fileUriStr;
                try {
                    Uri fpUri = androidx.core.content.FileProvider.getUriForFile(
                        appCtx,
                        appCtx.getPackageName() + ".fileprovider",
                        finalDest
                    );
                    fileUriStr = fpUri.toString();
                } catch (Exception ignored) {
                    fileUriStr = Uri.fromFile(finalDest).toString();
                }

                notifyDownloadCompleteSafe(appCtx, finalDest.getName(), finalDest.getAbsolutePath(), finalMime);
                JSObject ret = new JSObject();
                ret.put("filePath", finalDest.getAbsolutePath());
                ret.put("fileName", finalDest.getName());
                ret.put("mimeType", finalMime);
                ret.put("size", finalDest.length());
                ret.put("uri", fileUriStr);
                ret.put("finalUrl", finalUrl);
                completed = true;
                call.resolve(ret);
            } catch (InterruptedException ie) {
                if (actualDownloadedBytes.get() <= 0L) {
                    cleanupPartial = true;
                }
                call.reject("Cancelled", ie);
            } catch (Throwable t) {
                if (isFatalNonResumableDownloadError(t) || actualDownloadedBytes.get() <= 0L) {
                    cleanupPartial = true;
                }
                Throwable cause = t.getCause() != null ? t.getCause() : t;
                if (cancelFlag.get()) {
                    call.reject("Cancelled");
                } else {
                    String msg = cause.getMessage() != null ? cause.getMessage() : cause.getClass().getSimpleName();
                    call.reject("Disk indirme hatası: " + msg);
                }
            } finally {
                if (chunkPool != null) {
                    chunkPool.shutdownNow();
                    try {
                        chunkPool.awaitTermination(250L, TimeUnit.MILLISECONDS);
                    } catch (InterruptedException ignored) {
                    }
                }
                abortProcessResources(processId);
                diskJobs.remove(processId);
                if (!completed && cleanupPartial) {
                    if (activePartFile != null && activePartFile.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        activePartFile.delete();
                    }
                    if (activeMetaFile != null && activeMetaFile.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        activeMetaFile.delete();
                    }
                }
                releaseWifiLockSafe(wifiLock);
                releaseWakeLockSafe(wakeLock);
                stopDownloadServiceSafe(appCtx);
            }
        });
    }

    private static boolean isFatalNonResumableDownloadError(Throwable t) {
        Throwable cur = t;
        for (int depth = 0; cur != null && depth < 6; depth++) {
            if (cur instanceof HttpStatusException) {
                int code = ((HttpStatusException) cur).statusCode;
                if (code == 401 || code == 403 || code == 404 || code == 410) {
                    return true;
                }
            }
            String msg = cur.getMessage();
            if (msg != null) {
                String lower = msg.toLowerCase(Locale.ROOT);
                if (
                    lower.contains("html") ||
                    lower.contains("hls_manifest_detected") ||
                    lower.contains("http 401") ||
                    lower.contains("http 403") ||
                    lower.contains("http 404") ||
                    lower.contains("http 410")
                ) {
                    return true;
                }
            }
            cur = cur.getCause();
        }
        return false;
    }

    private static boolean writeNetscapeCookiesFile(File cookieFile, String rawCookieHeader, String... urls) {
        if (cookieFile == null || rawCookieHeader == null || rawCookieHeader.trim().isEmpty()) return false;
        // [Roadmap 2.9] Direct pass-through if user imported a Netscape cookies.txt file
        String trimmedRaw = rawCookieHeader.trim();
        if (trimmedRaw.startsWith("# Netscape") || trimmedRaw.startsWith("# HTTP Cookie File")
            || trimmedRaw.matches("(?s).*\\t(TRUE|FALSE)\\t/[^\\t]*\\t(TRUE|FALSE)\\t\\d+\\t.*")) {
            String normalized = trimmedRaw.startsWith("#") ? (trimmedRaw + "\n") : ("# Netscape HTTP Cookie File\n" + trimmedRaw + "\n");
            try (FileOutputStream fos = new FileOutputStream(cookieFile)) {
                fos.write(normalized.getBytes(StandardCharsets.UTF_8));
                return true;
            } catch (Exception ignored) {
                return false;
            }
        }
        LinkedHashMap<String, String> pairs = new LinkedHashMap<>();
        for (String part : rawCookieHeader.split(";")) {
            String trimmed = part.trim();
            int eq = trimmed.indexOf('=');
            if (eq <= 0) continue;
            String name = trimmed.substring(0, eq).trim();
            String val = trimmed.substring(eq + 1).trim();
            if (name.isEmpty()) continue;
            String lowerName = name.toLowerCase(Locale.ROOT);
            if ("path".equals(lowerName) || "domain".equals(lowerName) || "expires".equals(lowerName)
                || "max-age".equals(lowerName) || "samesite".equals(lowerName) || "priority".equals(lowerName)) {
                continue;
            }
            pairs.put(name, val);
        }
        if (pairs.isEmpty()) return false;

        Set<String> hosts = new LinkedHashSet<>();
        boolean anyHttps = false;
        if (urls != null) {
            for (String uStr : urls) {
                if (uStr == null || uStr.trim().isEmpty()) continue;
                try {
                    URL u = new URL(uStr.trim());
                    String h = u.getHost();
                    if (h != null && !h.isEmpty()) {
                        String lowerH = h.toLowerCase(Locale.ROOT);
                        hosts.add(lowerH);
                        // Also add wildcard parent domain (.instagram.com, .youtube.com, etc.) so yt-dlp sends cookies across www/i/graph subdomains
                        String regDom = getRegistrableDomainOrHost(uStr.trim());
                        if (regDom != null && !regDom.isEmpty() && regDom.contains(".")) {
                            hosts.add("." + regDom.toLowerCase(Locale.ROOT));
                        }
                    }
                    if ("https".equalsIgnoreCase(u.getProtocol())) anyHttps = true;
                } catch (Exception ignored) {
                }
            }
        }
        if (hosts.isEmpty()) return false;

        StringBuilder sb = new StringBuilder("# Netscape HTTP Cookie File\n");
        String secureFlag = anyHttps ? "TRUE" : "FALSE";
        for (String host : hosts) {
            String cleanHost = host.replaceAll("[\\r\\n\\t]", "");
            if (cleanHost.isEmpty()) continue;
            String includeSub = cleanHost.startsWith(".") ? "TRUE" : "FALSE";
            for (Map.Entry<String, String> kv : pairs.entrySet()) {
                String cleanKey = kv.getKey() != null ? kv.getKey().replaceAll("[\\r\\n\\t]", "") : "";
                String cleanVal = kv.getValue() != null ? kv.getValue().replaceAll("[\\r\\n\\t]", "") : "";
                if (cleanKey.isEmpty()) continue;
                sb.append(cleanHost).append('\t')
                  .append(includeSub).append('\t')
                  .append("/\t")
                  .append(secureFlag).append('\t')
                  .append("0\t")
                  .append(cleanKey).append('\t')
                  .append(cleanVal).append('\n');
            }
        }
        try (FileOutputStream fos = new FileOutputStream(cookieFile)) {
            fos.write(sb.toString().getBytes(StandardCharsets.UTF_8));
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    private static String cleanYtDlpErrorMessage(String raw) {
        if (raw == null) return "Bilinmeyen hata";
        String[] lines = raw.split("\\r?\\n");
        List<String> errorLines = new ArrayList<>();
        for (String line : lines) {
            String t = line.trim();
            if (t.isEmpty()) continue;
            if (t.startsWith("Deprecated Feature:") || t.contains("Passing cookies as a header")) continue;
            if (t.contains("ffmpeg-location") && t.contains("does not exist")) continue;
            if (t.startsWith("ERROR:")) {
                errorLines.add(t.substring(6).trim());
            }
        }
        if (!errorLines.isEmpty()) {
            return TextUtils.join(" | ", errorLines);
        }
        String cleaned = raw
            .replaceAll("(?im)^.*Passing cookies as a header.*(?:\\r?\\n)?", "")
            .replaceAll("(?im)^.*Please consider loading cookies.*(?:\\r?\\n)?", "")
            .replaceAll("(?im)^.*ffmpeg-location[^\\r\\n]*does not exist[^\\r\\n]*(?:\\r?\\n)?", "")
            .trim();
        return cleaned.isEmpty() ? raw.trim() : cleaned;
    }

    @PluginMethod
    public void downloadWithYtDlp(PluginCall call) {
        final String url = call.getString("url", "");
        final String mode = call.getString("mode", "video");
        final String quality = call.getString("quality", "720p");
        final boolean rateLimited = Boolean.TRUE.equals(call.getBoolean("rateLimited", false));
        final boolean hlsResume = !Boolean.FALSE.equals(call.getBoolean("hlsResume", true));
        final boolean integrityGuard = !Boolean.FALSE.equals(call.getBoolean("integrityGuard", true));
        final JSObject callExtraHeaders = call.getObject("extraHeaders");
        final Integer fragsObj = call.getInt("concurrentFragments", 4);
        final int concurrentFragments = rateLimited
            ? 1
            : (fragsObj != null ? Math.max(1, Math.min(16, fragsObj)) : 4);
        final String processId = call.getString("processId", "morph-" + System.currentTimeMillis());
        final String referer = call.getString("referer", "");
        final String origin = call.getString("origin", "");
        final String explicitCookie = call.getString("cookie", "");
        final String customUa = call.getString("userAgent", "");
        final String trimStart = call.getString("trimStart", "");
        final String trimEnd = call.getString("trimEnd", "");
        final Object rawSponsorBlock = call.getData() != null ? call.getData().opt("sponsorBlock") : null;
        final String sponsorBlock;
        if (rawSponsorBlock instanceof String) {
            sponsorBlock = ((String) rawSponsorBlock).trim();
        } else if (rawSponsorBlock instanceof Boolean && (Boolean) rawSponsorBlock) {
            sponsorBlock = "sponsor,selfpromo,interaction,intro,outro";
        } else {
            sponsorBlock = "";
        }
        final Object rawSubtitles = call.getData() != null ? call.getData().opt("subtitles") : null;
        final String subtitles;
        if (rawSubtitles instanceof String) {
            subtitles = ((String) rawSubtitles).trim();
        } else if (rawSubtitles instanceof Boolean && (Boolean) rawSubtitles) {
            subtitles = "auto";
        } else {
            subtitles = "";
        }
        final boolean embedChapters = Boolean.TRUE.equals(call.getBoolean("embedChapters", false));
        final boolean embedMetadata = Boolean.TRUE.equals(call.getBoolean("embedMetadata", false));
        // [Roadmap 2.10, 2.13, 3C, 4] Pro yt-dlp params: rate limit, PO token, proxy, H.264, filename template, subfolder, separate .srt, split chapters
        final Integer rateLimitObj = call.getInt("rateLimitKbps", 0);
        final int rateLimitKbps = rateLimitObj != null ? Math.max(0, rateLimitObj) : 0;
        final String poTokenRaw = call.getString("poToken", "");
        final String poToken = poTokenRaw != null ? poTokenRaw.trim().replaceAll("[\\r\\n\\t;\\s]", "") : "";
        final String proxyUrlRaw = call.getString("proxyUrl", "");
        final String proxyUrl = proxyUrlRaw != null ? proxyUrlRaw.trim() : "";
        final boolean forceH264 = Boolean.TRUE.equals(call.getBoolean("forceH264", false));
        final String filenameTemplateRaw = call.getString("filenameTemplate", "");
        final String filenameTemplate = filenameTemplateRaw != null ? filenameTemplateRaw.trim() : "";
        final boolean autoSubFolder = Boolean.TRUE.equals(call.getBoolean("autoSubFolder", false));
        final boolean separateSrt = Boolean.TRUE.equals(call.getBoolean("separateSrt", false));
        final boolean splitChapters = Boolean.TRUE.equals(call.getBoolean("splitChapters", false));

        final String trimmedUrl = url != null ? url.trim() : "";
        final boolean isYtSearchQuery = trimmedUrl.matches("(?i)^ytsearch\\d?:[^\\r\\n\\x00]{2,200}$");
        if (trimmedUrl.isEmpty() || (!trimmedUrl.matches("(?i)^https?://.+") && !isYtSearchQuery) || trimmedUrl.startsWith("-")) {
            call.reject("Geçerli bir http/https bağlantısı girin.");
            return;
        }
        final Context appCtx = getContext() != null ? getContext().getApplicationContext() : null;
        if (appCtx == null) {
            call.reject("Uygulama bağlamı hazır değil.");
            return;
        }

        requestNotificationPermissionIfNeeded();
        activeYtDlpIds.add(processId);
        final AtomicBoolean ytCancelFlag = new AtomicBoolean(false);
        ytDlpCancelFlags.put(processId, ytCancelFlag);
        final String safeProcId = processId.replaceAll("[^a-zA-Z0-9_-]", "");

        executor.execute(() -> {
            File stageDir = new File(appCtx.getCacheDir(), "ytdlp-" + safeProcId);
            File cookieFile = new File(appCtx.getCacheDir(), "ytdlp-cookie-" + safeProcId + ".txt");
            if (!stageDir.exists()) stageDir.mkdirs();
            PowerManager.WakeLock wakeLock = acquireWakeLockSafe(appCtx, "ytdlp");
            WifiManager.WifiLock wifiLock = acquireWifiLockSafe(appCtx, "ytdlp");
            startDownloadServiceSafe(appCtx, "yt-dlp indiriliyor");

            try {
                ensureYtDlpReady(appCtx);

                final String effRef = (referer != null && !referer.trim().isEmpty()) ? referer.trim() : "";
                final String effOrigin = (origin != null && !origin.trim().isEmpty())
                    ? sanitizeHeaderValue(origin, 512)
                    : deriveCrossOriginHeader(trimmedUrl, effRef);
                final JSObject ytdlpExtraHdr = call.getObject("extraHeaders");
                try {
                    String ck = (explicitCookie != null && !explicitCookie.trim().isEmpty())
                        ? explicitCookie.trim()
                        : getMergedCookieForUrl(trimmedUrl, effRef);
                    if (ck != null && !ck.isEmpty()) {
                        writeNetscapeCookiesFile(cookieFile, ck, trimmedUrl, effRef);
                    }
                } catch (Exception ignored) {
                }
                final String lowerTrimmedUrl = trimmedUrl.toLowerCase(Locale.ROOT);
                final boolean isYouTubeUrl =
                    lowerTrimmedUrl.contains("youtube.com") ||
                    lowerTrimmedUrl.contains("youtu.be");
                final boolean isInstagramUrl =
                    lowerTrimmedUrl.contains("instagram.com") ||
                    lowerTrimmedUrl.contains("instagr.am");
                final double ytTrimStartSec = parseTrimSeconds(trimStart);
                final double ytTrimEndSec = parseTrimSeconds(trimEnd);
                final boolean isYtOpenEndedTrim = ytTrimStartSec > 0.0 && ytTrimEndSec <= 0.0;
                final boolean hasYtTrimRange =
                    !"thumbnail".equalsIgnoreCase(mode) &&
                    !"file".equalsIgnoreCase(mode) &&
                    ((ytTrimStartSec >= 0.0 && ytTrimEndSec > ytTrimStartSec + 0.1) || isYtOpenEndedTrim);
                final double ytTrimDurSec =
                    (hasYtTrimRange && !isYtOpenEndedTrim) ? (ytTrimEndSec - ytTrimStartSec) : 0.0;
                boolean usedYtDlpSectionOption = false;

                final File resolvedFfmpegDir;
                File ffDirTmp = null;
                try {
                    File ffBin = ensureNativeFfmpegReady(appCtx);
                    if (ffBin != null && ffBin.getParentFile() != null) {
                        ffDirTmp = ffBin.getParentFile();
                    }
                } catch (Throwable ignored) {}
                resolvedFfmpegDir = ffDirTmp;

                final int requestedHeight = (!"audio".equalsIgnoreCase(mode) && !"thumbnail".equalsIgnoreCase(mode))
                    ? parseQualityHeight(quality)
                    : 0;

                // Helper builder so we can retry without --download-sections if YouTube rejects remote ffmpeg seek
                final java.util.function.Function<Boolean, YoutubeDLRequest> buildYtReq = (Boolean withSection) -> {
                    YoutubeDLRequest r = new YoutubeDLRequest(trimmedUrl);
                    r.addOption("--no-playlist");
                    r.addOption("--no-mtime");
                    r.addOption("--windows-filenames");
                    r.addOption("--concurrent-fragments", concurrentFragments);
                    r.addOption("--retries", "10");
                    r.addOption("--fragment-retries", "10");
                    r.addOption("--retry-sleep", "http:exp=1:15");
                    r.addOption("--retry-sleep", "fragment:exp=1:15");
                    if (resolvedFfmpegDir != null) {
                        r.addOption("--ffmpeg-location", resolvedFfmpegDir.getAbsolutePath());
                    }
                    if (rateLimited) {
                        r.addOption("--sleep-requests", "1");
                    }
                    // [Roadmap 2.10] Bandwidth rate limit (--limit-rate)
                    if (rateLimitKbps > 0) {
                        r.addOption("--limit-rate", rateLimitKbps + "K");
                    }
                    // [Roadmap 4] Optional HTTP/SOCKS5 proxy
                    if (!proxyUrl.isEmpty() && proxyUrl.matches("(?i)^(?:https?|socks4|socks5h?)://.+")) {
                        r.addOption("--proxy", proxyUrl);
                    }
                    if (!effRef.isEmpty()) {
                        r.addOption("--referer", effRef);
                    }
                    if (!effOrigin.isEmpty()) {
                        r.addOption("--add-header", "Origin:" + effOrigin);
                    }
                    if (ytdlpExtraHdr != null) {
                        Iterator<String> hk2 = ytdlpExtraHdr.keys();
                        while (hk2.hasNext()) {
                            String key = hk2.next();
                            String val = ytdlpExtraHdr.getString(key, "");
                            if (key != null && !key.trim().isEmpty() && val != null && !val.trim().isEmpty()) {
                                r.addOption("--add-header", sanitizeHeaderValue(key, 128) + ":" + sanitizeHeaderValue(val, 2048));
                            }
                        }
                    }
                    if (cookieFile.exists() && cookieFile.length() > 0L) {
                        r.addOption("--cookies", cookieFile.getAbsolutePath());
                    }
                    // [Roadmap 2.13] YouTube PO Token support alongside player_client
                    if (isYouTubeUrl) {
                        if (!poToken.isEmpty()) {
                            r.addOption("--extractor-args", "youtube:player_client=web,android_vr,android,tv;po_token=web+" + poToken);
                        } else {
                            r.addOption("--extractor-args", "youtube:player_client=android_vr,android,tv,web");
                        }
                        r.addOption("-S", forceH264 ? "vcodec:h264,ext:mp4:m4a,lang:orig,+tbr" : "lang:orig,+tbr");
                    } else if (forceH264) {
                        r.addOption("-S", "vcodec:h264,ext:mp4:m4a");
                    }
                    if (customUa != null && !customUa.trim().isEmpty()) {
                        r.addOption("--user-agent", customUa.trim());
                    } else if (!isYouTubeUrl && !isInstagramUrl) {
                        r.addOption("--user-agent", USER_AGENT);
                    }
                    if (withSection && hasYtTrimRange) {
                        String sectionEnd = isYtOpenEndedTrim ? "inf" : formatTrimTimestamp(ytTrimEndSec);
                        r.addOption(
                            "--download-sections",
                            "*" + formatTrimTimestamp(ytTrimStartSec) + "-" + sectionEnd
                        );
                    }
                    if (sponsorBlock != null && !sponsorBlock.trim().isEmpty()) {
                        String sbClean = sponsorBlock.trim().replaceAll("[^a-zA-Z0-9_,\\-]", "");
                        if (!sbClean.isEmpty()) {
                            r.addOption("--sponsorblock-remove", sbClean);
                        }
                    }
                    final boolean hasSubtitlesOpt = subtitles != null && !subtitles.trim().isEmpty() && !"off".equalsIgnoreCase(subtitles.trim());
                    if (hasSubtitlesOpt) {
                        String subLang = "auto".equalsIgnoreCase(subtitles.trim()) ? "tr,en" : subtitles.trim().replaceAll("[^a-zA-Z0-9_,\\-]", "");
                        r.addOption("--write-subs");
                        r.addOption("--write-auto-subs");
                        if (!subLang.isEmpty()) r.addOption("--sub-langs", subLang);
                        if (separateSrt) {
                            // [Roadmap 3C] Separate .srt download alongside media
                            if (resolvedFfmpegDir != null) {
                                r.addOption("--convert-subs", "srt");
                            }
                        } else {
                            r.addOption("--embed-subs");
                        }
                    }
                    if (embedMetadata) {
                        // [Roadmap 1.7] Embed cover art thumbnail + ID3/container metadata
                        r.addOption("--embed-metadata");
                        if (resolvedFfmpegDir != null) {
                            r.addOption("--embed-thumbnail");
                            r.addOption("--convert-thumbnails", "jpg");
                        }
                    }
                    if (embedChapters) {
                        r.addOption("--embed-chapters");
                    }
                    // [Roadmap 3C] Split chapters into separate files when requested
                    if (splitChapters && resolvedFfmpegDir != null && !"thumbnail".equalsIgnoreCase(mode)) {
                        r.addOption("--split-chapters");
                    }
                    // [Roadmap 3A] Custom output filename template (sanitized inside stageDir)
                    String outTmpl = "%(title).80B.%(ext)s";
                    if (!filenameTemplate.isEmpty()) {
                        String cleanTmpl = filenameTemplate
                            .replace("\\", "_")
                            .replace("/", "_")
                            .replace("..", "_")
                            .trim();
                        if (!cleanTmpl.isEmpty() && cleanTmpl.length() <= 140) {
                            outTmpl = cleanTmpl.contains("%(ext)s") ? cleanTmpl : (cleanTmpl + ".%(ext)s");
                        }
                    }
                    r.addOption("-o", new File(stageDir, outTmpl).getAbsolutePath());

                    // [Roadmap 1.6] Honor requested audio format & bitrate in yt-dlp
                    if ("audio".equalsIgnoreCase(mode)) {
                        String qLower = quality != null ? quality.trim().toLowerCase(Locale.ROOT) : "";
                        String audioFmt = "m4a";
                        String audioBitrate = "256K";
                        if (qLower.contains("mp3")) {
                            audioFmt = "mp3";
                            audioBitrate = qLower.contains("192") ? "192K" : (qLower.contains("128") ? "128K" : "320K");
                        } else if (qLower.contains("opus")) {
                            audioFmt = "opus";
                            audioBitrate = qLower.contains("128") ? "128K" : "160K";
                        } else if (qLower.contains("m4a") || qLower.contains("aac")) {
                            audioFmt = "m4a";
                            audioBitrate = qLower.contains("128") ? "128K" : (qLower.contains("192") ? "192K" : "256K");
                        }
                        if (resolvedFfmpegDir != null) {
                            r.addOption("-f", "bestaudio/best");
                            r.addOption("-x");
                            r.addOption("--audio-format", audioFmt);
                            r.addOption("--audio-quality", audioBitrate);
                        } else if ("opus".equals(audioFmt)) {
                            r.addOption("-f", "bestaudio[acodec*=opus]/bestaudio[ext=webm]/bestaudio/best");
                        } else {
                            r.addOption("-f", "bestaudio[ext=m4a]/bestaudio/best");
                        }
                    } else if ("thumbnail".equalsIgnoreCase(mode)) {
                        r.addOption("--write-thumbnail");
                        r.addOption("--skip-download");
                    } else {
                        int h = requestedHeight;
                        boolean allowAv1 = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && !forceH264;
                        // [Roadmap 1.7] Let yt-dlp merge video+audio via FFmpeg when Pro tracks (subs/chapters/metadata/SponsorBlock/split) are active so MediaMuxer never strips them
                        boolean hasProTrackFlags = embedMetadata
                            || embedChapters
                            || hasSubtitlesOpt
                            || (sponsorBlock != null && !sponsorBlock.trim().isEmpty())
                            || splitChapters;
                        boolean preferFfmpegMerge = resolvedFfmpegDir != null && (hasProTrackFlags || (withSection && hasYtTrimRange));
                        if (preferFfmpegMerge) {
                            String hCap = h > 0 ? "[height<=" + h + "]" : "";
                            String mergedFmt;
                            if (forceH264) {
                                mergedFmt = "bestvideo" + hCap + "[vcodec^=avc1]+bestaudio[ext=m4a]/bestvideo" + hCap + "[ext=mp4]+bestaudio[ext=m4a]/bestvideo" + hCap + "+bestaudio/best" + hCap + "/best";
                            } else if (h == 0 || h > 1080) {
                                String uhdCap = h > 0 ? "[height>1080][height<=" + h + "]" : "[height>1080]";
                                mergedFmt = allowAv1
                                    ? "bestvideo" + uhdCap + "[vcodec!^=av01]+bestaudio/bestvideo" + uhdCap + "+bestaudio/bestvideo" + hCap + "[ext=mp4][vcodec!^=av01]+bestaudio[ext=m4a]/bestvideo" + hCap + "+bestaudio/best" + hCap + "[ext=mp4]/best" + hCap + "/best"
                                    : "bestvideo" + uhdCap + "[vcodec!^=av01]+bestaudio/bestvideo" + hCap + "[ext=mp4][vcodec!^=av01]+bestaudio[ext=m4a]/bestvideo" + hCap + "[vcodec!^=av01]+bestaudio/best" + hCap + "[ext=mp4]/best" + hCap + "/best";
                            } else {
                                mergedFmt = allowAv1
                                    ? "bestvideo" + hCap + "[ext=mp4][vcodec!^=av01]+bestaudio[ext=m4a]/bestvideo" + hCap + "+bestaudio/best" + hCap + "[ext=mp4]/best" + hCap + "/best"
                                    : "bestvideo" + hCap + "[ext=mp4][vcodec!^=av01]+bestaudio[ext=m4a]/best" + hCap + "[ext=mp4]/best" + hCap + "/best";
                            }
                            r.addOption("-f", mergedFmt);
                            r.addOption("--merge-output-format", "mp4");
                        } else if (forceH264) {
                            String hCap = h > 0 ? "[height<=" + h + "]" : "";
                            r.addOption(
                                "-f",
                                "bestvideo" + hCap + "[vcodec^=avc1][ext=mp4]/best" + hCap + "[vcodec^=avc1][ext=mp4]/bestvideo" + hCap + "[ext=mp4][vcodec!^=av01]/best" + hCap + "[ext=mp4]/best"
                            );
                        } else if (h == 0) {
                            String fmtSelector = allowAv1
                                ? "bestvideo[height>1080][vcodec!^=av01]/bestvideo[height>1080]/bestvideo[ext=mp4][vcodec!^=av01]/bestvideo[ext=webm]/bestvideo[ext=mp4]/bestvideo/best[ext=mp4]/best"
                                : "bestvideo[height>1080][vcodec!^=av01]/bestvideo[ext=mp4][vcodec!^=av01]/bestvideo[ext=webm][vcodec!^=av01]/best[ext=mp4]/best";
                            r.addOption("-f", fmtSelector);
                        } else if (h > 1080) {
                            String fmtSelector = allowAv1
                                ? "bestvideo[height>1080][height<=" + h + "][vcodec!^=av01]/bestvideo[height>1080][height<=" + h + "]/bestvideo[height<=" + h + "][ext=mp4][vcodec!^=av01]/bestvideo[height<=" + h + "][ext=webm]/bestvideo[height<=" + h + "][ext=mp4]/bestvideo[height<=" + h + "]/best[height<=" + h + "][ext=mp4]/best[height<=" + h + "]/best"
                                : "bestvideo[height>1080][height<=" + h + "][vcodec!^=av01]/bestvideo[height<=" + h + "][ext=mp4][vcodec!^=av01]/bestvideo[height<=" + h + "][ext=webm][vcodec!^=av01]/best[height<=" + h + "][ext=mp4]/best[height<=" + h + "]/best";
                            r.addOption("-f", fmtSelector);
                        } else if (h > 720) {
                            String fmtSelector = allowAv1
                                ? "bestvideo[height<=" + h + "][ext=mp4][vcodec!^=av01]/bestvideo[height<=" + h + "][ext=webm]/bestvideo[height<=" + h + "][ext=mp4]/bestvideo[height<=" + h + "]/best[height<=" + h + "][ext=mp4]/best[height<=" + h + "]/best"
                                : "bestvideo[height<=" + h + "][ext=mp4][vcodec!^=av01]/bestvideo[height<=" + h + "][ext=webm][vcodec!^=av01]/best[height<=" + h + "][ext=mp4]/best[height<=" + h + "]/best";
                            r.addOption("-f", fmtSelector);
                        } else {
                            r.addOption(
                                "-f",
                                "best[height<=" + h + "][vcodec!=none][acodec!=none][ext=mp4]/best[height<=" + h + "][vcodec!=none][acodec!=none]/bestvideo[height<=" + h + "][ext=mp4][vcodec!^=av01]/best[height<=" + h + "][ext=mp4]/best[ext=mp4]/best"
                            );
                        }
                    }
                    return r;
                };

                final boolean hasYtSponsorBlock = sponsorBlock != null && !sponsorBlock.trim().isEmpty();
                final boolean canUseYtDlpSectionOption =
                    hasYtTrimRange && !hasYtSponsorBlock && resolvedFfmpegDir != null;
                YoutubeDLResponse response = null;
                File produced = null;
                if (canUseYtDlpSectionOption) {
                    usedYtDlpSectionOption = true;
                    try {
                        YoutubeDLRequest trimReq = buildYtReq.apply(true);
                        response = YoutubeDL.getInstance().execute(
                            trimReq,
                            processId,
                            false,
                            (Float progress, Long etaInSeconds, String line) -> {
                                JSObject ev = new JSObject();
                                ev.put("processId", processId);
                                ev.put("progress", progress != null ? progress : 0f);
                                ev.put("etaSec", etaInSeconds != null ? etaInSeconds : 0L);
                                ev.put("line", line != null ? line : "");
                                notifyListeners("ytdlpProgress", ev);
                                if (progress != null && progress >= 0f) {
                                    updateDownloadServiceProgressSafe(appCtx, "yt-dlp kesit indiriliyor", Math.round(progress));
                                }
                                return Unit.INSTANCE;
                            }
                        );
                        produced = findLargestOutputFile(stageDir);
                    } catch (YoutubeDL.CanceledException ce) {
                        throw ce;
                    } catch (Exception trimErr) {
                        if (ytCancelFlag.get()) throw new YoutubeDL.CanceledException();
                        // Remote --download-sections failed (common on YouTube SABR/android_vr); clean stageDir & retry full + local FFmpeg trim
                        usedYtDlpSectionOption = false;
                        produced = null;
                        File[] stale = stageDir.listFiles();
                        if (stale != null) {
                            for (File sf : stale) {
                                try { sf.delete(); } catch (Throwable ignored) {}
                            }
                        }
                    }
                }

                if (produced == null || !produced.exists() || produced.length() <= 0) {
                    usedYtDlpSectionOption = false;
                    YoutubeDLRequest fullReq = buildYtReq.apply(false);
                    response = YoutubeDL.getInstance().execute(
                        fullReq,
                        processId,
                        false,
                        (Float progress, Long etaInSeconds, String line) -> {
                            JSObject ev = new JSObject();
                            ev.put("processId", processId);
                            ev.put("progress", progress != null ? progress : 0f);
                            ev.put("etaSec", etaInSeconds != null ? etaInSeconds : 0L);
                            ev.put("line", line != null ? line : "");
                            notifyListeners("ytdlpProgress", ev);
                            if (progress != null && progress >= 0f) {
                                updateDownloadServiceProgressSafe(appCtx, "yt-dlp indiriliyor", Math.round(progress));
                            }
                            return Unit.INSTANCE;
                        }
                    );
                    produced = findLargestOutputFile(stageDir);
                }

                if (produced == null || !produced.exists() || produced.length() <= 0) {
                    throw new IOException(
                        "yt-dlp çıktı dosyası oluşturmadı (kod " + (response != null ? response.getExitCode() : -1) + ")."
                    );
                }
                String lowerOutName = produced.getName().toLowerCase(Locale.ROOT);
                if (!"file".equalsIgnoreCase(mode) &&
                    (lowerOutName.endsWith(".txt") || lowerOutName.endsWith(".html") || lowerOutName.endsWith(".htm") || lowerOutName.endsWith(".part"))) {
                    throw new IOException("yt-dlp geçerli bir medya dosyası üretmedi (" + produced.getName() + ").");
                }

                // If video mode yielded a video-only or audio-only file (e.g. DASH 1080p/1440p/4K),
                // resolve matching companion track via yt-dlp --get-url and mux natively with Android MediaMuxer!
                if (!"audio".equalsIgnoreCase(mode) && !"thumbnail".equalsIgnoreCase(mode)) {
                    boolean hasV = mediaHasVideoTrack(produced);
                    boolean hasA = mediaHasAudioTrack(produced);
                    if ((hasV && !hasA) || (!hasV && hasA)) {
                        try {
                            if (ytCancelFlag.get()) {
                                throw new YoutubeDL.CanceledException();
                            }
                            int h = requestedHeight;
                            boolean isWebmProduced = produced.getName().toLowerCase(Locale.ROOT).endsWith(".webm");
                            YoutubeDLRequest pairReq = new YoutubeDLRequest(trimmedUrl);
                            pairReq.addOption("--no-playlist");
                            pairReq.addOption("--get-url");
                            if (!effRef.isEmpty()) {
                                pairReq.addOption("--referer", effRef);
                            }
                            if (!effOrigin.isEmpty()) {
                                pairReq.addOption("--add-header", "Origin:" + effOrigin);
                            }
                            if (ytdlpExtraHdr != null) {
                                Iterator<String> hk = ytdlpExtraHdr.keys();
                                while (hk.hasNext()) {
                                    String key = hk.next();
                                    String val = ytdlpExtraHdr.getString(key, "");
                                    if (key != null && !key.trim().isEmpty() && val != null && !val.trim().isEmpty()) {
                                        pairReq.addOption("--add-header", sanitizeHeaderValue(key, 128) + ":" + sanitizeHeaderValue(val, 2048));
                                    }
                                }
                            }
                            if (cookieFile.exists() && cookieFile.length() > 0L) {
                                pairReq.addOption("--cookies", cookieFile.getAbsolutePath());
                            }
                            if (isYouTubeUrl) {
                                pairReq.addOption("--extractor-args", "youtube:player_client=android_vr,android,tv,web");
                            }
                            if (customUa != null && !customUa.trim().isEmpty()) {
                                pairReq.addOption("--user-agent", customUa.trim());
                            } else if (!isYouTubeUrl && !isInstagramUrl) {
                                pairReq.addOption("--user-agent", USER_AGENT);
                            }
                            if (hasV && !hasA) {
                                pairReq.addOption(
                                    "-f",
                                    isWebmProduced
                                        ? "bestaudio[ext=webm]/bestaudio[acodec*=opus]/bestaudio"
                                        : "bestaudio[ext=m4a]/bestaudio"
                                );
                            } else {
                                boolean allowAv1Pair = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q;
                                String vf;
                                if (h == 0) {
                                    vf = allowAv1Pair
                                        ? "bestvideo[height>1080][vcodec!^=av01]/bestvideo[height>1080]/bestvideo[ext=mp4][vcodec!^=av01]/bestvideo"
                                        : "bestvideo[height>1080][vcodec!^=av01]/bestvideo[ext=mp4][vcodec!^=av01]/bestvideo[vcodec!^=av01]/bestvideo";
                                } else if (h > 1080) {
                                    vf = allowAv1Pair
                                        ? "bestvideo[height>1080][height<=" + h + "][vcodec!^=av01]/bestvideo[height>1080][height<=" + h + "]/bestvideo[height<=" + h + "][ext=mp4][vcodec!^=av01]/bestvideo[ext=mp4][vcodec!^=av01]/bestvideo[height<=" + h + "]"
                                        : "bestvideo[height>1080][height<=" + h + "][vcodec!^=av01]/bestvideo[height<=" + h + "][ext=mp4][vcodec!^=av01]/bestvideo[ext=mp4][vcodec!^=av01]/bestvideo[height<=" + h + "][vcodec!^=av01]/bestvideo[height<=" + h + "]";
                                } else {
                                    vf = "bestvideo[height<=" + h + "][ext=mp4][vcodec!^=av01]/bestvideo[ext=mp4][vcodec!^=av01]/bestvideo[height<=" + h + "]";
                                }
                                pairReq.addOption("-f", vf);
                            }
                            YoutubeDLResponse pairRes = YoutubeDL.getInstance().execute(pairReq, processId + "-pair", null);
                            String companionUrl = "";
                            if (pairRes != null && pairRes.getOut() != null) {
                                for (String ln : pairRes.getOut().split("\\r?\\n")) {
                                    String t = ln.trim();
                                    if (t.startsWith("http://") || t.startsWith("https://")) {
                                        companionUrl = t;
                                        break;
                                    }
                                }
                            }
                            if (!companionUrl.isEmpty()) {
                                if (ytCancelFlag.get()) {
                                    throw new YoutubeDL.CanceledException();
                                }
                                File companionFile = new File(
                                    stageDir,
                                    hasV
                                        ? (isWebmProduced ? "ytdlp_companion.webm" : "ytdlp_companion.m4a")
                                        : "ytdlp_companion.mp4"
                                );
                                final String compLabel = hasV ? "Ses kanalı indiriliyor" : "Video kanalı indiriliyor";
                                final long[] lastCompEmitMs = new long[]{0L};
                                JSObject compStartEv = new JSObject();
                                compStartEv.put("processId", processId);
                                compStartEv.put("progress", 78f);
                                compStartEv.put("etaSec", 0L);
                                compStartEv.put("line", compLabel + "…");
                                notifyListeners("ytdlpProgress", compStartEv);
                                updateDownloadServiceProgressSafe(appCtx, compLabel, 78);
                                downloadStreamRangeChunked(companionUrl, companionFile, ytCancelFlag, (dl, tot) -> {
                                    long nowMs = android.os.SystemClock.uptimeMillis();
                                    if (nowMs - lastCompEmitMs[0] < 180L && (tot <= 0L || dl < tot)) return;
                                    lastCompEmitMs[0] = nowMs;
                                    float frac = tot > 0L ? Math.max(0f, Math.min(1f, (float) dl / (float) tot)) : 0.5f;
                                    float overallPct = 78f + frac * 10f;
                                    int subPct = Math.min(100, Math.max(1, Math.round(frac * 100f)));
                                    JSObject cev = new JSObject();
                                    cev.put("processId", processId);
                                    cev.put("progress", overallPct);
                                    cev.put("etaSec", 0L);
                                    cev.put("line", compLabel + " (%" + subPct + ")…");
                                    notifyListeners("ytdlpProgress", cev);
                                    updateDownloadServiceProgressSafe(appCtx, compLabel, Math.round(overallPct));
                                });
                                if (companionFile.exists() && companionFile.length() > 0) {
                                    File effectiveCompanion = companionFile;
                                    // If primary track was already trimmed via --download-sections, match companion duration cleanly before muxing
                                    if (usedYtDlpSectionOption && hasYtTrimRange) {
                                        File trimmedComp = new File(
                                            stageDir,
                                            hasV
                                                ? (isWebmProduced ? "ytdlp_companion_clip.webm" : "ytdlp_companion_clip.m4a")
                                                : "ytdlp_companion_clip.mp4"
                                        );
                                        int primaryClipDur = probeMediaFileMeta(produced)[2];
                                        double effCompDur;
                                        if (isYtOpenEndedTrim) {
                                            int compDur = probeMediaFileMeta(companionFile)[2];
                                            effCompDur = primaryClipDur > 0
                                                ? (double) primaryClipDur
                                                : (compDur > ytTrimStartSec ? (compDur - ytTrimStartSec) : 0.0);
                                        } else {
                                            effCompDur = primaryClipDur > 0
                                                ? Math.min(ytTrimDurSec + 2.5, Math.max(ytTrimDurSec, (double) primaryClipDur))
                                                : ytTrimDurSec;
                                        }
                                        if (effCompDur > 0.1 && trimLocalMediaWithNativeFfmpeg(
                                            appCtx,
                                            stageDir,
                                            companionFile,
                                            trimmedComp,
                                            ytTrimStartSec,
                                            effCompDur,
                                            hasV,
                                            ytCancelFlag
                                        )) {
                                            effectiveCompanion = trimmedComp;
                                        } else {
                                            throw new IOException("Eşlik eden ses/video izi kesit aralığına kırpılamadı.");
                                        }
                                    }
                                    String muxBase = produced.getName().replaceAll("\\.[a-zA-Z0-9]{2,5}$", "");
                                    File muxOut = new File(
                                        stageDir,
                                        muxBase + (isWebmProduced ? "-muxed.webm" : "-muxed.mp4")
                                    );
                                    File vSrc = hasV ? produced : effectiveCompanion;
                                    File aSrc = hasV ? effectiveCompanion : produced;
                                    final long[] lastMuxEmitMs = new long[]{0L};
                                    muxMediaVideoAndAudioWithFfmpegFallback(
                                        appCtx,
                                        stageDir,
                                        vSrc,
                                        aSrc,
                                        muxOut,
                                        ytCancelFlag,
                                        (frac, stage) -> {
                                            long nowMs = android.os.SystemClock.uptimeMillis();
                                            float clampedFrac = Math.max(0f, Math.min(1f, frac));
                                            if (nowMs - lastMuxEmitMs[0] < 160L && clampedFrac < 0.99f && clampedFrac > 0.03f) return;
                                            lastMuxEmitMs[0] = nowMs;
                                            float overallPct = 88f + clampedFrac * 9f;
                                            String stageText = (stage != null && !stage.isEmpty())
                                                ? stage
                                                : "Video ve ses birleştiriliyor…";
                                            JSObject mev = new JSObject();
                                            mev.put("processId", processId);
                                            mev.put("progress", overallPct);
                                            mev.put("etaSec", 0L);
                                            mev.put("line", stageText);
                                            notifyListeners("ytdlpProgress", mev);
                                            updateDownloadServiceProgressSafe(appCtx, stageText, Math.round(overallPct));
                                        },
                                        isWebmProduced
                                    );
                                    produced = muxOut;
                                } else {
                                    throw new IOException("Eşlik eden ses/video izi indirilemedi (sessiz video engellendi).");
                                }
                            } else if (hasV && !hasA) {
                                throw new IOException("Video için ses izi bulunamadı (sessiz video engellendi).");
                            }
                        } catch (YoutubeDL.CanceledException ce) {
                            throw ce;
                        } catch (InterruptedException ie) {
                            throw new YoutubeDL.CanceledException();
                        } catch (IOException ioe) {
                            if (ytCancelFlag.get()) {
                                throw new YoutubeDL.CanceledException();
                            }
                            throw ioe;
                        } catch (Exception muxFailure) {
                            if (ytCancelFlag.get()) {
                                throw new YoutubeDL.CanceledException();
                            }
                            throw new IOException(
                                "Video ve ses birleştirme başarısız oldu (sessiz video kaydedilmedi): " + muxFailure.getMessage(),
                                muxFailure
                            );
                        }
                    }
                }

                // If trim was requested and we downloaded full (fallback, SponsorBlock combo, or no FFmpeg binary),
                // clamp to actual media duration and trim locally now (FFmpeg -> Android MediaExtractor fallback).
                if (hasYtTrimRange && !usedYtDlpSectionOption) {
                    if (ytCancelFlag.get()) throw new YoutubeDL.CanceledException();
                    int producedDurSec = probeMediaFileMeta(produced)[2];
                    double effLocalEndSec;
                    if (isYtOpenEndedTrim) {
                        effLocalEndSec = producedDurSec > 0 ? (double) producedDurSec : -1.0;
                    } else {
                        effLocalEndSec = producedDurSec > 0
                            ? Math.min(ytTrimEndSec, (double) producedDurSec)
                            : ytTrimEndSec;
                    }
                    boolean isFullSpanLocal =
                        ytTrimStartSec <= 0.1 && producedDurSec > 0 && effLocalEndSec >= (producedDurSec - 0.5);
                    if (!isFullSpanLocal) {
                        if (effLocalEndSec <= ytTrimStartSec + 0.1) {
                            throw new IOException("Kesit başlangıcı indirilen medya süresini aşıyor.");
                        }
                        String pName = produced.getName();
                        int dotIdx = pName.lastIndexOf('.');
                        String clipOutName = dotIdx > 0
                            ? pName.substring(0, dotIdx) + "-clip" + pName.substring(dotIdx)
                            : pName + "-clip.mp4";
                        File trimmedOut = new File(stageDir, clipOutName);
                        if (!trimLocalMediaWithNativeFfmpeg(
                            appCtx,
                            stageDir,
                            produced,
                            trimmedOut,
                            ytTrimStartSec,
                            effLocalEndSec - ytTrimStartSec,
                            "audio".equalsIgnoreCase(mode),
                            ytCancelFlag
                        )) {
                            throw new IOException("Kesit yerel FFmpeg/MediaExtractor ile kırpılamadı.");
                        }
                        produced = trimmedOut;
                    }
                }

                JSObject verifyEv = new JSObject();
                verifyEv.put("processId", processId);
                verifyEv.put("progress", 98f);
                verifyEv.put("etaSec", 0L);
                verifyEv.put("line", "Dosya doğrulanıyor…");
                notifyListeners("ytdlpProgress", verifyEv);
                updateDownloadServiceProgressSafe(appCtx, "Dosya doğrulanıyor…", 98);
                if (integrityGuard && !"file".equalsIgnoreCase(mode)) {
                    verifyDownloadedMediaIntegrity(produced);
                }

                File docsMorph = getPublicMorphSubDir(appCtx, autoSubFolder ? resolveSubFolderForMode(mode, produced.getName()) : "");
                String cleanName = sanitizeFileName(produced.getName());
                File finalDest = uniqueDestinationFile(docsMorph, cleanName);

                JSObject saveEv = new JSObject();
                saveEv.put("processId", processId);
                saveEv.put("progress", 99f);
                saveEv.put("etaSec", 0L);
                saveEv.put("line", "Kaydediliyor…");
                notifyListeners("ytdlpProgress", saveEv);
                updateDownloadServiceProgressSafe(appCtx, "Kaydediliyor…", 99);

                moveOrCopyFile(produced, finalDest);
                String mime = guessMimeFromFile(finalDest.getName());
                scanFileInMediaStore(appCtx, finalDest, mime);

                // [Roadmap 3C] Move sidecar .srt/.vtt subtitle files or split-chapter files alongside main output
                JSArray extraSavedFiles = new JSArray();
                if (separateSrt || splitChapters) {
                    File[] stageFiles = stageDir.listFiles();
                    if (stageFiles != null) {
                        for (File sf : stageFiles) {
                            if (sf == null || !sf.isFile() || sf.length() <= 0L) continue;
                            if (sf.getAbsolutePath().equals(produced.getAbsolutePath())) continue;
                            String sn = sf.getName().toLowerCase(Locale.ROOT);
                            boolean isSubSidecar = separateSrt && (sn.endsWith(".srt") || sn.endsWith(".vtt"));
                            boolean isChapterPart = splitChapters && !sn.endsWith(".part") && !sn.endsWith(".ytdl")
                                && !sn.endsWith(".jpg") && !sn.endsWith(".webp") && !sn.endsWith(".png")
                                && !sn.startsWith("ytdlp_companion");
                            if (isSubSidecar || isChapterPart) {
                                try {
                                    File extraDest = uniqueDestinationFile(docsMorph, sanitizeFileName(sf.getName()));
                                    moveOrCopyFile(sf, extraDest);
                                    String extraMime = guessMimeFromFile(extraDest.getName());
                                    scanFileInMediaStore(appCtx, extraDest, extraMime);
                                    JSObject eo = new JSObject();
                                    eo.put("fileName", extraDest.getName());
                                    eo.put("filePath", extraDest.getAbsolutePath());
                                    eo.put("uri", Uri.fromFile(extraDest).toString());
                                    eo.put("size", extraDest.length());
                                    eo.put("mimeType", extraMime);
                                    extraSavedFiles.put(eo);
                                } catch (Throwable ignored) {
                                }
                            }
                        }
                    }
                }

                notifyDownloadCompleteSafe(appCtx, finalDest.getName(), finalDest.getAbsolutePath(), mime);
                String ver = YoutubeDL.getInstance().version(appCtx);

                int[] probedMeta = probeMediaFileMeta(finalDest);
                int actualW = probedMeta[0];
                int actualH = probedMeta[1];
                int probedDurSec = probedMeta[2];

                JSObject ret = new JSObject();
                ret.put("filePath", finalDest.getAbsolutePath());
                ret.put("fileName", finalDest.getName());
                ret.put("mimeType", mime);
                ret.put("size", finalDest.length());
                ret.put("uri", Uri.fromFile(finalDest).toString());
                ret.put("ytdlpVersion", ver != null && !ver.isEmpty() ? ver : "bundled-0.18.1");
                if (extraSavedFiles.length() > 0) ret.put("extraFiles", extraSavedFiles);
                if (actualW > 0) ret.put("actualWidth", actualW);
                if (actualH > 0) {
                    ret.put("actualHeight", actualH);
                    ret.put("resolution", actualH + "p");
                }
                if (requestedHeight > 0) ret.put("requestedHeight", requestedHeight);
                if (probedDurSec > 0) ret.put("durationSec", probedDurSec);
                call.resolve(ret);
            } catch (YoutubeDL.CanceledException ce) {
                call.reject("Cancelled", ce);
            } catch (Exception e) {
                call.reject("yt-dlp indirme hatası: " + cleanYtDlpErrorMessage(e.getMessage()), e);
            } finally {
                activeYtDlpIds.remove(processId);
                ytDlpCancelFlags.remove(processId);
                abortProcessResources(processId);
                releaseWifiLockSafe(wifiLock);
                releaseWakeLockSafe(wakeLock);
                stopDownloadServiceSafe(appCtx);
                if (cookieFile.exists()) {
                    try {
                        cookieFile.delete();
                    } catch (Throwable ignored) {
                    }
                }
                deleteDirRecursive(stageDir);
            }
        });
    }

    @PluginMethod
    public void cancelYtDlp(PluginCall call) {
        final String processId = call.getString("processId", "");
        boolean cancelled = false;
        if (processId != null && !processId.isEmpty()) {
            AtomicBoolean flag = ytDlpCancelFlags.get(processId);
            if (flag != null) {
                flag.set(true);
                cancelled = true;
            }
            try {
                if (YoutubeDL.getInstance().destroyProcessById(processId)) {
                    cancelled = true;
                }
            } catch (Exception ignored) {}
            try {
                if (YoutubeDL.getInstance().destroyProcessById(processId + "-pair")) {
                    cancelled = true;
                }
            } catch (Exception ignored) {}
            abortProcessResources(processId);
        }
        JSObject ret = new JSObject();
        ret.put("cancelled", cancelled);
        call.resolve(ret);
    }

    private static File getApkUpdateDir(Context appCtx) {
        File extDownloads = appCtx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        File dir = extDownloads != null
            ? new File(extDownloads, "morph-updates")
            : new File(appCtx.getCacheDir(), "morph-updates");
        if (!dir.exists() && !dir.mkdirs()) {
            dir = new File(appCtx.getCacheDir(), "morph-updates");
            if (!dir.exists()) {
                //noinspection ResultOfMethodCallIgnored
                dir.mkdirs();
            }
        }
        return dir;
    }

    private static boolean isValidApkFile(File f, long expectedSize) {
        if (f == null || !f.exists() || !f.isFile() || !f.canRead()) return false;
        long len = f.length();
        if (len < 1_000_000L) return false;
        if (expectedSize > 1_000_000L && len < (long) (expectedSize * 0.98)) return false;
        // Verify ZIP/APK magic header (PK\x03\x04) so HTML error pages or partial blobs are never mistaken for APKs
        try (InputStream in = new FileInputStream(f)) {
            byte[] sig = new byte[4];
            if (in.read(sig) != 4) return false;
            return sig[0] == 0x50 && sig[1] == 0x4B && sig[2] == 0x03 && sig[3] == 0x04;
        } catch (Exception ignored) {
            return false;
        }
    }

    private static File findExistingValidApk(Context appCtx, String cleanName, long expectedSize, String hintPath) {
        List<File> candidates = new ArrayList<>();
        if (hintPath != null && !hintPath.trim().isEmpty()) {
            File hinted = new File(hintPath.trim());
            if (cleanName.equals(hinted.getName())) {
                candidates.add(hinted);
            }
        }
        candidates.add(new File(getApkUpdateDir(appCtx), cleanName));
        candidates.add(new File(new File(appCtx.getCacheDir(), "morph-updates"), cleanName));
        File extFiles = appCtx.getExternalFilesDir(null);
        if (extFiles != null) {
            candidates.add(new File(new File(extFiles, "Morph"), cleanName));
        }
        candidates.add(new File(
            new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS), "Morph"),
            cleanName
        ));
        candidates.add(new File(
            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
            cleanName
        ));

        for (File candidate : candidates) {
            if (isValidApkFile(candidate, expectedSize)) {
                return candidate;
            }
        }
        return null;
    }

    private static void cleanupOlderCachedApks(File updateDir, String keepName) {
        if (updateDir == null || !updateDir.exists()) return;
        File[] files = updateDir.listFiles();
        if (files == null) return;
        for (File f : files) {
            if (f == null || !f.isFile()) continue;
            String n = f.getName();
            if (n.equals(keepName)) continue;
            if (n.endsWith(".apk") || n.endsWith(".part")) {
                //noinspection ResultOfMethodCallIgnored
                f.delete();
            }
        }
    }

    private File ensureFileProviderReadableApk(Context appCtx, File candidate, String cleanName) {
        try {
            androidx.core.content.FileProvider.getUriForFile(
                appCtx,
                appCtx.getPackageName() + ".fileprovider",
                candidate
            );
            return candidate;
        } catch (Exception ignored) {
            // If candidate lives in a folder not covered by FileProvider, copy it locally (zero network) into morph-updates
            try {
                File safeDest = new File(getApkUpdateDir(appCtx), cleanName);
                if (!candidate.getAbsolutePath().equals(safeDest.getAbsolutePath())) {
                    if (safeDest.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        safeDest.delete();
                    }
                    try (InputStream in = new FileInputStream(candidate);
                         OutputStream out = new FileOutputStream(safeDest)) {
                        byte[] buf = new byte[64 * 1024];
                        int len;
                        while ((len = in.read(buf)) > 0) {
                            out.write(buf, 0, len);
                        }
                    }
                }
                return safeDest;
            } catch (Exception ignoredCopy) {
                return candidate;
            }
        }
    }

    private boolean launchApkInstaller(Context appCtx, File apkFile, String cleanName) {
        File readableApk = ensureFileProviderReadableApk(appCtx, apkFile, cleanName);
        Uri contentUri;
        try {
            contentUri = androidx.core.content.FileProvider.getUriForFile(
                appCtx,
                appCtx.getPackageName() + ".fileprovider",
                readableApk
            );
        } catch (Exception ignored) {
            return false;
        }

        final android.app.Activity activity = getActivity();
        final boolean hasActiveActivity = activity != null && !activity.isFinishing() && !activity.isDestroyed();
        final Context launchCtx = hasActiveActivity ? activity : appCtx;

        final java.util.concurrent.atomic.AtomicBoolean launched = new java.util.concurrent.atomic.AtomicBoolean(false);
        final java.util.concurrent.atomic.AtomicBoolean cancelled = new java.util.concurrent.atomic.AtomicBoolean(false);
        final Runnable launchTask = () -> {
            if (cancelled.get()) return;
            try {
                android.content.Intent installIntent = new android.content.Intent(android.content.Intent.ACTION_VIEW);
                installIntent.setDataAndType(contentUri, "application/vnd.android.package-archive");
                installIntent.addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
                if (!hasActiveActivity) {
                    installIntent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
                }
                launchCtx.startActivity(installIntent);
                launched.set(true);
            } catch (Exception ignoredView) {
                try {
                    android.content.Intent fallbackIntent = new android.content.Intent(android.content.Intent.ACTION_INSTALL_PACKAGE);
                    fallbackIntent.setData(contentUri);
                    fallbackIntent.addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    if (!hasActiveActivity) {
                        fallbackIntent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
                    }
                    launchCtx.startActivity(fallbackIntent);
                    launched.set(true);
                } catch (Exception ignoredInstall) {
                    try {
                        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O
                            && !appCtx.getPackageManager().canRequestPackageInstalls()) {
                            android.content.Intent permIntent = new android.content.Intent(
                                android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                Uri.parse("package:" + appCtx.getPackageName())
                            );
                            permIntent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
                            appCtx.startActivity(permIntent);
                        }
                    } catch (Exception ignoredPerm) {}
                    launched.set(false);
                }
            }
        };

        if (hasActiveActivity && android.os.Looper.myLooper() != android.os.Looper.getMainLooper()) {
            final java.util.concurrent.CountDownLatch latch = new java.util.concurrent.CountDownLatch(1);
            activity.runOnUiThread(() -> {
                try {
                    launchTask.run();
                } finally {
                    latch.countDown();
                }
            });
            try {
                boolean completed = latch.await(3000L, java.util.concurrent.TimeUnit.MILLISECONDS);
                if (!completed) {
                    cancelled.set(true);
                }
            } catch (InterruptedException ignored) {
                cancelled.set(true);
                Thread.currentThread().interrupt();
            }
        } else {
            launchTask.run();
        }
        return launched.get();
    }

    private static long extractLongArg(PluginCall call, String key, long defaultVal) {
        try {
            Object raw = call.getData() != null ? call.getData().opt(key) : null;
            if (raw instanceof Number) {
                return ((Number) raw).longValue();
            }
            if (raw instanceof String && !((String) raw).trim().isEmpty()) {
                return Long.parseLong(((String) raw).trim());
            }
        } catch (Exception ignored) {}
        return defaultVal;
    }

    @PluginMethod
    public void checkDownloadedApk(PluginCall call) {
        final String rawName = call.getString("fileName", "Morph-update.apk");
        final long expectedSize = extractLongArg(call, "expectedSize", 0L);
        final String hintPath = call.getString("filePath", "");
        final Context appCtx = getContext().getApplicationContext();

        executor.execute(() -> {
            String cleanName = sanitizeFileName(rawName.endsWith(".apk") ? rawName : (rawName + ".apk"));
            File existing = findExistingValidApk(appCtx, cleanName, expectedSize, hintPath);
            JSObject ret = new JSObject();
            if (existing != null) {
                ret.put("exists", true);
                ret.put("filePath", existing.getAbsolutePath());
                ret.put("fileName", existing.getName());
                ret.put("size", existing.length());
                ret.put("uri", Uri.fromFile(existing).toString());
            } else {
                ret.put("exists", false);
                ret.put("fileName", cleanName);
            }
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void installCachedApk(PluginCall call) {
        final String rawName = call.getString("fileName", "Morph-update.apk");
        final long expectedSize = extractLongArg(call, "expectedSize", 0L);
        final String hintPath = call.getString("filePath", "");
        final Context appCtx = getContext().getApplicationContext();

        executor.execute(() -> {
            String cleanName = sanitizeFileName(rawName.endsWith(".apk") ? rawName : (rawName + ".apk"));
            File existing = findExistingValidApk(appCtx, cleanName, expectedSize, hintPath);
            JSObject ret = new JSObject();
            if (existing == null) {
                ret.put("found", false);
                ret.put("installerLaunched", false);
                ret.put("fileName", cleanName);
                call.resolve(ret);
                return;
            }

            boolean installerLaunched = launchApkInstaller(appCtx, existing, cleanName);
            ret.put("found", true);
            ret.put("filePath", existing.getAbsolutePath());
            ret.put("fileName", existing.getName());
            ret.put("size", existing.length());
            ret.put("uri", Uri.fromFile(existing).toString());
            ret.put("installerLaunched", installerLaunched);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void downloadAndInstallApk(PluginCall call) {
        final String rawUrl = call.getString("url", "");
        final String rawName = call.getString("fileName", "Morph-update.apk");
        final long expectedSize = extractLongArg(call, "expectedSize", 0L);
        final String hintPath = call.getString("filePath", "");
        if (rawUrl == null || rawUrl.trim().isEmpty()) {
            call.reject("Geçerli bir APK indirme bağlantısı bulunamadı.");
            return;
        }
        final String targetUrl = rawUrl.trim().replace(
            "github.com/husedogan/morphmobile/",
            "github.com/husedogan/morph/"
        );
        try {
            URI parsedApkUri = URI.create(targetUrl);
            String scheme = parsedApkUri.getScheme() != null ? parsedApkUri.getScheme().toLowerCase(Locale.ROOT) : "";
            String host = parsedApkUri.getHost() != null ? parsedApkUri.getHost().toLowerCase(Locale.ROOT) : "";
            boolean allowedHost =
                host.equals("github.com") ||
                host.equals("objects.githubusercontent.com") ||
                host.equals("release-assets.githubusercontent.com");
            if (!"https".equals(scheme) || !allowedHost) {
                call.reject("Yalnızca resmi GitHub HTTPS APK bağlantıları desteklenir.");
                return;
            }
        } catch (Exception e) {
            call.reject("Geçersiz APK bağlantısı.");
            return;
        }
        final Context appCtx = getContext().getApplicationContext();

        executor.execute(() -> {
            File tempFile = null;
            try {
                String cleanName = sanitizeFileName(rawName.endsWith(".apk") ? rawName : (rawName + ".apk"));
                boolean forceRedownload = Boolean.TRUE.equals(call.getBoolean("forceRedownload", false));

                // 1. Reuse any already-downloaded valid APK on disk immediately (ZERO network traffic!)
                if (!forceRedownload) {
                    File existing = findExistingValidApk(appCtx, cleanName, expectedSize, hintPath);
                    if (existing != null) {
                        JSObject doneEv = new JSObject();
                        doneEv.put("progress", 100.0);
                        doneEv.put("downloadedBytes", existing.length());
                        doneEv.put("totalBytes", existing.length());
                        notifyListeners("apkProgress", doneEv);

                        boolean installerLaunched = launchApkInstaller(appCtx, existing, cleanName);

                        JSObject ret = new JSObject();
                        ret.put("filePath", existing.getAbsolutePath());
                        ret.put("fileName", existing.getName());
                        ret.put("size", existing.length());
                        ret.put("uri", Uri.fromFile(existing).toString());
                        ret.put("installerLaunched", installerLaunched);
                        ret.put("alreadyDownloaded", true);
                        call.resolve(ret);
                        return;
                    }
                }

                // 2. Download directly into app-private morph-updates dir (100% writable on Android 7–16 Scoped Storage)
                File updateDir = getApkUpdateDir(appCtx);
                tempFile = new File(updateDir, cleanName + ".part");
                File finalDest = new File(updateDir, cleanName);

                String currentUrl = targetUrl;
                HttpURLConnection conn = null;
                for (int hop = 0; hop < 8; hop++) {
                    conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                    conn.setConnectTimeout(20_000);
                    conn.setReadTimeout(45_000);
                    conn.setInstanceFollowRedirects(false);
                    conn.setRequestProperty("User-Agent", USER_AGENT);
                    conn.setRequestProperty("Accept", "application/octet-stream,*/*");
                    int code = conn.getResponseCode();
                    if (code == HttpURLConnection.HTTP_MOVED_TEMP
                        || code == HttpURLConnection.HTTP_MOVED_PERM
                        || code == HttpURLConnection.HTTP_SEE_OTHER
                        || code == 307
                        || code == 308) {
                        String loc = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (loc == null || loc.isEmpty()) {
                            throw new IOException("APK yönlendirme adresi boş.");
                        }
                        currentUrl = new URL(new URL(currentUrl), loc).toString();
                        continue;
                    }
                    if (code >= 400) {
                        conn.disconnect();
                        throw new IOException("GitHub APK HTTP " + code);
                    }
                    break;
                }

                if (conn == null) {
                    throw new IOException("APK sunucusuna bağlanılamadı.");
                }

                long totalBytes = conn.getContentLengthLong();
                long downloaded = 0L;
                long lastEmit = 0L;

                try (InputStream in = conn.getInputStream();
                     OutputStream out = new FileOutputStream(tempFile)) {
                    byte[] buf = new byte[64 * 1024];
                    int r;
                    while ((r = in.read(buf)) != -1) {
                        out.write(buf, 0, r);
                        downloaded += r;
                        long now = System.currentTimeMillis();
                        if (now - lastEmit >= 120 || (totalBytes > 0 && downloaded >= totalBytes)) {
                            lastEmit = now;
                            double pct = totalBytes > 0
                                ? Math.min(99.0, (downloaded * 100.0) / totalBytes)
                                : 50.0;
                            JSObject ev = new JSObject();
                            ev.put("progress", pct);
                            ev.put("downloadedBytes", downloaded);
                            ev.put("totalBytes", totalBytes > 0 ? totalBytes : downloaded);
                            notifyListeners("apkProgress", ev);
                        }
                    }
                } finally {
                    conn.disconnect();
                }

                if (!isValidApkFile(tempFile, totalBytes > 1_000_000L ? totalBytes : expectedSize)) {
                    throw new IOException("İndirilen APK dosyası eksik veya geçersiz.");
                }

                if (finalDest.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    finalDest.delete();
                }
                moveOrCopyFile(tempFile, finalDest);
                cleanupOlderCachedApks(updateDir, finalDest.getName());

                JSObject doneEv = new JSObject();
                doneEv.put("progress", 100.0);
                doneEv.put("downloadedBytes", finalDest.length());
                doneEv.put("totalBytes", finalDest.length());
                notifyListeners("apkProgress", doneEv);

                boolean installerLaunched = launchApkInstaller(appCtx, finalDest, cleanName);

                JSObject ret = new JSObject();
                ret.put("filePath", finalDest.getAbsolutePath());
                ret.put("fileName", finalDest.getName());
                ret.put("size", finalDest.length());
                ret.put("uri", Uri.fromFile(finalDest).toString());
                ret.put("installerLaunched", installerLaunched);
                ret.put("alreadyDownloaded", false);
                call.resolve(ret);
            } catch (Exception e) {
                if (tempFile != null && tempFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    tempFile.delete();
                }
                call.reject("APK indirme hatası: " + e.getMessage(), e);
            }
        });
    }

    private static File getPublicMorphDir(Context appCtx) {
        File dlMorph = new File(
            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
            "Morph"
        );
        if (!dlMorph.exists() && !dlMorph.mkdirs()) {
            dlMorph = new File(appCtx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "Morph");
            if (!dlMorph.exists()) dlMorph.mkdirs();
        }
        return dlMorph;
    }

    // [Roadmap 3A/3C] Subfolder routing (Download/Morph/Video | Müzik | Belgeler | Görsel)
    private static String resolveSubFolderForMode(String mode, String fileNameOrMime) {
        String m = mode != null ? mode.trim().toLowerCase(Locale.ROOT) : "";
        String hint = fileNameOrMime != null ? fileNameOrMime.trim().toLowerCase(Locale.ROOT) : "";
        if ("audio".equals(m) || hint.startsWith("audio/") || hint.matches(".*\\.(mp3|m4a|opus|ogg|wav|flac|aac)$")) {
            return "Müzik";
        }
        if ("video".equals(m) || hint.startsWith("video/") || hint.matches(".*\\.(mp4|webm|mkv|mov|m4v|avi)$")) {
            return "Video";
        }
        if ("thumbnail".equals(m) || hint.startsWith("image/") || hint.matches(".*\\.(jpg|jpeg|png|webp|gif|avif|bmp)$")) {
            return "Görsel";
        }
        if ("file".equals(m) || hint.contains("pdf") || hint.contains("zip") || hint.contains("document")
            || hint.matches(".*\\.(pdf|zip|rar|7z|doc|docx|xls|xlsx|ppt|pptx|txt|epub|apk)$")) {
            return "Belgeler";
        }
        return "";
    }

    private static File getPublicMorphSubDir(Context appCtx, String subFolder) {
        File base = getPublicMorphDir(appCtx);
        if (subFolder == null || subFolder.trim().isEmpty()) {
            return base;
        }
        String safe = subFolder.trim().replaceAll("[\\\\/:*?\"<>|\\x00-\\x1F]", "");
        if (safe.isEmpty() || safe.contains("..")) return base;
        File sub = new File(base, safe);
        if (!sub.exists() && !sub.mkdirs()) {
            return base;
        }
        return sub;
    }

    private static File uniqueDestinationFile(File dir, String cleanName) {
        File dest = new File(dir, cleanName);
        if (!dest.exists()) {
            return dest;
        }
        int dot = cleanName.lastIndexOf('.');
        String base = dot > 0 ? cleanName.substring(0, dot) : cleanName;
        String ext = dot > 0 ? cleanName.substring(dot) : "";
        int n = 2;
        while (dest.exists() && n <= 99) {
            dest = new File(dir, base + " (" + n + ")" + ext);
            n++;
        }
        if (dest.exists()) {
            dest = new File(dir, base + "-" + (System.currentTimeMillis() % 100000) + ext);
        }
        return dest;
    }

    private static int parseQualityHeight(String q) {
        if (q == null) return 0;
        String s = q.trim().toLowerCase(Locale.ROOT);
        if (
            s.isEmpty() ||
            s.equals("best") ||
            s.equals("max") ||
            s.equals("auto") ||
            s.equals("highest") ||
            s.equals("original")
        ) {
            return 0;
        }
        if (s.contains("4k") || s.contains("uhd") || s.contains("2160")) return 2160;
        if (s.contains("2k") || s.contains("qhd") || s.contains("1440")) return 1440;
        Matcher m = Pattern.compile("(\\d{3,4})\\s*p?").matcher(s);
        if (m.find()) {
            try {
                int parsed = Integer.parseInt(m.group(1));
                if (parsed >= 144 && parsed <= 4320) return parsed;
            } catch (NumberFormatException ignored) {}
        }
        return 0;
    }

    private static boolean wantsHighFps(String q) {
        if (q == null) return false;
        String s = q.trim().toLowerCase(Locale.ROOT);
        return s.contains("p60") || s.contains("60fps") || s.contains("highfps");
    }

    private static int[] probeMediaFileMeta(File file) {
        int[] out = new int[] {0, 0, 0}; // [width, height, durationSec]
        if (file == null || !file.exists() || file.length() <= 0) return out;
        MediaMetadataRetriever retriever = new MediaMetadataRetriever();
        try {
            retriever.setDataSource(file.getAbsolutePath());
            String wStr = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH);
            String hStr = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT);
            String dStr = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
            if (wStr != null) out[0] = Integer.parseInt(wStr.trim());
            if (hStr != null) out[1] = Integer.parseInt(hStr.trim());
            if (dStr != null) out[2] = (int) Math.max(0L, Long.parseLong(dStr.trim()) / 1000L);
        } catch (Throwable ignored) {
        } finally {
            try {
                retriever.release();
            } catch (Throwable ignored) {}
        }
        return out;
    }

    private static void scanFileInMediaStore(Context appCtx, File file, String mimeType) {
        if (appCtx == null || file == null || !file.exists()) return;
        try {
            MediaScannerConnection.scanFile(
                appCtx,
                new String[] {file.getAbsolutePath()},
                mimeType != null && !mimeType.isEmpty() ? new String[] {mimeType} : null,
                null
            );
        } catch (Throwable ignored) {}
    }

    @PluginMethod
    public void listPublicMorphFiles(PluginCall call) {
        executor.execute(() -> {
            try {
                Context appCtx = getContext().getApplicationContext();
                File morphDir = getPublicMorphDir(appCtx);
                JSArray arr = new JSArray();
                long totalBytes = 0L;
                File[] rawFiles = morphDir != null && morphDir.exists() ? morphDir.listFiles() : null;
                if (rawFiles != null && rawFiles.length > 0) {
                    List<File> valid = new ArrayList<>();
                    for (File f : rawFiles) {
                        if (f == null || !f.isFile() || f.isHidden()) continue;
                        String n = f.getName();
                        if (n == null || n.isEmpty() || n.startsWith(".")) continue;
                        String low = n.toLowerCase(Locale.ROOT);
                        if (
                            low.endsWith(".morphpart") ||
                            low.endsWith(".part") ||
                            low.endsWith(".tmp") ||
                            low.endsWith(".temp") ||
                            low.endsWith(".ytdl") ||
                            "cookies.txt".equals(low) ||
                            low.startsWith("cookies-")
                        ) {
                            continue;
                        }
                        if (f.length() <= 0L) continue;
                        valid.add(f);
                    }
                    Collections.sort(valid, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
                    for (File f : valid) {
                        long sz = f.length();
                        totalBytes += sz;
                        JSObject item = new JSObject();
                        item.put("name", f.getName());
                        item.put("filePath", f.getAbsolutePath());
                        item.put("uri", Uri.fromFile(f).toString());
                        item.put("size", sz);
                        item.put("lastModified", f.lastModified());
                        item.put("mimeType", guessMimeFromFile(f.getName()));
                        arr.put(item);
                    }
                }
                JSObject ret = new JSObject();
                ret.put("directoryPath", morphDir != null ? morphDir.getAbsolutePath() : "");
                ret.put("totalBytes", totalBytes);
                ret.put("files", arr);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Klasör listeleme hatası: " + e.getMessage(), e);
            }
        });
    }

    private static String sanitizeBaseName(String raw) {
        String cleaned = raw
            .replaceAll("[\\r\\n\\t]+", " ")
            .replaceAll("[<>:\"/\\\\|?*\\x00-\\x1F]", "")
            .trim();
        if (cleaned.length() > 64) cleaned = cleaned.substring(0, 64).trim();
        cleaned = cleaned.replaceAll("\\s+", "-");
        return cleaned.isEmpty() ? "morph-media" : cleaned;
    }

    private static String sanitizeFileName(String raw) {
        String cleaned = raw.replaceAll("[<>:\"/\\\\|?*\\x00-\\x1F]", "_").trim();
        return cleaned.isEmpty() ? ("morph-" + System.currentTimeMillis() + ".mp4") : cleaned;
    }

    private static String cleanSnifferPageTitle(String raw) {
        if (raw == null) return "";
        String s = raw.replaceAll("[\\r\\n\\t]+", " ").replaceAll("\\s+", " ").trim();
        if (s.isEmpty()) return "";
        String lower = s.toLowerCase(Locale.ROOT);
        if (
            lower.startsWith("http://") ||
            lower.startsWith("https://") ||
            lower.equals("about:blank") ||
            lower.contains("just a moment") ||
            lower.contains("attention required")
        ) {
            return "";
        }
        String[] seps = new String[]{" | ", " — ", " – ", " - "};
        Locale trLocale = new Locale("tr", "TR");
        for (String sep : seps) {
            int idx = s.lastIndexOf(sep);
            if (idx >= 4) {
                String tail = s.substring(idx + sep.length()).trim().toLowerCase(trLocale);
                if (
                    tail.length() <= 36 ||
                    tail.matches(".*\\b(izle|watch|online|full|hd|dizipal|film|dizi|stream|video)\\b.*") ||
                    tail.matches(".*\\.(com|net|org|tv|io|me|cc|xyz|co)\\b.*")
                ) {
                    s = s.substring(0, idx).trim();
                }
            }
        }
        String stripped = s.replaceAll(
            "(?iu)(?:\\s+(?:full\\s*hd|hd|1080p|720p|4k|t[üu]rk[çc]e\\s*dublaj|altyaz[ıi]l[ıi]|tek\\s*par[çc]a|[İiIı]zle|watch))+$",
            ""
        ).trim();
        if (stripped.length() >= 4) {
            s = stripped;
        }
        if (s.length() > 72) {
            s = s.substring(0, 72).trim();
        }
        return s;
    }

    private static boolean isGenericStreamLabel(String raw) {
        if (raw == null) return true;
        String base = raw.trim().toLowerCase(Locale.ROOT).replaceFirst("\\.[a-z0-9]{1,5}$", "");
        if (base.isEmpty() || base.matches("^\\d{1,5}$")) return true;
        return base.equals("play") ||
            base.equals("index") ||
            base.equals("master") ||
            base.equals("playlist") ||
            base.equals("manifest") ||
            base.equals("chunklist") ||
            base.equals("videoplayback") ||
            base.equals("stream") ||
            base.equals("media") ||
            base.equals("video") ||
            base.equals("audio") ||
            base.equals("file") ||
            base.equals("blob") ||
            base.endsWith(" stream");
    }

    private static File findLargestOutputFile(File dir) {
        File[] files = dir.listFiles();
        if (files == null || files.length == 0) return null;
        File best = null;
        for (File f : files) {
            if (f.isDirectory()) continue;
            String n = f.getName().toLowerCase(Locale.ROOT);
            if (
                n.endsWith(".part") ||
                n.endsWith(".morphpart") ||
                n.endsWith(".ytdl") ||
                n.endsWith(".temp") ||
                n.endsWith(".tmp") ||
                "cookies.txt".equals(n)
            ) {
                continue;
            }
            if (best == null || f.length() > best.length()) {
                best = f;
            }
        }
        return best;
    }

    private static void moveOrCopyFile(File src, File dst) throws IOException {
        if (src.renameTo(dst)) return;
        try (InputStream in = new FileInputStream(src); OutputStream out = new FileOutputStream(dst)) {
            byte[] buf = new byte[64 * 1024];
            int len;
            while ((len = in.read(buf)) > 0) {
                out.write(buf, 0, len);
            }
        }
        //noinspection ResultOfMethodCallIgnored
        src.delete();
    }

    private static String guessMimeFromFile(String name) {
        int dot = name.lastIndexOf('.');
        String ext = dot > 0 ? name.substring(dot + 1).toLowerCase(Locale.ROOT) : "";
        if (!ext.isEmpty()) {
            String m = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
            if (m != null && !m.isEmpty()) return m;
        }
        if ("m4a".equals(ext)) return "audio/mp4";
        if ("mp3".equals(ext)) return "audio/mpeg";
        if ("webm".equals(ext)) return "video/webm";
        if ("jpg".equals(ext) || "jpeg".equals(ext)) return "image/jpeg";
        if ("webp".equals(ext)) return "image/webp";
        return "video/mp4";
    }

    private static void deleteDirRecursive(File f) {
        if (f == null || !f.exists()) return;
        if (f.isDirectory()) {
            File[] children = f.listFiles();
            if (children != null) {
                for (File c : children) deleteDirRecursive(c);
            }
        }
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }

    private static int dp(Context ctx, int value) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value, ctx.getResources().getDisplayMetrics()));
    }

    private static int getStatusBarHeightPx(Context ctx) {
        int resId = ctx.getResources().getIdentifier("status_bar_height", "dimen", "android");
        return resId > 0 ? ctx.getResources().getDimensionPixelSize(resId) : dp(ctx, 24);
    }

    private static int getNavigationBarHeightPx(Context ctx) {
        int resId = ctx.getResources().getIdentifier("navigation_bar_height", "dimen", "android");
        return resId > 0 ? ctx.getResources().getDimensionPixelSize(resId) : dp(ctx, 24);
    }

    private static GradientDrawable makeRoundedBg(int color, int radiusPx, int strokeColor, int strokePx) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(color);
        d.setCornerRadius(radiusPx);
        if (strokePx > 0) d.setStroke(strokePx, strokeColor);
        return d;
    }

    private static boolean isLikelyAdOrRedirectUrl(String rawUrl) {
        if (rawUrl == null) return false;
        String lower = rawUrl.toLowerCase(Locale.ROOT);
        if (!lower.startsWith("http://") && !lower.startsWith("https://")) return true;
        String host = "";
        try {
            String h = Uri.parse(rawUrl).getHost();
            if (h != null) host = h.toLowerCase(Locale.ROOT);
        } catch (Exception ignored) {
        }
        if (host.isEmpty()) return false;
        String[] adDomains = new String[]{
            "plseo.com", "popads.net", "popcash.net", "propellerads.com", "adsterra.com",
            "doubleclick.net", "googlesyndication.com", "juicyads.com", "exoclick.com",
            "clickadu.com", "hilltopads.net", "monetag.com", "trafficjunky.net", "adsco.re",
            "onclkds.com", "tsyndicate.com", "mc.yandex.ru", "1xbet.com", "mostbet.com",
            "adservice.google.com", "pagead2.googlesyndication.com"
        };
        for (String dom : adDomains) {
            if (host.equals(dom) || host.endsWith("." + dom)) return true;
        }
        if (lower.contains("yandex.ru/metrika")) return true;
        return false;
    }

    private static String formatBytesReadable(long bytes) {
        if (bytes <= 0) return "";
        if (bytes < 1024L) return bytes + " B";
        if (bytes < 1024L * 1024L) return String.format(Locale.US, "%.1f KB", bytes / 1024.0);
        if (bytes < 1024L * 1024L * 1024L) return String.format(Locale.US, "%.1f MB", bytes / (1024.0 * 1024.0));
        return String.format(Locale.US, "%.2f GB", bytes / (1024.0 * 1024.0 * 1024.0));
    }

    private static String getRegistrableDomainOrHost(String urlStr) {
        if (urlStr == null || urlStr.isEmpty()) return "";
        try {
            String host = new URL(urlStr).getHost();
            if (host == null) return "";
            String lower = host.toLowerCase(Locale.ROOT);
            String[] parts = lower.split("\\.");
            if (parts.length >= 2) {
                return parts[parts.length - 2] + "." + parts[parts.length - 1];
            }
            return lower;
        } catch (Exception ignored) {
            return "";
        }
    }

    private static String deriveCrossOriginHeader(String targetUrl, String referer) {
        if (referer == null || referer.trim().isEmpty()) return "";
        try {
            URL refU = new URL(referer.trim());
            URL tgtU = new URL(targetUrl.trim());
            if (refU.getHost() != null && tgtU.getHost() != null
                && !refU.getHost().equalsIgnoreCase(tgtU.getHost())) {
                int port = refU.getPort();
                return refU.getProtocol() + "://" + refU.getHost() + (port > 0 ? (":" + port) : "");
            }
        } catch (Exception ignored) {
        }
        return "";
    }

    private static String getMergedCookieForUrl(String urlStr, String referer) {
        try {
            CookieManager cm = CookieManager.getInstance();
            String c1 = urlStr != null && urlStr.startsWith("http") ? cm.getCookie(urlStr) : null;
            if (c1 != null && !c1.trim().isEmpty()) return c1.trim();
            if (referer != null && referer.startsWith("http")) {
                String d1 = getRegistrableDomainOrHost(urlStr);
                String d2 = getRegistrableDomainOrHost(referer);
                if (!d1.isEmpty() && d1.equals(d2)) {
                    String c2 = cm.getCookie(referer);
                    if (c2 != null && !c2.trim().isEmpty()) return c2.trim();
                }
            }
            String dom = getRegistrableDomainOrHost(urlStr);
            if (dom != null && !dom.isEmpty() && dom.contains(".")) {
                String cWww = cm.getCookie("https://www." + dom + "/");
                if (cWww != null && !cWww.trim().isEmpty()) return cWww.trim();
                String cRoot = cm.getCookie("https://" + dom + "/");
                if (cRoot != null && !cRoot.trim().isEmpty()) return cRoot.trim();
            }
        } catch (Exception ignored) {
        }
        return "";
    }

    @PluginMethod
    public void getWebViewCookie(PluginCall call) {
        String url = call.getString("url", "");
        String referer = call.getString("referer", "");
        String cookie = getMergedCookieForUrl(url, referer);
        JSObject ret = new JSObject();
        ret.put("cookie", cookie != null ? cookie : "");
        call.resolve(ret);
    }

    private static boolean isHostInAllowlist(String rawUrl, Set<String> allowlistHosts) {
        if (rawUrl == null || allowlistHosts == null || allowlistHosts.isEmpty()) return false;
        try {
            String host = Uri.parse(rawUrl).getHost();
            if (host == null || host.isEmpty()) return false;
            String lowerHost = host.toLowerCase(Locale.ROOT);
            for (String allowed : allowlistHosts) {
                if (allowed == null || allowed.isEmpty()) continue;
                if (lowerHost.equals(allowed) || lowerHost.endsWith("." + allowed)) {
                    return true;
                }
            }
        } catch (Exception ignored) {
        }
        return false;
    }

    @PluginMethod
    public void openMediaSnifferBrowser(PluginCall call) {
        String rawUrl = call.getString("url", "");
        if (rawUrl == null || rawUrl.trim().isEmpty()) {
            call.reject("URL is required");
            return;
        }
        final String startUrl = rawUrl.trim().startsWith("http") ? rawUrl.trim() : ("https://" + rawUrl.trim());
        String parsedStartHost = "";
        try {
            String h = Uri.parse(startUrl).getHost();
            if (h != null) parsedStartHost = h.toLowerCase(Locale.ROOT);
        } catch (Exception ignored) {
        }
        final String startHost = parsedStartHost;
        final String customUa = call.getString("userAgent", "");
        final String mobileUa = (customUa != null && !customUa.trim().isEmpty()) ? customUa.trim() : USER_AGENT;
        final String desktopUa = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
        final boolean showUaToggle = Boolean.TRUE.equals(call.getBoolean("showUaToggle", false));
        final boolean showStatusBar = !Boolean.FALSE.equals(call.getBoolean("showStatusBar", true));
        final boolean startDesktop = Boolean.TRUE.equals(call.getBoolean("defaultDesktop", false));
        final boolean optFullHeaders = !Boolean.FALSE.equals(call.getBoolean("fullHeaders", true));
        final boolean optDualCookies = !Boolean.FALSE.equals(call.getBoolean("dualCookies", true));
        final boolean optAdBlockShield = !Boolean.FALSE.equals(call.getBoolean("adBlockShield", true));
        final boolean optDomGrabber = !Boolean.FALSE.equals(call.getBoolean("domGrabber", true));
        final boolean optSmartRanker = !Boolean.FALSE.equals(call.getBoolean("smartRanker", true));
        final boolean optManifestCache = !Boolean.FALSE.equals(call.getBoolean("manifestCache", true));
        final boolean optEphemeral = Boolean.TRUE.equals(call.getBoolean("ephemeral", false));
        final Set<String> allowlistHosts = new HashSet<>();
        JSArray rawAllowlist = call.getArray("allowlist");
        if (rawAllowlist != null) {
            for (int i = 0; i < rawAllowlist.length(); i++) {
                String entry = rawAllowlist.optString(i, "").trim().toLowerCase(Locale.ROOT);
                entry = entry.replaceFirst("^https?://", "");
                int slash = entry.indexOf('/');
                if (slash >= 0) entry = entry.substring(0, slash);
                if (!entry.isEmpty()) allowlistHosts.add(entry);
            }
        }
        final List<String> bookmarkLabels = new ArrayList<>();
        final List<String> bookmarkUrls = new ArrayList<>();
        JSArray rawBookmarks = call.getArray("bookmarks");
        if (rawBookmarks != null) {
            for (int i = 0; i < rawBookmarks.length(); i++) {
                JSONObject bmObj = rawBookmarks.optJSONObject(i);
                if (bmObj != null) {
                    String bUrl = bmObj.optString("url", "").trim();
                    String bLbl = bmObj.optString("label", "").trim();
                    if (!bUrl.isEmpty() && (bUrl.startsWith("http://") || bUrl.startsWith("https://"))) {
                        bookmarkLabels.add(bLbl.isEmpty() ? bUrl : bLbl);
                        bookmarkUrls.add(bUrl);
                    }
                }
            }
        }
        final Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable");
            return;
        }

        activity.runOnUiThread(() -> {
            final Map<String, JSObject> captured = Collections.synchronizedMap(new LinkedHashMap<>());
            final AtomicBoolean resolved = new AtomicBoolean(false);
            final AtomicInteger blockedTrackerCount = new AtomicInteger(0);
            final AtomicBoolean desktopMode = new AtomicBoolean(startDesktop);
            final AtomicBoolean sheetOpen = new AtomicBoolean(false);
            final String[] currentPage = new String[]{startUrl};
            final String[] currentPageTitle = new String[]{""};
            final String[] lastSubFrameUrl = new String[]{""};
            final String[] activeUa = new String[]{startDesktop ? desktopUa : mobileUa};

            final Dialog dialog = new Dialog(activity, android.R.style.Theme_Black_NoTitleBar_Fullscreen);
            activeDialogs.add(new WeakReference<>(dialog));
            Window win = dialog.getWindow();
            if (win != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                win.setStatusBarColor(Color.parseColor("#0D0D16"));
                win.setNavigationBarColor(Color.parseColor("#090910"));
            }

            LinearLayout root = new LinearLayout(activity);
            root.setOrientation(LinearLayout.VERTICAL);
            root.setBackgroundColor(Color.parseColor("#090910"));

            // IDM-Style Top Browser Toolbar with Editable Address Bar + Desktop UA Toggle
            LinearLayout bar = new LinearLayout(activity);
            bar.setOrientation(LinearLayout.HORIZONTAL);
            bar.setGravity(Gravity.CENTER_VERTICAL);
            int topPad = getStatusBarHeightPx(activity) + dp(activity, 8);
            bar.setPadding(dp(activity, 10), topPad, dp(activity, 10), dp(activity, 8));
            bar.setBackgroundColor(Color.parseColor("#0D0D16"));

            Button backBtn = new Button(activity);
            backBtn.setText("‹");
            backBtn.setTextSize(18f);
            backBtn.setTextColor(Color.parseColor("#D4D4E4"));
            backBtn.setBackground(makeRoundedBg(Color.parseColor("#181826"), dp(activity, 17), Color.parseColor("#2A2A3E"), dp(activity, 1)));
            backBtn.setPadding(0, 0, 0, 0);
            LinearLayout.LayoutParams navBtnLp = new LinearLayout.LayoutParams(dp(activity, 34), dp(activity, 34));
            navBtnLp.setMargins(0, 0, dp(activity, 5), 0);
            backBtn.setLayoutParams(navBtnLp);

            Button reloadBtn = new Button(activity);
            reloadBtn.setText("↻");
            reloadBtn.setTextSize(15f);
            reloadBtn.setTextColor(Color.parseColor("#D4D4E4"));
            reloadBtn.setBackground(makeRoundedBg(Color.parseColor("#181826"), dp(activity, 17), Color.parseColor("#2A2A3E"), dp(activity, 1)));
            reloadBtn.setPadding(0, 0, 0, 0);
            LinearLayout.LayoutParams reloadLp = new LinearLayout.LayoutParams(dp(activity, 34), dp(activity, 34));
            reloadLp.setMargins(0, 0, dp(activity, 6), 0);
            reloadBtn.setLayoutParams(reloadLp);

            final EditText urlInput = new EditText(activity);
            urlInput.setText(startUrl);
            urlInput.setTextColor(Color.parseColor("#F4F4FA"));
            urlInput.setHintTextColor(Color.parseColor("#6B7280"));
            urlInput.setHint("https://...");
            urlInput.setTextSize(12f);
            urlInput.setSingleLine(true);
            urlInput.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
            urlInput.setImeOptions(EditorInfo.IME_ACTION_GO);
            urlInput.setBackground(makeRoundedBg(Color.parseColor("#141422"), dp(activity, 17), Color.parseColor("#2A2A3E"), dp(activity, 1)));
            urlInput.setPadding(dp(activity, 10), 0, dp(activity, 10), 0);
            urlInput.setMinWidth(0);
            LinearLayout.LayoutParams urlLp = new LinearLayout.LayoutParams(0, dp(activity, 36), 1f);
            urlLp.setMargins(0, 0, dp(activity, 6), 0);
            urlInput.setLayoutParams(urlLp);

            final Button desktopBtn = new Button(activity);
            desktopBtn.setText(startDesktop ? "PC" : "Mob");
            desktopBtn.setAllCaps(false);
            desktopBtn.setSingleLine(true);
            desktopBtn.setTextSize(11f);
            desktopBtn.setTextColor(Color.parseColor(startDesktop ? "#6EE7B7" : "#C4B5FD"));
            desktopBtn.setBackground(makeRoundedBg(Color.parseColor("#181826"), dp(activity, 17), Color.parseColor("#3B2E66"), dp(activity, 1)));
            desktopBtn.setPadding(dp(activity, 8), 0, dp(activity, 8), 0);
            desktopBtn.setMinimumWidth(0);
            desktopBtn.setMinWidth(dp(activity, 38));
            LinearLayout.LayoutParams deskLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(activity, 36));
            deskLp.setMargins(0, 0, dp(activity, 5), 0);
            desktopBtn.setLayoutParams(deskLp);

            Button closeBtn = new Button(activity);
            closeBtn.setText("✕");
            closeBtn.setTextSize(13f);
            closeBtn.setTextColor(Color.parseColor("#A1A1B5"));
            closeBtn.setBackground(makeRoundedBg(Color.parseColor("#181826"), dp(activity, 17), Color.parseColor("#2A2A3E"), dp(activity, 1)));
            closeBtn.setPadding(0, 0, 0, 0);
            closeBtn.setMinimumWidth(0);
            closeBtn.setLayoutParams(new LinearLayout.LayoutParams(dp(activity, 36), dp(activity, 36)));

            final Button bookmarksBtn = !bookmarkUrls.isEmpty() ? new Button(activity) : null;
            if (bookmarksBtn != null) {
                bookmarksBtn.setText("★");
                bookmarksBtn.setTextSize(14f);
                bookmarksBtn.setTextColor(Color.parseColor("#FDE68A"));
                bookmarksBtn.setBackground(makeRoundedBg(Color.parseColor("#181826"), dp(activity, 17), Color.parseColor("#2A2A3E"), dp(activity, 1)));
                bookmarksBtn.setPadding(0, 0, 0, 0);
                bookmarksBtn.setMinimumWidth(0);
                LinearLayout.LayoutParams bmLp = new LinearLayout.LayoutParams(dp(activity, 34), dp(activity, 34));
                bmLp.setMargins(0, 0, dp(activity, 6), 0);
                bookmarksBtn.setLayoutParams(bmLp);
            }

            bar.addView(backBtn);
            bar.addView(reloadBtn);
            if (bookmarksBtn != null) {
                bar.addView(bookmarksBtn);
            }
            bar.addView(urlInput);
            if (showUaToggle) {
                bar.addView(desktopBtn);
            }
            bar.addView(closeBtn);

            final ProgressBar loadBar = new ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal);
            loadBar.setMax(100);
            loadBar.setProgress(10);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                loadBar.setProgressTintList(android.content.res.ColorStateList.valueOf(Color.parseColor("#A855F7")));
                loadBar.setProgressBackgroundTintList(android.content.res.ColorStateList.valueOf(Color.parseColor("#181826")));
            }

            final WebView webView = new WebView(activity);
            activeWebViews.add(new WeakReference<>(webView));
            if (bookmarksBtn != null) {
                bookmarksBtn.setOnClickListener(v -> {
                    CharSequence[] labelsArr = bookmarkLabels.toArray(new CharSequence[0]);
                    new AlertDialog.Builder(activity)
                        .setTitle("Yer İmleri")
                        .setItems(labelsArr, (dlg, which) -> {
                            if (which >= 0 && which < bookmarkUrls.size()) {
                                String targetBm = bookmarkUrls.get(which);
                                urlInput.setText(targetBm);
                                currentPage[0] = targetBm;
                                webView.loadUrl(targetBm);
                            }
                        })
                        .setNegativeButton("Kapat", null)
                        .show();
                });
            }
            try {
                CookieManager cm = CookieManager.getInstance();
                cm.setAcceptCookie(true);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    cm.setAcceptThirdPartyCookies(webView, true);
                }
            } catch (Exception ignored) {
            }
            WebSettings ws = webView.getSettings();
            ws.setJavaScriptEnabled(true);
            ws.setDomStorageEnabled(true);
            ws.setAllowFileAccess(false);
            ws.setAllowContentAccess(false);
            ws.setMediaPlaybackRequiresUserGesture(false);
            ws.setSupportMultipleWindows(true);
            ws.setJavaScriptCanOpenWindowsAutomatically(false);
            ws.setUseWideViewPort(true);
            ws.setLoadWithOverviewMode(true);
            ws.setUserAgentString(activeUa[0]);

            // Bottom live capture feedback strip (with navigation bar safe-area padding)
            final TextView bottomFeed = new TextView(activity);
            bottomFeed.setText("Canlı yakalayıcı hazır • Videoyu oynat, akışlar anında algılanır.");
            bottomFeed.setTextColor(Color.parseColor("#9CA3AF"));
            bottomFeed.setTextSize(11.5f);
            bottomFeed.setSingleLine(true);
            bottomFeed.setEllipsize(TextUtils.TruncateAt.END);
            bottomFeed.setBackgroundColor(Color.parseColor("#0D0D16"));
            int bottomSafePad = getNavigationBarHeightPx(activity) + dp(activity, 10);
            bottomFeed.setPadding(dp(activity, 12), dp(activity, 9), dp(activity, 12), bottomSafePad);

            // Error recovery card
            final LinearLayout errorCard = new LinearLayout(activity);
            errorCard.setOrientation(LinearLayout.VERTICAL);
            errorCard.setGravity(Gravity.CENTER);
            errorCard.setBackgroundColor(Color.parseColor("#0B0B14"));
            errorCard.setPadding(dp(activity, 24), dp(activity, 24), dp(activity, 24), dp(activity, 24));
            errorCard.setVisibility(View.GONE);

            final TextView errorTitle = new TextView(activity);
            errorTitle.setText("Sayfa yüklenemedi");
            errorTitle.setTextColor(Color.WHITE);
            errorTitle.setTextSize(15f);
            errorTitle.setGravity(Gravity.CENTER);

            final TextView errorDetail = new TextView(activity);
            errorDetail.setTextColor(Color.parseColor("#9CA3AF"));
            errorDetail.setTextSize(12f);
            errorDetail.setGravity(Gravity.CENTER);
            errorDetail.setPadding(0, dp(activity, 6), 0, dp(activity, 16));

            GradientDrawable gradAccent = new GradientDrawable(
                GradientDrawable.Orientation.LEFT_RIGHT,
                new int[]{Color.parseColor("#EC4899"), Color.parseColor("#8B5CF6")}
            );
            gradAccent.setCornerRadius(dp(activity, 20));

            Button retryPageBtn = new Button(activity);
            retryPageBtn.setText("Tekrar Dene");
            retryPageBtn.setAllCaps(false);
            retryPageBtn.setTextColor(Color.WHITE);
            retryPageBtn.setBackground(gradAccent);
            retryPageBtn.setPadding(dp(activity, 20), dp(activity, 8), dp(activity, 20), dp(activity, 8));
            retryPageBtn.setOnClickListener(v -> {
                errorCard.setVisibility(View.GONE);
                webView.loadUrl(currentPage[0]);
            });

            errorCard.addView(errorTitle);
            errorCard.addView(errorDetail);
            errorCard.addView(retryPageBtn);

            // IDM-Style Floating Action Button ("⬇ N Video Yakalandı")
            final Button idmFab = new Button(activity);
            idmFab.setText("⬇ 0 Akış");
            idmFab.setAllCaps(false);
            idmFab.setTextSize(12.5f);
            idmFab.setTextColor(Color.WHITE);
            idmFab.setBackground(makeRoundedBg(Color.parseColor("#252538"), dp(activity, 22), Color.parseColor("#4C4C70"), dp(activity, 1)));
            idmFab.setPadding(dp(activity, 16), 0, dp(activity, 16), 0);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                idmFab.setElevation(dp(activity, 8));
            }
            FrameLayout.LayoutParams fabLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                dp(activity, 44),
                Gravity.BOTTOM | Gravity.END
            );
            fabLp.setMargins(0, 0, dp(activity, 14), dp(activity, 16));
            idmFab.setLayoutParams(fabLp);

            // IDM-Style In-Browser Download Picker Sheet Overlay
            final FrameLayout sheetBackdrop = new FrameLayout(activity);
            sheetBackdrop.setBackgroundColor(Color.parseColor("#B805050A"));
            sheetBackdrop.setVisibility(View.GONE);
            sheetBackdrop.setClickable(true);

            final LinearLayout sheetCard = new LinearLayout(activity);
            sheetCard.setOrientation(LinearLayout.VERTICAL);
            sheetCard.setBackground(makeRoundedBg(Color.parseColor("#11111B"), dp(activity, 18), Color.parseColor("#2D2D46"), dp(activity, 1)));
            sheetCard.setPadding(dp(activity, 12), dp(activity, 12), dp(activity, 12), dp(activity, 12));
            FrameLayout.LayoutParams sheetCardLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM
            );
            sheetCardLp.setMargins(dp(activity, 10), dp(activity, 48), dp(activity, 10), dp(activity, 12));
            sheetCard.setLayoutParams(sheetCardLp);

            LinearLayout sheetHeader = new LinearLayout(activity);
            sheetHeader.setOrientation(LinearLayout.HORIZONTAL);
            sheetHeader.setGravity(Gravity.CENTER_VERTICAL);
            sheetHeader.setPadding(dp(activity, 4), 0, dp(activity, 2), dp(activity, 8));

            LinearLayout sheetTitleBox = new LinearLayout(activity);
            sheetTitleBox.setOrientation(LinearLayout.VERTICAL);
            sheetTitleBox.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

            final TextView sheetTitle = new TextView(activity);
            sheetTitle.setText("Yakalanan Medya");
            sheetTitle.setTextColor(Color.WHITE);
            sheetTitle.setTextSize(14f);
            sheetTitle.setSingleLine(true);
            sheetTitle.setEllipsize(TextUtils.TruncateAt.END);

            final TextView sheetSubTitle = new TextView(activity);
            sheetSubTitle.setTextColor(Color.parseColor("#6EE7B7"));
            sheetSubTitle.setTextSize(11f);
            sheetSubTitle.setSingleLine(true);
            sheetSubTitle.setEllipsize(TextUtils.TruncateAt.END);
            sheetSubTitle.setVisibility(View.GONE);
            sheetSubTitle.setPadding(0, dp(activity, 2), 0, 0);

            sheetTitleBox.addView(sheetTitle);
            sheetTitleBox.addView(sheetSubTitle);

            Button sheetCloseBtn = new Button(activity);
            sheetCloseBtn.setText("✕");
            sheetCloseBtn.setTextSize(13f);
            sheetCloseBtn.setTextColor(Color.parseColor("#D4D4E4"));
            sheetCloseBtn.setBackground(makeRoundedBg(Color.parseColor("#1D1D2C"), dp(activity, 18), Color.parseColor("#32324A"), dp(activity, 1)));
            sheetCloseBtn.setPadding(0, 0, 0, 0);
            sheetCloseBtn.setMinimumWidth(0);
            sheetCloseBtn.setLayoutParams(new LinearLayout.LayoutParams(dp(activity, 40), dp(activity, 40)));

            sheetHeader.addView(sheetTitleBox);
            sheetHeader.addView(sheetCloseBtn);

            final LinearLayout sheetActionsBar = new LinearLayout(activity);
            sheetActionsBar.setOrientation(LinearLayout.HORIZONTAL);
            sheetActionsBar.setPadding(0, 0, 0, dp(activity, 10));

            Button sheetExportAllBtn = new Button(activity);
            sheetExportAllBtn.setText("Tümünü Aktar");
            sheetExportAllBtn.setAllCaps(false);
            sheetExportAllBtn.setSingleLine(true);
            sheetExportAllBtn.setEllipsize(TextUtils.TruncateAt.END);
            sheetExportAllBtn.setTextSize(11.5f);
            sheetExportAllBtn.setTextColor(Color.parseColor("#E9D5FF"));
            sheetExportAllBtn.setBackground(makeRoundedBg(Color.parseColor("#2A1F47"), dp(activity, 12), Color.parseColor("#7C3AED"), dp(activity, 1)));
            sheetExportAllBtn.setPadding(dp(activity, 10), 0, dp(activity, 10), 0);
            sheetExportAllBtn.setMinimumWidth(0);
            LinearLayout.LayoutParams expLp = new LinearLayout.LayoutParams(0, dp(activity, 40), 1f);
            expLp.setMargins(0, 0, dp(activity, 8), 0);
            sheetExportAllBtn.setLayoutParams(expLp);

            Button sheetClearBtn = new Button(activity);
            sheetClearBtn.setText("Listeyi Temizle");
            sheetClearBtn.setAllCaps(false);
            sheetClearBtn.setSingleLine(true);
            sheetClearBtn.setEllipsize(TextUtils.TruncateAt.END);
            sheetClearBtn.setTextSize(11.5f);
            sheetClearBtn.setTextColor(Color.parseColor("#FCA5A5"));
            sheetClearBtn.setBackground(makeRoundedBg(Color.parseColor("#2A161E"), dp(activity, 12), Color.parseColor("#7F1D1D"), dp(activity, 1)));
            sheetClearBtn.setPadding(dp(activity, 10), 0, dp(activity, 10), 0);
            sheetClearBtn.setMinimumWidth(0);
            sheetClearBtn.setLayoutParams(new LinearLayout.LayoutParams(0, dp(activity, 40), 1f));

            sheetActionsBar.addView(sheetExportAllBtn);
            sheetActionsBar.addView(sheetClearBtn);

            int screenHeightPx = activity.getResources().getDisplayMetrics().heightPixels;
            int maxSheetScrollPx = Math.min(dp(activity, 400), Math.max(dp(activity, 210), (int) (screenHeightPx * 0.46f)));
            ScrollView sheetScroll = new ScrollView(activity);
            final LinearLayout sheetList = new LinearLayout(activity);
            sheetList.setOrientation(LinearLayout.VERTICAL);
            sheetScroll.addView(sheetList, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            LinearLayout.LayoutParams scrollLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, maxSheetScrollPx);
            sheetScroll.setLayoutParams(scrollLp);

            sheetCard.addView(sheetHeader);
            sheetCard.addView(sheetActionsBar);
            sheetCard.addView(sheetScroll);
            sheetBackdrop.addView(sheetCard);

            FrameLayout webContainer = new FrameLayout(activity);
            webContainer.addView(webView, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            webContainer.addView(errorCard, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            webContainer.addView(idmFab);
            webContainer.addView(sheetBackdrop, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

            final Map<String, String> hlsChildVideoToAudio = new ConcurrentHashMap<>();
            final Set<String> hlsAudioTrackUrls = Collections.synchronizedSet(new HashSet<>());

            final class SniffSnapshot {
                final List<JSObject> visible = new ArrayList<>();
                int rawCount = 0;
                int mergedSubCount = 0;
                int pairedCount = 0;
                String bestStandaloneAudioUrl = "";
            }

            final java.util.function.Supplier<SniffSnapshot> buildSnapshot = () -> {
                SniffSnapshot snap = new SniffSnapshot();
                boolean hasMasterHls = false;
                synchronized (captured) {
                    snap.rawCount = captured.size();
                    for (JSObject cand : captured.values()) {
                        if (cand.optBoolean("isMasterHls", false)) {
                            hasMasterHls = true;
                        }
                        if ("audio".equals(cand.optString("kind", "")) && !cand.optBoolean("isHls", false)) {
                            if (snap.bestStandaloneAudioUrl.isEmpty()) {
                                snap.bestStandaloneAudioUrl = cand.optString("url", "");
                            }
                        }
                    }
                    for (JSObject cand : captured.values()) {
                        String u = cand.optString("url", "");
                        if (hasMasterHls && (hlsAudioTrackUrls.contains(u) || hlsChildVideoToAudio.containsKey(u))) {
                            snap.mergedSubCount++;
                            continue;
                        }
                        boolean isAudioItem = "audio".equals(cand.optString("kind", ""));
                        boolean isHlsItem = cand.optBoolean("isHls", "M3U8".equalsIgnoreCase(cand.optString("ext", "")));
                        if (!isAudioItem && isHlsItem && (!cand.optString("audioUrl", "").isEmpty() || cand.optBoolean("isMasterHls", false))) {
                            snap.pairedCount++;
                        } else if (!isAudioItem && !isHlsItem && (!cand.optString("audioUrl", "").isEmpty() || !snap.bestStandaloneAudioUrl.isEmpty())) {
                            if (cand.optString("pairedAudioUrl", "").isEmpty() && !snap.bestStandaloneAudioUrl.isEmpty()) {
                                try {
                                    cand.put("pairedAudioUrl", snap.bestStandaloneAudioUrl);
                                } catch (Exception ignored) {}
                            }
                            snap.pairedCount++;
                        }
                        snap.visible.add(cand);
                    }
                }
                if (optSmartRanker) {
                    Collections.sort(snap.visible, (a, b) -> {
                        int pa = a.optBoolean("isMasterHls", false) ? 0
                            : ("audio".equals(a.optString("kind", "")) ? 4
                            : (a.optBoolean("isHls", false) ? 1
                            : ("video".equals(a.optString("kind", "")) ? 2 : 3)));
                        int pb = b.optBoolean("isMasterHls", false) ? 0
                            : ("audio".equals(b.optString("kind", "")) ? 4
                            : (b.optBoolean("isHls", false) ? 1
                            : ("video".equals(b.optString("kind", "")) ? 2 : 3)));
                        if (pa != pb) return Integer.compare(pa, pb);
                        return Long.compare(b.optLong("sizeBytes", 0L), a.optLong("sizeBytes", 0L));
                    });
                }
                return snap;
            };

            final class FinishHelper {
                void complete(final JSObject autoDownloadObj) {
                    if (Looper.myLooper() != Looper.getMainLooper()) {
                        activity.runOnUiThread(() -> complete(autoDownloadObj));
                        return;
                    }
                    if (!resolved.compareAndSet(false, true)) return;
                    try {
                        CookieManager cm = CookieManager.getInstance();
                        if (optEphemeral) {
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                                cm.removeAllCookies(null);
                                cm.flush();
                            } else {
                                //noinspection deprecation
                                cm.removeAllCookie();
                            }
                        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                            cm.flush();
                        }
                    } catch (Throwable ignored) {
                    }
                    SniffSnapshot finalSnap = buildSnapshot.get();
                    JSArray arr = new JSArray();
                    for (JSObject obj : finalSnap.visible) {
                        arr.put(obj);
                    }
                    // 1. Halt active media/renderers BEFORE detaching or destroying WebView
                    try {
                        webView.stopLoading();
                        webView.onPause();
                        webView.loadUrl("about:blank");
                        webView.removeJavascriptInterface("MorphSniffer");
                        webView.setWebChromeClient(null);
                        webView.setWebViewClient(new WebViewClient() {
                            @Override
                            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                                return true;
                            }
                        });
                    } catch (Throwable ignored) {
                    }
                    // 2. Dismiss dialog first so Window tears down cleanly before WebView destruction
                    if (dialog.isShowing()) {
                        try {
                            dialog.dismiss();
                        } catch (Throwable ignored) {
                        }
                    }
                    // 3. Detach WebView from its parent container before asynchronous destroy()
                    try {
                        ViewParent vp = webView.getParent();
                        if (vp instanceof ViewGroup) {
                            ((ViewGroup) vp).removeView(webView);
                        }
                        webView.removeAllViews();
                    } catch (Throwable ignored) {
                    }
                    new Handler(Looper.getMainLooper()).postDelayed(() -> {
                        try {
                            webView.destroy();
                        } catch (Throwable ignored) {
                        }
                    }, 300L);

                    JSObject res = new JSObject();
                    res.put("streams", arr);
                    res.put("blockedCount", blockedTrackerCount.get());
                    if (autoDownloadObj != null) {
                        res.put("autoDownloadStream", autoDownloadObj);
                    }
                    call.resolve(res);
                }
            }
            final FinishHelper finishHelper = new FinishHelper();

            final Handler uiHandler = new Handler(Looper.getMainLooper());
            final Runnable[] refreshSheetRef = new Runnable[1];
            final Runnable[] refreshSheetImmediateRef = new Runnable[1];
            final AtomicBoolean fabRefreshScheduled = new AtomicBoolean(false);
            final AtomicBoolean sheetRefreshScheduled = new AtomicBoolean(false);

            final Runnable applyFabUi = () -> {
                fabRefreshScheduled.set(false);
                if (resolved.get() || activity.isFinishing() || activity.isDestroyed()) return;
                final SniffSnapshot snap = buildSnapshot.get();
                final int count = snap.visible.size();
                if (count > 0) {
                    idmFab.setText("⬇ " + count + " Akış");
                    GradientDrawable activeFabBg = new GradientDrawable(
                        GradientDrawable.Orientation.LEFT_RIGHT,
                        new int[]{Color.parseColor("#10B981"), Color.parseColor("#059669")}
                    );
                    activeFabBg.setCornerRadius(dp(activity, 22));
                    activeFabBg.setStroke(dp(activity, 1), Color.parseColor("#6EE7B7"));
                    idmFab.setBackground(activeFabBg);
                    bottomFeed.setText("Yakalandı (" + count + ") • Akışlar hazır");
                    bottomFeed.setTextColor(Color.parseColor("#6EE7B7"));
                } else {
                    idmFab.setText("⬇ 0 Akış");
                    idmFab.setBackground(makeRoundedBg(Color.parseColor("#252538"), dp(activity, 22), Color.parseColor("#4C4C70"), dp(activity, 1)));
                    bottomFeed.setText("Canlı yakalayıcı hazır • Videoyu oynat, akışlar anında algılanır.");
                    bottomFeed.setTextColor(Color.parseColor("#9CA3AF"));
                }
                if (sheetOpen.get() && refreshSheetRef[0] != null) {
                    refreshSheetRef[0].run();
                }
            };

            final Runnable updateFabUi = () -> {
                if (resolved.get()) return;
                if (fabRefreshScheduled.compareAndSet(false, true)) {
                    uiHandler.postDelayed(applyFabUi, 180L);
                }
            };

            final class SniffCardHolder {
                final LinearLayout card;
                final TextView typeIconsTv;
                final TextView badgeTv;
                final TextView metaTv;
                final TextView titleTv;
                final LinearLayout varGrid;
                final Button dlBtn;
                final Button copyBtn;
                JSObject currentItem;
                String itemUrl = "";
                String autoPairedAudio = "";
                boolean isAudioOnly = false;
                boolean isHls = false;
                String lastIcons = "";
                String lastBadge = "";
                String lastBadgeTheme = "";
                String lastMeta = "";
                String lastTitle = "";
                String lastDlLabel = "";
                String lastVarSig = "";

                SniffCardHolder(LinearLayout card, TextView typeIconsTv, TextView badgeTv, TextView metaTv, TextView titleTv, LinearLayout varGrid, Button dlBtn, Button copyBtn) {
                    this.card = card;
                    this.typeIconsTv = typeIconsTv;
                    this.badgeTv = badgeTv;
                    this.metaTv = metaTv;
                    this.titleTv = titleTv;
                    this.varGrid = varGrid;
                    this.dlBtn = dlBtn;
                    this.copyBtn = copyBtn;
                }
            }
            final LinkedHashMap<String, SniffCardHolder> sheetCardCache = new LinkedHashMap<>();
            final TextView[] emptyStateTvRef = new TextView[1];

            final Runnable applySheetUpdate = () -> {
                sheetRefreshScheduled.set(false);
                if (resolved.get() || activity.isFinishing() || activity.isDestroyed()) return;

                final SniffSnapshot snap = buildSnapshot.get();
                final List<JSObject> snapshot = snap.visible;
                final String bestStandaloneAudioUrl = snap.bestStandaloneAudioUrl;

                sheetTitle.setText("Yakalanan Akışlar (" + snapshot.size() + ")");
                if (!snapshot.isEmpty()) {
                    sheetSubTitle.setText(snapshot.size() + " akış hazır · İndirmek için seç");
                    sheetSubTitle.setVisibility(View.VISIBLE);
                } else {
                    sheetSubTitle.setVisibility(View.GONE);
                }
                sheetActionsBar.setVisibility(snapshot.isEmpty() ? View.GONE : View.VISIBLE);

                if (snapshot.isEmpty()) {
                    for (SniffCardHolder h : sheetCardCache.values()) {
                        sheetList.removeView(h.card);
                    }
                    sheetCardCache.clear();
                    if (emptyStateTvRef[0] == null) {
                        TextView emptyTv = new TextView(activity);
                        emptyTv.setText("Henüz medya yakalanmadı.\nSayfadaki videoyu oynatın; MP4, M3U8 ve ses akışları burada boyutlarıyla listelenir.");
                        emptyTv.setTextColor(Color.parseColor("#9CA3AF"));
                        emptyTv.setTextSize(12.5f);
                        emptyTv.setPadding(dp(activity, 8), dp(activity, 24), dp(activity, 8), dp(activity, 24));
                        emptyTv.setGravity(Gravity.CENTER);
                        emptyStateTvRef[0] = emptyTv;
                    }
                    if (emptyStateTvRef[0].getParent() == null) {
                        sheetList.addView(emptyStateTvRef[0]);
                    }
                    return;
                }

                if (emptyStateTvRef[0] != null && emptyStateTvRef[0].getParent() == sheetList) {
                    sheetList.removeView(emptyStateTvRef[0]);
                }

                Set<String> keepUrls = new HashSet<>();
                for (JSObject item : snapshot) {
                    String u = item.optString("url", "");
                    if (!u.isEmpty()) keepUrls.add(u);
                }
                Iterator<Map.Entry<String, SniffCardHolder>> cacheIt = sheetCardCache.entrySet().iterator();
                while (cacheIt.hasNext()) {
                    Map.Entry<String, SniffCardHolder> entry = cacheIt.next();
                    if (!keepUrls.contains(entry.getKey())) {
                        sheetList.removeView(entry.getValue().card);
                        cacheIt.remove();
                    }
                }

                for (int idx = 0; idx < snapshot.size(); idx++) {
                    final JSObject item = snapshot.get(idx);
                    final String itemUrl = item.optString("url", "");
                    final String itemKind = item.optString("kind", "video");
                    final boolean isAudioOnly = "audio".equals(itemKind);
                    final String ext = item.optString("ext", "MP4");
                    final String pageTitleVal = item.optString("pageTitle", "");
                    final String rawLabel = item.optString("label", "Medya");
                    final String displayTitle = (!pageTitleVal.isEmpty() && isGenericStreamLabel(rawLabel)) ? pageTitleVal : rawLabel;
                    final String srcFrame = item.optString("sourceFrame", "WebView");
                    final long sizeBytes = item.optLong("sizeBytes", 0L);
                    final String probeState = item.optString("probeState", "probing");
                    final boolean isHls = item.optBoolean("isHls", "M3U8".equalsIgnoreCase(ext));
                    final int durSec = item.optInt("durationSec", 0);
                    final String itemAudioUrl = item.optString("audioUrl", "");
                    final String autoPairedAudio = (!isHls && !isAudioOnly && itemAudioUrl.isEmpty() && !bestStandaloneAudioUrl.isEmpty())
                        ? bestStandaloneAudioUrl
                        : itemAudioUrl;
                    String hostStr = "";
                    try {
                        String h = Uri.parse(itemUrl).getHost();
                        if (h != null) hostStr = h;
                    } catch (Exception ignored) {
                    }

                    SniffCardHolder holder = sheetCardCache.get(itemUrl);
                    if (holder == null) {
                        LinearLayout card = new LinearLayout(activity);
                        card.setOrientation(LinearLayout.VERTICAL);
                        card.setBackground(makeRoundedBg(Color.parseColor("#181826"), dp(activity, 12), Color.parseColor("#2C2C44"), dp(activity, 1)));
                        card.setPadding(dp(activity, 10), dp(activity, 9), dp(activity, 10), dp(activity, 9));
                        LinearLayout.LayoutParams cardLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                        cardLp.setMargins(0, 0, 0, dp(activity, 8));
                        card.setLayoutParams(cardLp);

                        LinearLayout topRow = new LinearLayout(activity);
                        topRow.setOrientation(LinearLayout.HORIZONTAL);
                        topRow.setGravity(Gravity.CENTER_VERTICAL);

                        TextView typeIconsTv = new TextView(activity);
                        typeIconsTv.setTextSize(11f);
                        typeIconsTv.setTextColor(Color.WHITE);
                        typeIconsTv.setPadding(dp(activity, 5), dp(activity, 1), dp(activity, 5), dp(activity, 1));
                        LinearLayout.LayoutParams iconsLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                        iconsLp.setMargins(0, 0, dp(activity, 5), 0);
                        typeIconsTv.setLayoutParams(iconsLp);

                        TextView badgeTv = new TextView(activity);
                        badgeTv.setTextSize(10f);
                        badgeTv.setPadding(dp(activity, 6), dp(activity, 2), dp(activity, 6), dp(activity, 2));
                        LinearLayout.LayoutParams badgeLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                        badgeLp.setMargins(0, 0, dp(activity, 7), 0);
                        badgeTv.setLayoutParams(badgeLp);

                        TextView metaTv = new TextView(activity);
                        metaTv.setTextSize(10.5f);
                        metaTv.setTextColor(Color.parseColor("#9CA3AF"));
                        metaTv.setSingleLine(true);
                        metaTv.setEllipsize(TextUtils.TruncateAt.END);
                        metaTv.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

                        topRow.addView(typeIconsTv);
                        topRow.addView(badgeTv);
                        topRow.addView(metaTv);

                        TextView titleTv = new TextView(activity);
                        titleTv.setTextColor(Color.parseColor("#F3F4F6"));
                        titleTv.setTextSize(12f);
                        titleTv.setSingleLine(true);
                        titleTv.setEllipsize(TextUtils.TruncateAt.END);
                        titleTv.setPadding(0, dp(activity, 5), 0, dp(activity, 7));

                        LinearLayout varGrid = new LinearLayout(activity);
                        varGrid.setOrientation(LinearLayout.VERTICAL);
                        varGrid.setPadding(0, 0, 0, dp(activity, 5));
                        varGrid.setVisibility(View.GONE);

                        LinearLayout actRow = new LinearLayout(activity);
                        actRow.setOrientation(LinearLayout.HORIZONTAL);

                        Button dlBtn = new Button(activity);
                        dlBtn.setAllCaps(false);
                        dlBtn.setSingleLine(true);
                        dlBtn.setEllipsize(TextUtils.TruncateAt.END);
                        dlBtn.setTextSize(11.5f);
                        dlBtn.setTextColor(Color.WHITE);
                        GradientDrawable dlBg = new GradientDrawable(
                            GradientDrawable.Orientation.LEFT_RIGHT,
                            new int[]{Color.parseColor("#EC4899"), Color.parseColor("#8B5CF6")}
                        );
                        dlBg.setCornerRadius(dp(activity, 10));
                        dlBtn.setBackground(dlBg);
                        dlBtn.setPadding(dp(activity, 10), 0, dp(activity, 10), 0);
                        dlBtn.setMinimumWidth(0);
                        LinearLayout.LayoutParams dlLp = new LinearLayout.LayoutParams(0, dp(activity, 42), 1f);
                        dlLp.setMargins(0, 0, dp(activity, 6), 0);
                        dlBtn.setLayoutParams(dlLp);

                        Button copyBtn = new Button(activity);
                        copyBtn.setText("⧉");
                        copyBtn.setContentDescription("URL Kopyala");
                        copyBtn.setAllCaps(false);
                        copyBtn.setSingleLine(true);
                        copyBtn.setTextSize(14f);
                        copyBtn.setTextColor(Color.parseColor("#D4D4E4"));
                        copyBtn.setBackground(makeRoundedBg(Color.parseColor("#232336"), dp(activity, 10), Color.parseColor("#3B3B58"), dp(activity, 1)));
                        copyBtn.setPadding(0, 0, 0, 0);
                        copyBtn.setMinimumWidth(0);
                        copyBtn.setLayoutParams(new LinearLayout.LayoutParams(dp(activity, 44), dp(activity, 42)));

                        actRow.addView(dlBtn);
                        actRow.addView(copyBtn);
                        card.addView(topRow);
                        card.addView(titleTv);
                        card.addView(varGrid);
                        card.addView(actRow);

                        holder = new SniffCardHolder(card, typeIconsTv, badgeTv, metaTv, titleTv, varGrid, dlBtn, copyBtn);
                        final SniffCardHolder boundHolder = holder;
                        dlBtn.setOnClickListener(view -> {
                            JSObject targetObj = boundHolder.currentItem;
                            if (targetObj == null) return;
                            if (!boundHolder.autoPairedAudio.isEmpty() && !boundHolder.isHls && !boundHolder.isAudioOnly) {
                                try {
                                    targetObj.put("pairedAudioUrl", boundHolder.autoPairedAudio);
                                } catch (Exception ignored) {}
                            }
                            finishHelper.complete(targetObj);
                        });
                        copyBtn.setOnClickListener(view -> {
                            try {
                                ClipboardManager cb = (ClipboardManager) activity.getSystemService(Context.CLIPBOARD_SERVICE);
                                if (cb != null) {
                                    cb.setPrimaryClip(ClipData.newPlainText("Morph Stream URL", boundHolder.itemUrl));
                                    bottomFeed.setText("URL kopyalandı: " + boundHolder.lastTitle);
                                }
                            } catch (Exception ignored) {
                            }
                        });
                        sheetCardCache.put(itemUrl, holder);
                    }

                    holder.currentItem = item;
                    holder.itemUrl = itemUrl;
                    holder.autoPairedAudio = autoPairedAudio;
                    holder.isAudioOnly = isAudioOnly;
                    holder.isHls = isHls;

                    final boolean isFileOnly = "file".equals(itemKind);
                    final boolean hasMediaWithAudio = !isAudioOnly && !isFileOnly && (
                        isHls ||
                        !autoPairedAudio.isEmpty() ||
                        item.optBoolean("isMasterHls", false) ||
                        !itemUrl.toLowerCase(Locale.ROOT).contains("videoonly")
                    );
                    final String iconTxt = isAudioOnly ? "🔊" : isFileOnly ? "📄" : (hasMediaWithAudio ? "🎬🔊" : "🎬");
                    final String themeKey = isAudioOnly ? "aud" : isHls ? "hls" : "vid";
                    if (!iconTxt.equals(holder.lastIcons) || !themeKey.equals(holder.lastBadgeTheme)) {
                        holder.typeIconsTv.setText(iconTxt);
                        holder.typeIconsTv.setBackground(makeRoundedBg(
                            isAudioOnly ? Color.parseColor("#1E3A8A") : isHls ? Color.parseColor("#064E3B") : Color.parseColor("#252538"),
                            dp(activity, 6),
                            isAudioOnly ? Color.parseColor("#3B82F6") : isHls ? Color.parseColor("#10B981") : Color.parseColor("#4C4C70"),
                            dp(activity, 1)
                        ));
                        holder.lastIcons = iconTxt;
                    }

                    final String badgeTxt = isAudioOnly ? (isHls ? "HLS SES" : "SES") : (isHls ? "HLS" : ext);
                    if (!badgeTxt.equals(holder.lastBadge) || !themeKey.equals(holder.lastBadgeTheme)) {
                        holder.badgeTv.setText(badgeTxt);
                        holder.badgeTv.setTextColor(
                            isAudioOnly
                                ? Color.parseColor("#93C5FD")
                                : isHls
                                    ? Color.parseColor("#6EE7B7")
                                    : Color.parseColor("#E9D5FF")
                        );
                        holder.badgeTv.setBackground(makeRoundedBg(
                            isAudioOnly ? Color.parseColor("#1E3A8A") : isHls ? Color.parseColor("#064E3B") : Color.parseColor("#3B0764"),
                            dp(activity, 6),
                            isAudioOnly ? Color.parseColor("#3B82F6") : isHls ? Color.parseColor("#10B981") : Color.parseColor("#A855F7"),
                            dp(activity, 1)
                        ));
                        holder.lastBadge = badgeTxt;
                        holder.lastBadgeTheme = themeKey;
                    }

                    StringBuilder metaSb = new StringBuilder();
                    if (sizeBytes > 0) metaSb.append(formatBytesReadable(sizeBytes));
                    else if (isHls) metaSb.append(isAudioOnly ? "Ses Akışı" : "HLS→MP4");
                    else if ("probing".equals(probeState)) metaSb.append(isAudioOnly ? "Ses İzi" : "Boyut ölçülüyor");
                    else metaSb.append(isAudioOnly ? "Ses İzi" : "Akış hazır");
                    if (!autoPairedAudio.isEmpty() && !isHls && !isAudioOnly) {
                        metaSb.append(" · Akış");
                    }
                    if (durSec > 0) {
                        metaSb.append(" · ").append(durSec / 60).append(":").append(String.format(Locale.US, "%02d", durSec % 60));
                    }
                    metaSb.append(" · ").append(srcFrame);
                    String metaStr = metaSb.toString();
                    if (!metaStr.equals(holder.lastMeta)) {
                        holder.metaTv.setText(metaStr);
                        holder.lastMeta = metaStr;
                    }

                    String titleStr = displayTitle + (hostStr.isEmpty() ? "" : "  (" + hostStr + ")");
                    if (!titleStr.equals(holder.lastTitle)) {
                        holder.titleTv.setText(titleStr);
                        holder.lastTitle = titleStr;
                    }

                    JSONArray variantsArr = item.optJSONArray("variants");
                    StringBuilder varSigSb = new StringBuilder();
                    if (variantsArr != null && variantsArr.length() > 0) {
                        int maxShow = Math.min(6, variantsArr.length());
                        for (int vi = 0; vi < maxShow; vi++) {
                            JSONObject vObj = variantsArr.optJSONObject(vi);
                            if (vObj != null) {
                                varSigSb.append(vObj.optString("label", "")).append("|").append(vObj.optString("url", "")).append(";");
                            }
                        }
                    }
                    String varSig = varSigSb.toString();
                    if (!varSig.equals(holder.lastVarSig)) {
                        holder.lastVarSig = varSig;
                        holder.varGrid.removeAllViews();
                        if (variantsArr != null && variantsArr.length() > 0) {
                            int maxShow = Math.min(6, variantsArr.length());
                            LinearLayout curVarRow = null;
                            final SniffCardHolder boundH = holder;
                            for (int vi = 0; vi < maxShow; vi++) {
                                JSONObject vObj = variantsArr.optJSONObject(vi);
                                if (vObj == null) continue;
                                final String vLabel = vObj.optString("label", "HD");
                                final String vUrl = vObj.optString("url", "");
                                final String vAudioUrl = vObj.optString("audioUrl", itemAudioUrl);
                                if (vUrl.isEmpty()) continue;
                                if (vi % 3 == 0) {
                                    curVarRow = new LinearLayout(activity);
                                    curVarRow.setOrientation(LinearLayout.HORIZONTAL);
                                    LinearLayout.LayoutParams rowLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                                    rowLp.setMargins(0, 0, 0, dp(activity, 5));
                                    curVarRow.setLayoutParams(rowLp);
                                    holder.varGrid.addView(curVarRow);
                                }
                                Button vBtn = new Button(activity);
                                vBtn.setText("⬇ " + vLabel);
                                vBtn.setAllCaps(false);
                                vBtn.setSingleLine(true);
                                vBtn.setEllipsize(TextUtils.TruncateAt.END);
                                vBtn.setTextSize(11f);
                                vBtn.setTextColor(Color.WHITE);
                                vBtn.setBackground(makeRoundedBg(Color.parseColor("#065F46"), dp(activity, 8), Color.parseColor("#10B981"), dp(activity, 1)));
                                vBtn.setPadding(dp(activity, 6), 0, dp(activity, 6), 0);
                                vBtn.setMinimumWidth(0);
                                LinearLayout.LayoutParams vLp = new LinearLayout.LayoutParams(0, dp(activity, 36), 1f);
                                if (vi % 3 != 2) vLp.setMargins(0, 0, dp(activity, 6), 0);
                                vBtn.setLayoutParams(vLp);
                                vBtn.setOnClickListener(view -> {
                                    JSObject curSrc = boundH.currentItem != null ? boundH.currentItem : item;
                                    String pt = curSrc.optString("pageTitle", "");
                                    String baseLbl = curSrc.optString("label", "Medya");
                                    JSObject variantPick = new JSObject();
                                    variantPick.put("url", vUrl);
                                    variantPick.put("kind", "stream");
                                    variantPick.put("ext", "M3U8");
                                    variantPick.put("isHls", true);
                                    if (vAudioUrl != null && !vAudioUrl.isEmpty()) {
                                        variantPick.put("audioUrl", vAudioUrl);
                                    }
                                    if (!pt.isEmpty()) {
                                        variantPick.put("pageTitle", pt);
                                    }
                                    variantPick.put("label", (!pt.isEmpty() ? pt : baseLbl) + " (" + vLabel + ")");
                                    variantPick.put("referer", curSrc.optString("referer", currentPage[0]));
                                    variantPick.put("origin", curSrc.optString("origin", ""));
                                    variantPick.put("cookie", curSrc.optString("cookie", ""));
                                    variantPick.put("userAgent", curSrc.optString("userAgent", activeUa[0]));
                                    variantPick.put("frameUrl", curSrc.optString("frameUrl", currentPage[0]));
                                    variantPick.put("sourceFrame", "Akış-" + vLabel);
                                    finishHelper.complete(variantPick);
                                });
                                curVarRow.addView(vBtn);
                            }
                            holder.varGrid.setVisibility(View.VISIBLE);
                        } else {
                            holder.varGrid.setVisibility(View.GONE);
                        }
                    }

                    String dlLabel = isAudioOnly
                        ? "⬇ Sesi İndir"
                        : isHls
                            ? "⬇ Akışı İndir (MP4)"
                            : (!autoPairedAudio.isEmpty() ? "⬇ Akışı İndir" : "⬇ Hızlı İndir");
                    if (!dlLabel.equals(holder.lastDlLabel)) {
                        holder.dlBtn.setText(dlLabel);
                        holder.lastDlLabel = dlLabel;
                    }

                    // Position card cleanly without wiping existing siblings unless order actually changed
                    int existingPos = sheetList.indexOfChild(holder.card);
                    if (existingPos != idx) {
                        if (existingPos >= 0) {
                            sheetList.removeViewAt(existingPos);
                        }
                        int targetIdx = Math.min(idx, sheetList.getChildCount());
                        sheetList.addView(holder.card, targetIdx);
                    }
                }
            };

            refreshSheetImmediateRef[0] = applySheetUpdate;
            refreshSheetRef[0] = () -> {
                if (resolved.get()) return;
                if (sheetRefreshScheduled.compareAndSet(false, true)) {
                    uiHandler.postDelayed(applySheetUpdate, 140L);
                }
            };

            final java.util.function.Consumer<String> applyCapturedPageTitle = (rawPageTitle) -> {
                final String cleaned = cleanSnifferPageTitle(rawPageTitle);
                if (cleaned.isEmpty()) return;
                if (cleaned.equals(currentPageTitle[0])) return;
                currentPageTitle[0] = cleaned;
                boolean updatedAny = false;
                synchronized (captured) {
                    for (JSObject c : captured.values()) {
                        try {
                            String prevPt = c.optString("pageTitle", "");
                            if (prevPt.isEmpty() || !prevPt.equals(cleaned)) {
                                c.put("pageTitle", cleaned);
                                updatedAny = true;
                            }
                            String curLbl = c.optString("label", "");
                            if (isGenericStreamLabel(curLbl)) {
                                c.put("label", cleaned);
                                updatedAny = true;
                            }
                        } catch (Exception ignored) {
                        }
                    }
                }
                if (updatedAny) {
                    updateFabUi.run();
                }
            };

            // Async background prober: verifies real MIME/size, rejects HTML junk, parses HLS resolution variants + audio tracks!
            final class StreamRecorder {
                void record(
                    final String reqUrl,
                    final String kind,
                    final String ext,
                    final String referer,
                    final String origin,
                    final String frameUrl,
                    final String sourceFrame
                ) {
                    if (resolved.get()) return;
                    if (reqUrl == null || !reqUrl.startsWith("http")) return;
                    if (isLikelyAdOrRedirectUrl(reqUrl) && !isHostInAllowlist(reqUrl, allowlistHosts)) return;
                    final String effUa = activeUa[0];
                    String singleUrlCookie = "";
                    if (!optDualCookies) {
                        try {
                            String sc = CookieManager.getInstance().getCookie(reqUrl);
                            if (sc != null) singleUrlCookie = sc;
                        } catch (Exception ignored) {
                        }
                    }
                    final String effCookie = optDualCookies ? getMergedCookieForUrl(reqUrl, referer) : singleUrlCookie;
                    final String pathPart = Uri.parse(reqUrl).getLastPathSegment();
                    final String rawLabel = (pathPart != null && !pathPart.isEmpty()) ? pathPart : (ext + " Stream");
                    final String pageTitleSnap = currentPageTitle[0];
                    final String label = (!pageTitleSnap.isEmpty() && isGenericStreamLabel(rawLabel)) ? pageTitleSnap : rawLabel;
                    final boolean initiallyHls = "M3U8".equalsIgnoreCase(ext);
                    final boolean urlAudioHint = looksLikeAudioOnlyUrl(reqUrl);
                    final String effInitialKind = (!initiallyHls && urlAudioHint) ? "audio" : kind;
                    final String effInitialExt = (!initiallyHls && urlAudioHint && "MP4".equalsIgnoreCase(ext)) ? "M4A" : ext;

                    final JSObject item = new JSObject();
                    item.put("url", reqUrl);
                    item.put("kind", effInitialKind);
                    item.put("ext", effInitialExt);
                    item.put("isHls", initiallyHls);
                    item.put("label", label);
                    if (!pageTitleSnap.isEmpty()) {
                        item.put("pageTitle", pageTitleSnap);
                    }
                    item.put("probeState", initiallyHls ? "done" : "probing");
                    item.put("referer", referer);
                    item.put("origin", origin != null ? origin : "");
                    item.put("cookie", effCookie);
                    item.put("userAgent", effUa);
                    item.put("frameUrl", frameUrl);
                    item.put("sourceFrame", sourceFrame);
                    if (hlsAudioTrackUrls.contains(reqUrl)) {
                        item.put("kind", "audio");
                    } else if (hlsChildVideoToAudio.containsKey(reqUrl)) {
                        item.put("audioUrl", hlsChildVideoToAudio.get(reqUrl));
                    }
                    synchronized (captured) {
                        if (resolved.get() || captured.containsKey(reqUrl)) return;
                        captured.put(reqUrl, item);
                    }
                    updateFabUi.run();

                    // Background lightweight IDM probe (uses cached WebView #EXTM3U if available to prevent duplicate CDN 429 hits)
                    if (!snifferProbeExecutor.isShutdown() && !resolved.get()) {
                        snifferProbeExecutor.execute(() -> {
                            if (resolved.get()) return;
                            HttpURLConnection conn = null;
                            boolean probeRemoved = false;
                            boolean probeSucceeded = false;
                            try {
                                if (initiallyHls) {
                                    Thread.sleep(220L);
                                }
                                if (resolved.get()) return;

                                String headTxt = optManifestCache ? getCachedHlsManifest(reqUrl) : null;
                                boolean detectedHls = initiallyHls || (headTxt != null && headTxt.trim().startsWith("#EXTM3U"));
                                String ctRaw = detectedHls ? "application/vnd.apple.mpegurl" : "";
                                long totalLen = 0L;
                                String finalProbeUrl = reqUrl;
                                String mp4TrackKind = "";

                                if (headTxt == null) {
                                    Map<String, String> pHdr = new HashMap<>();
                                    if (!initiallyHls) {
                                        pHdr.put("Range", "bytes=0-16383");
                                    }
                                    if (origin != null && !origin.isEmpty()) pHdr.put("Origin", origin);
                                    if (!effCookie.isEmpty()) pHdr.put("Cookie", effCookie);
                                    RedirectResult rr = openFollowingRedirectsEx("GET", reqUrl, referer, effUa, pHdr, 10000);
                                    conn = rr.conn;
                                    finalProbeUrl = rr.finalUrl;
                                    if (resolved.get()) return;
                                    ctRaw = conn.getContentType() != null ? conn.getContentType().toLowerCase(Locale.ROOT) : "";
                                    final int code = conn.getResponseCode();

                                    // Discard HTML/JSON/CSS/JS false positives immediately!
                                    if (
                                        ctRaw.contains("text/html") ||
                                        ctRaw.contains("application/xhtml") ||
                                        ctRaw.contains("application/json") ||
                                        ctRaw.contains("javascript") ||
                                        ctRaw.contains("text/css")
                                    ) {
                                        synchronized (captured) {
                                            captured.remove(reqUrl);
                                        }
                                        probeRemoved = true;
                                        return;
                                    }

                                    if (code == HttpURLConnection.HTTP_PARTIAL) {
                                        String cr = conn.getHeaderField("Content-Range");
                                        if (cr != null && cr.contains("/")) {
                                            String tot = cr.substring(cr.lastIndexOf('/') + 1).trim();
                                            if (!"*".equals(tot)) {
                                                try { totalLen = Long.parseLong(tot); } catch (Exception ignored) {}
                                            }
                                        }
                                    }
                                    if (totalLen <= 0) {
                                        long cl = conn.getContentLengthLong();
                                        if (cl > 0) totalLen = cl;
                                    }

                                    detectedHls = initiallyHls || ctRaw.contains("mpegurl");
                                    byte[] sniffBuf = new byte[detectedHls ? (512 * 1024) : 16384];
                                    int readTotal = 0;
                                    boolean hitEof = false;
                                    try (InputStream in = conn.getInputStream()) {
                                        int n;
                                        while (readTotal < sniffBuf.length) {
                                            n = in.read(sniffBuf, readTotal, sniffBuf.length - readTotal);
                                            if (n < 0) {
                                                hitEof = true;
                                                break;
                                            }
                                            if (n > 0) readTotal += n;
                                        }
                                    } catch (Exception ignored) {
                                    }

                                    if (isHtmlHeadBytes(sniffBuf, readTotal, ctRaw)) {
                                        synchronized (captured) {
                                            captured.remove(reqUrl);
                                        }
                                        probeRemoved = true;
                                        return;
                                    }

                                    headTxt = readTotal > 0 ? new String(sniffBuf, 0, readTotal, StandardCharsets.UTF_8) : "";
                                    if (headTxt.trim().startsWith("#EXTM3U")) {
                                        detectedHls = true;
                                        if (hitEof && optManifestCache) {
                                            putCachedHlsManifest(reqUrl, headTxt);
                                            if (!finalProbeUrl.equals(reqUrl)) {
                                                putCachedHlsManifest(finalProbeUrl, headTxt);
                                            }
                                        }
                                    }

                                    // Discard tiny non-HLS sub-40KB probes (usually tracking pixels or icon blobs)
                                    if (!detectedHls && totalLen > 0 && totalLen < 40_000L && !ctRaw.startsWith("audio/") && !urlAudioHint) {
                                        synchronized (captured) {
                                            captured.remove(reqUrl);
                                        }
                                        probeRemoved = true;
                                        return;
                                    }
                                    if (resolved.get()) return;

                                    mp4TrackKind = !detectedHls ? sniffMp4TrackKind(sniffBuf, readTotal) : "";
                                }

                                if (resolved.get()) return;

                                synchronized (captured) {
                                    JSObject existing = captured.get(reqUrl);
                                    if (existing != null) {
                                        if (totalLen > 0) existing.put("sizeBytes", totalLen);
                                        if (!ctRaw.isEmpty()) existing.put("mimeType", ctRaw.split(";")[0].trim());
                                        String ptNow = currentPageTitle[0];
                                        if (!ptNow.isEmpty() && existing.optString("pageTitle", "").isEmpty()) {
                                            existing.put("pageTitle", ptNow);
                                            if (isGenericStreamLabel(existing.optString("label", ""))) {
                                                existing.put("label", ptNow);
                                            }
                                        }
                                        if (detectedHls) {
                                            existing.put("ext", "M3U8");
                                            existing.put("kind", hlsAudioTrackUrls.contains(reqUrl) ? "audio" : "stream");
                                            existing.put("isHls", true);
                                        } else if (ctRaw.startsWith("audio/") || "audio".equals(mp4TrackKind) || urlAudioHint) {
                                            existing.put("kind", "audio");
                                            String aExt = extFromMimeSimple(ctRaw);
                                            if (!aExt.isEmpty()) existing.put("ext", aExt.replace(".", "").toUpperCase(Locale.ROOT));
                                            else if (urlAudioHint) existing.put("ext", "M4A");
                                        } else if (ctRaw.startsWith("video/") || "video".equals(mp4TrackKind)) {
                                            existing.put("kind", "video");
                                            String vExt = extFromMimeSimple(ctRaw);
                                            if (!vExt.isEmpty()) existing.put("ext", vExt.replace(".", "").toUpperCase(Locale.ROOT));
                                        }

                                        if (detectedHls && headTxt != null && headTxt.contains("#EXT")) {
                                            String[] lines = headTxt.split("\\r?\\n");
                                            double durAcc = 0;
                                            Map<String, String> audioByGroup = new HashMap<>();
                                            String defaultAudioUrl = "";
                                            boolean foundDefaultAudio = false;
                                            boolean hasStreamInf = false;
                                            boolean hasAudioSegments = false;
                                            boolean hasVideoSegments = false;

                                            for (String rawL : lines) {
                                                String l = rawL.trim();
                                                String upperL = l.toUpperCase(Locale.ROOT);
                                                if (upperL.startsWith("#EXT-X-MEDIA:") && upperL.contains("TYPE=AUDIO") && l.contains("URI=\"")) {
                                                    String aUri = parseHlsAttr(l, "URI");
                                                    String grp = parseHlsAttr(l, "GROUP-ID");
                                                    if (!aUri.isEmpty()) {
                                                        try {
                                                            String absAudio = resolveRelativeUrl(finalProbeUrl, aUri);
                                                            hlsAudioTrackUrls.add(absAudio);
                                                            JSObject childAudio = captured.get(absAudio);
                                                            if (childAudio != null) {
                                                                childAudio.put("kind", "audio");
                                                            }
                                                            if (!grp.isEmpty() && !audioByGroup.containsKey(grp)) {
                                                                audioByGroup.put(grp, absAudio);
                                                            }
                                                            if (upperL.contains("DEFAULT=YES")) {
                                                                defaultAudioUrl = absAudio;
                                                                foundDefaultAudio = true;
                                                            } else if (!foundDefaultAudio && (defaultAudioUrl.isEmpty() || upperL.contains("AUTOSELECT=YES"))) {
                                                                defaultAudioUrl = absAudio;
                                                            }
                                                        } catch (Exception ignored) {}
                                                    }
                                                }
                                            }

                                            JSArray vars = new JSArray();
                                            for (int li = 0; li < lines.length; li++) {
                                                String ln = lines[li].trim();
                                                String upperLn = ln.toUpperCase(Locale.ROOT);
                                                if (ln.startsWith("#EXTINF:")) {
                                                    try {
                                                        durAcc += Double.parseDouble(ln.substring(8).split(",")[0].trim());
                                                    } catch (Exception ignored) {}
                                                } else if (upperLn.startsWith("#EXT-X-STREAM-INF:")) {
                                                    hasStreamInf = true;
                                                    int nextIdx = li + 1;
                                                    while (nextIdx < lines.length && (lines[nextIdx].trim().isEmpty() || lines[nextIdx].trim().startsWith("#"))) {
                                                        nextIdx++;
                                                    }
                                                    String nextL = (nextIdx < lines.length) ? lines[nextIdx].trim() : "";
                                                    if (!nextL.isEmpty() && !nextL.startsWith("#")) {
                                                        try {
                                                            String absVar = resolveRelativeUrl(finalProbeUrl, nextL);
                                                            String resLbl = "";
                                                            String resAttr = parseHlsAttr(ln, "RESOLUTION");
                                                            if (resAttr.contains("x")) {
                                                                resLbl = resAttr.split("x")[1] + "p";
                                                            }
                                                            long bwVal = 0;
                                                            String bwAttr = parseHlsAttr(ln, "BANDWIDTH");
                                                            if (!bwAttr.isEmpty()) {
                                                                try { bwVal = Long.parseLong(bwAttr); } catch (Exception ignored) {}
                                                            }
                                                            if (resLbl.isEmpty()) {
                                                                resLbl = bwVal > 0 ? (bwVal / 1000) + "k" : ("Akış " + (vars.length() + 1));
                                                            }
                                                            String audioGrp = parseHlsAttr(ln, "AUDIO");
                                                            String pairedAud = (!audioGrp.isEmpty() && audioByGroup.containsKey(audioGrp))
                                                                ? audioByGroup.get(audioGrp)
                                                                : defaultAudioUrl;

                                                            JSObject vObj = new JSObject();
                                                            vObj.put("label", resLbl);
                                                            vObj.put("url", absVar);
                                                            if (bwVal > 0) vObj.put("bandwidth", bwVal);
                                                            if (pairedAud != null && !pairedAud.isEmpty()) {
                                                                vObj.put("audioUrl", pairedAud);
                                                                hlsChildVideoToAudio.put(absVar, pairedAud);
                                                                JSObject childVid = captured.get(absVar);
                                                                if (childVid != null) childVid.put("audioUrl", pairedAud);
                                                            } else {
                                                                hlsChildVideoToAudio.putIfAbsent(absVar, "");
                                                            }
                                                            vars.put(vObj);
                                                        } catch (Exception ignored) {}
                                                    }
                                                } else if (!ln.isEmpty() && !ln.startsWith("#")) {
                                                    String segL = ln.split("\\?")[0].toLowerCase(Locale.ROOT);
                                                    if (segL.endsWith(".aac") || segL.endsWith(".mp3") || segL.endsWith(".m4a")) {
                                                        hasAudioSegments = true;
                                                    } else if (segL.endsWith(".ts") || segL.endsWith(".m4s") || segL.endsWith(".mp4")) {
                                                        hasVideoSegments = true;
                                                    }
                                                }
                                            }
                                            if (durAcc > 0) existing.put("durationSec", (int) Math.round(durAcc));
                                            if (hasStreamInf && vars.length() > 0) {
                                                existing.put("isMasterHls", true);
                                                if (!defaultAudioUrl.isEmpty()) existing.put("audioUrl", defaultAudioUrl);
                                                existing.put("variants", vars);
                                            } else if (!hasStreamInf && (hlsAudioTrackUrls.contains(reqUrl) || (hasAudioSegments && !hasVideoSegments) || urlAudioHint)) {
                                                existing.put("kind", "audio");
                                                existing.put("ext", "M3U8");
                                            }
                                        }
                                        existing.put("probeState", "done");
                                        probeSucceeded = true;
                                    }
                                }
                            } catch (Exception ignored) {
                            } finally {
                                if (conn != null) conn.disconnect();
                                if (!probeRemoved && !probeSucceeded && !resolved.get()) {
                                    synchronized (captured) {
                                        JSObject existing = captured.get(reqUrl);
                                        if (existing != null) {
                                            try {
                                                existing.put("probeState", "failed");
                                            } catch (Exception ignored2) {}
                                        }
                                    }
                                }
                                if (!resolved.get()) {
                                    updateFabUi.run();
                                }
                            }
                        });
                    }
                }
            }
            final StreamRecorder recorder = new StreamRecorder();

            final class SnifferJsBridge {
                @JavascriptInterface
                public void reportPageTitle(String rawTitle) {
                    if (resolved.get()) return;
                    applyCapturedPageTitle.accept(rawTitle);
                }

                @JavascriptInterface
                public void reportStream(String rawStreamUrl, String kindHint, String extHint, String pageRef) {
                    reportStreamBody(rawStreamUrl, kindHint, extHint, pageRef, null);
                }

                @JavascriptInterface
                public void reportStreamBody(String rawStreamUrl, String kindHint, String extHint, String pageRef, String bodyText) {
                    if (resolved.get()) return;
                    if (rawStreamUrl == null || !rawStreamUrl.startsWith("http")) return;
                    if (optManifestCache && bodyText != null && !bodyText.isEmpty()) {
                        putCachedHlsManifest(rawStreamUrl, bodyText);
                    }
                    String cleanExt = (extHint != null && !extHint.isEmpty()) ? extHint.toUpperCase(Locale.ROOT) : "M3U8";
                    String cleanKind = (kindHint != null && !kindHint.isEmpty()) ? kindHint : "stream";
                    String frameRef = (pageRef != null && pageRef.startsWith("http")) ? pageRef : (!lastSubFrameUrl[0].isEmpty() ? lastSubFrameUrl[0] : currentPage[0]);
                    String originStr = "";
                    try {
                        Uri u = Uri.parse(frameRef);
                        if (u.getScheme() != null && u.getHost() != null) {
                            originStr = u.getScheme() + "://" + u.getHost();
                        }
                    } catch (Exception ignored) {
                    }
                    recorder.record(rawStreamUrl, cleanKind, cleanExt, frameRef, originStr, frameRef, "JS-Spy");
                }
            }
            webView.addJavascriptInterface(new SnifferJsBridge(), "MorphSniffer");

            webView.setWebChromeClient(new WebChromeClient() {
                @Override
                public void onProgressChanged(WebView view, int newProgress) {
                    if (resolved.get()) return;
                    loadBar.setProgress(newProgress);
                    loadBar.setVisibility(newProgress >= 100 ? View.INVISIBLE : View.VISIBLE);
                }

                @Override
                public void onReceivedTitle(WebView view, String title) {
                    if (resolved.get()) return;
                    applyCapturedPageTitle.accept(title);
                }

                @Override
                public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                    return false;
                }
            });

            // [Roadmap 4] Native WebView DownloadListener captures direct download links (Content-Disposition / binary files)
            webView.setDownloadListener(new DownloadListener() {
                @Override
                public void onDownloadStart(String dlUrl, String userAgent, String contentDisposition, String mimetype, long contentLength) {
                    if (resolved.get() || dlUrl == null || !dlUrl.matches("(?i)^https?://.+")) return;
                    String mimeLow = mimetype != null ? mimetype.toLowerCase(Locale.ROOT) : "";
                    String kind = mimeLow.startsWith("audio/") ? "audio"
                        : mimeLow.startsWith("video/") ? "video"
                        : mimeLow.startsWith("image/") ? "image"
                        : (dlUrl.toLowerCase(Locale.ROOT).contains(".m3u8") ? "stream" : "file");
                    String ext = "";
                    if (contentDisposition != null && !contentDisposition.isEmpty()) {
                        String cdName = extractFilenameFromContentDisposition(contentDisposition);
                        int dot = cdName.lastIndexOf('.');
                        if (dot > 0 && dot < cdName.length() - 1) {
                            ext = cdName.substring(dot + 1).toUpperCase(Locale.ROOT);
                        }
                    }
                    if (ext.isEmpty()) {
                        String guessed = extFromMimeSimple(mimeLow).replace(".", "").toUpperCase(Locale.ROOT);
                        ext = !guessed.isEmpty() ? guessed : "FILE";
                    }
                    String refPage = currentPage[0] != null ? currentPage[0] : "";
                    String origStr = "";
                    try {
                        Uri u = Uri.parse(refPage);
                        if (u.getScheme() != null && u.getHost() != null) {
                            origStr = u.getScheme() + "://" + u.getHost();
                        }
                    } catch (Exception ignored) {
                    }
                    final String extFinal = ext;
                    recorder.record(dlUrl, kind, ext, refPage, origStr, refPage, "DownloadListener");
                    activity.runOnUiThread(() -> {
                        if (!resolved.get()) {
                            bottomFeed.setText("İndirme bağlantısı yakalandı (" + extFinal + ")");
                        }
                    });
                }
            });

            webView.setWebViewClient(new WebViewClient() {
                @Override
                public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                    if (resolved.get()) {
                        return true;
                    }
                    activity.runOnUiThread(() -> {
                        if (resolved.get()) return;
                        try {
                            bottomFeed.setText("Tarayıcı işleyici bellek sınırına ulaştı; yeniden denenebilir.");
                            errorDetail.setText("Tarayıcı işleyici kapandı. Yeniden yükleyin veya yakalanan akışı indirin.");
                            errorCard.setVisibility(View.VISIBLE);
                        } catch (Throwable ignored) {
                        }
                    });
                    return true;
                }

                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    if (resolved.get()) return true;
                    String reqUrl = request != null && request.getUrl() != null ? request.getUrl().toString() : "";
                    if (isLikelyAdOrRedirectUrl(reqUrl)) {
                        activity.runOnUiThread(() -> {
                            if (!resolved.get()) bottomFeed.setText("Reklam/yönlendirme engellendi");
                        });
                        return true;
                    }
                    return false;
                }

                @Override
                public void onPageStarted(WebView view, String url, Bitmap favicon) {
                    if (resolved.get()) return;
                    if (url != null && url.startsWith("http") && !isLikelyAdOrRedirectUrl(url)) {
                        if (!url.equals(currentPage[0])) {
                            currentPageTitle[0] = "";
                        }
                        currentPage[0] = url;
                        final String displayUrl = url;
                        activity.runOnUiThread(() -> {
                            if (!resolved.get() && !urlInput.hasFocus()) urlInput.setText(displayUrl);
                        });
                    }
                    super.onPageStarted(view, url, favicon);
                }

                @Override
                public void onPageFinished(WebView view, String url) {
                    if (resolved.get()) return;
                    if (url != null && url.startsWith("http") && !isLikelyAdOrRedirectUrl(url)) {
                        currentPage[0] = url;
                        final String displayUrl = url;
                        activity.runOnUiThread(() -> {
                            if (!resolved.get() && !urlInput.hasFocus()) urlInput.setText(displayUrl);
                        });
                    }
                    applyCapturedPageTitle.accept(view.getTitle());
                    // Enhanced IDM JS-Spy: hooks fetch, XHR, HTMLMediaElement src/play, captures clean page title & deduplicates polling
                    String spyJs =
                        "(function(){" +
                        "var repTitle=function(){try{if(!window.MorphSniffer||!window.MorphSniffer.reportPageTitle)return;var og=document.querySelector('meta[property=\"og:title\"],meta[name=\"twitter:title\"]');var h1=document.querySelector('h1');var t=(og&&og.getAttribute('content'))||(h1&&h1.textContent)||document.title||'';t=String(t).trim();if(t&&t!==window.__morphLastTitle){window.__morphLastTitle=t;window.MorphSniffer.reportPageTitle(t);}}catch(e){}};" +
                        "repTitle();" +
                        "if(window.__morphSpyLoaded)return;window.__morphSpyLoaded=true;" +
                        "window.__morphSeenUrls=window.__morphSeenUrls||{};" +
                        "var rep=function(u,k,e,b){try{if(u&&typeof u==='string'&&u.indexOf('http')===0&&window.MorphSniffer){var sig=u+'|'+(b?'1':'0');if(window.__morphSeenUrls[sig])return;window.__morphSeenUrls[sig]=1;repTitle();if(b&&window.MorphSniffer.reportStreamBody){window.MorphSniffer.reportStreamBody(u,k,e,location.href,b);}else{window.MorphSniffer.reportStream(u,k,e,location.href);}}}catch(x){}};" +
                        "var origFetch=window.fetch;" +
                        "if(origFetch){window.fetch=function(){var arg=arguments[0];var u=(typeof arg==='string')?arg:(arg&&arg.url?arg.url:'');" +
                        "return origFetch.apply(this,arguments).then(function(r){try{var ct=(r.headers&&r.headers.get('content-type'))||'';" +
                        "var ru=r.url||u||'';" +
                        "if(ct.indexOf('mpegurl')!==-1){if(r.clone){r.clone().text().then(function(t){rep(ru,'stream','M3U8',(t&&t.trim().indexOf('#EXTM3U')===0&&t.length<=1500000)?t:null);}).catch(function(){rep(ru,'stream','M3U8');});}else{rep(ru,'stream','M3U8');}}" +
                        "else if(ct.indexOf('dash+xml')!==-1){" +
                        (optManifestCache
                            ? "if(r.clone){r.clone().text().then(function(t){rep(ru,'stream','MPD',(t&&t.length<=262144)?t:null);}).catch(function(){rep(ru,'stream','MPD');});}else{rep(ru,'stream','MPD');}}"
                            : "rep(ru,'stream','MPD');}") +
                        "else if(ct.indexOf('video/')===0){rep(ru,'video','MP4');}" +
                        "else if(ct.indexOf('audio/')===0){rep(ru,'audio','MP3');}" +
                        "else if(ru&&ru.indexOf('.ts')===-1&&ru.indexOf('.m4s')===-1&&(ct.indexOf('text')!==-1||ct.indexOf('octet-stream')!==-1||ru.indexOf('master')!==-1||ru.indexOf('playlist')!==-1)){" +
                        "r.clone().text().then(function(t){if(t&&t.trim().indexOf('#EXTM3U')===0)rep(ru,'stream','M3U8',t.length<=1500000?t:null);}).catch(function(){});}}catch(x){}return r;});};}" +
                        "var origOpen=XMLHttpRequest.prototype.open;var origSend=XMLHttpRequest.prototype.send;" +
                        "XMLHttpRequest.prototype.open=function(m,u){this.__mUrl=u;return origOpen.apply(this,arguments);};" +
                        "XMLHttpRequest.prototype.send=function(){this.addEventListener('load',function(){try{var ru=this.responseURL||this.__mUrl||'';" +
                        "var ct=(this.getResponseHeader&&this.getResponseHeader('content-type'))||'';" +
                        "var rt=(typeof this.responseText==='string')?this.responseText:'';" +
                        "var hasM3u=rt&&rt.trim().indexOf('#EXTM3U')===0;" +
                        "var hasMpd=ct.indexOf('dash+xml')!==-1||(rt&&rt.indexOf('<MPD')!==-1);" +
                        "if(ct.indexOf('mpegurl')!==-1||hasM3u){rep(ru,'stream','M3U8',(hasM3u&&rt.length<=1500000)?rt:null);}" +
                        (optManifestCache ? "else if(hasMpd){rep(ru,'stream','MPD',(rt&&rt.length<=262144)?rt:null);}" : "else if(hasMpd){rep(ru,'stream','MPD');}") +
                        "}catch(x){}});return origSend.apply(this,arguments);};" +
                        "var scanMedia=function(){try{repTitle();document.querySelectorAll('video,audio,source').forEach(function(el){var s=el.currentSrc||el.src||el.getAttribute('src');if(s&&s.indexOf('http')===0){var isA=el.tagName==='AUDIO';var isH=s.indexOf('.m3u8')!==-1;var isD=s.indexOf('.mpd')!==-1;rep(s,(isH||isD)?'stream':(isA?'audio':'video'),isH?'M3U8':(isD?'MPD':(isA?'MP3':'MP4')));}});" +
                        (optDomGrabber
                            ? "document.querySelectorAll('meta[property=\"og:video\"],meta[property=\"og:video:secure_url\"],meta[property=\"og:video:url\"]').forEach(function(m){var c=m.getAttribute('content');if(c&&c.indexOf('http')===0){var isH=c.indexOf('.m3u8')!==-1;rep(c,isH?'stream':'video',isH?'M3U8':'MP4');}});" +
                              "document.querySelectorAll('script[type=\"application/ld+json\"]').forEach(function(sc){try{var j=JSON.parse(sc.textContent||'{}');var cu=j.contentUrl||(j.video&&j.video.contentUrl);if(typeof cu==='string'&&cu.indexOf('http')===0){var isH=cu.indexOf('.m3u8')!==-1;rep(cu,isH?'stream':'video',isH?'M3U8':'MP4');}}catch(e){}});"
                            : "") +
                        "}catch(x){}};" +
                        "scanMedia();setInterval(scanMedia,1500);" +
                        "})();";
                    view.evaluateJavascript(spyJs, null);
                    super.onPageFinished(view, url);
                }

                @Override
                public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                    if (resolved.get()) return;
                    if (request == null || !request.isForMainFrame()) {
                        return;
                    }
                    String failingUrl = request.getUrl() != null ? request.getUrl().toString() : "";
                    if (isLikelyAdOrRedirectUrl(failingUrl)) {
                        activity.runOnUiThread(() -> {
                            if (resolved.get()) return;
                            bottomFeed.setText("Engellenen yönlendirme atlandı");
                            if (view.canGoBack()) view.goBack();
                        });
                        return;
                    }
                    CharSequence desc = (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && error != null)
                        ? error.getDescription()
                        : "Bağlantı hatası";
                    final String descStr = String.valueOf(desc);
                    activity.runOnUiThread(() -> {
                        if (resolved.get()) return;
                        errorDetail.setText(descStr);
                        errorCard.setVisibility(View.VISIBLE);
                    });
                }

                @Override
                public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                    if (resolved.get()) return null;
                    try {
                        String reqUrl = request.getUrl() != null ? request.getUrl().toString() : "";
                        if (!reqUrl.startsWith("http")) {
                            return super.shouldInterceptRequest(view, request);
                        }
                        if (isLikelyAdOrRedirectUrl(reqUrl) && !isHostInAllowlist(reqUrl, allowlistHosts)) {
                            if (optAdBlockShield && !request.isForMainFrame()) {
                                blockedTrackerCount.incrementAndGet();
                                return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
                            }
                            return super.shouldInterceptRequest(view, request);
                        }
                        if (optFullHeaders && request.getRequestHeaders() != null) {
                            JSObject existingObj = captured.get(reqUrl);
                            if (existingObj != null && !existingObj.has("extraHeaders")) {
                                JSObject cloned = new JSObject();
                                for (Map.Entry<String, String> en : request.getRequestHeaders().entrySet()) {
                                    String ek = en.getKey() != null ? en.getKey() : "";
                                    String kl = ek.toLowerCase(Locale.ROOT);
                                    if (kl.equals("authorization") || kl.startsWith("x-auth") || kl.startsWith("x-token") || kl.startsWith("x-signature") || kl.equals("x-requested-with")) {
                                        cloned.put(ek, en.getValue() != null ? en.getValue() : "");
                                    }
                                }
                                if (cloned.length() > 0) existingObj.put("extraHeaders", cloned);
                            }
                        }
                        String fullLower = reqUrl.toLowerCase(Locale.ROOT);
                        String lower = reqUrl.split("\\?")[0].toLowerCase(Locale.ROOT);
                        Map<String, String> hdrs = request.getRequestHeaders();
                        String acceptHdr = "";
                        String rangeHdr = "";
                        String refHdr = "";
                        String originHdr = "";
                        if (hdrs != null) {
                            for (Map.Entry<String, String> en : hdrs.entrySet()) {
                                String k = en.getKey() != null ? en.getKey().toLowerCase(Locale.ROOT) : "";
                                String v = en.getValue() != null ? en.getValue() : "";
                                if ("accept".equals(k)) acceptHdr = v.toLowerCase(Locale.ROOT);
                                else if ("range".equals(k)) rangeHdr = v.toLowerCase(Locale.ROOT);
                                else if ("referer".equals(k)) refHdr = v;
                                else if ("origin".equals(k)) originHdr = v;
                            }
                        }

                        if (
                            !request.isForMainFrame() &&
                            (acceptHdr.contains("text/html") || fullLower.contains("embed") || fullLower.contains("player") || fullLower.contains("iframe"))
                        ) {
                            lastSubFrameUrl[0] = reqUrl;
                        }

                        boolean isSegmentOrStatic =
                            lower.endsWith(".ts") || lower.endsWith(".m4s") || lower.endsWith(".key") ||
                            lower.endsWith(".js") || lower.endsWith(".css") || lower.endsWith(".woff") ||
                            lower.endsWith(".woff2") || lower.endsWith(".ttf") || lower.endsWith(".vtt") ||
                            lower.endsWith(".srt") || lower.endsWith(".svg") || lower.endsWith(".ico");
                        boolean isStaticImage =
                            lower.endsWith(".png") || lower.endsWith(".jpg") || lower.endsWith(".jpeg") ||
                            lower.endsWith(".webp") || lower.endsWith(".gif");

                        // IDM's #1 universal detector: Range: bytes=... request for ANY video/audio stream regardless of URL format!
                        boolean isRangeMediaRequest =
                            !request.isForMainFrame() &&
                            !isSegmentOrStatic &&
                            !isStaticImage &&
                            !acceptHdr.contains("text/html") &&
                            rangeHdr.startsWith("bytes=");

                        boolean extensionlessStream =
                            !request.isForMainFrame() &&
                            !isSegmentOrStatic &&
                            !isStaticImage &&
                            !acceptHdr.contains("text/html") &&
                            (lower.endsWith("/master") || lower.endsWith("/index"));

                        boolean matchesMediaPattern =
                            !isSegmentOrStatic &&
                            !isStaticImage &&
                            (lower.endsWith(".m3u8") ||
                                lower.endsWith(".m3u") ||
                                lower.endsWith(".mpd") ||
                                lower.endsWith(".mp4") ||
                                lower.endsWith(".webm") ||
                                lower.endsWith(".mov") ||
                                lower.endsWith(".mkv") ||
                                lower.endsWith(".mp3") ||
                                lower.endsWith(".m4a") ||
                                lower.endsWith(".aac") ||
                                lower.endsWith(".ogg") ||
                                fullLower.contains(".m3u8") ||
                                fullLower.contains(".mp4?") ||
                                fullLower.contains("/hls") ||
                                fullLower.contains("playlist") ||
                                fullLower.contains("manifest") ||
                                fullLower.contains("master.txt") ||
                                fullLower.contains("master.m3u") ||
                                fullLower.contains("chunklist") ||
                                fullLower.contains("videoplayback") ||
                                fullLower.contains("mime=video") ||
                                fullLower.contains("mime=audio") ||
                                extensionlessStream ||
                                isRangeMediaRequest);

                        if (matchesMediaPattern) {
                            String ext = "MP4";
                            String kind = "video";
                            if (
                                fullLower.contains("m3u8") ||
                                lower.endsWith(".m3u") ||
                                fullLower.contains("/hls") ||
                                fullLower.contains("playlist") ||
                                fullLower.contains("master.txt") ||
                                fullLower.contains("master.m3u") ||
                                fullLower.contains("chunklist") ||
                                extensionlessStream
                            ) {
                                ext = "M3U8";
                                kind = "stream";
                            } else if (fullLower.contains(".mpd") || fullLower.contains("manifest")) {
                                ext = "MPD";
                                kind = "stream";
                            } else if (
                                lower.endsWith(".mp3") || lower.endsWith(".m4a") ||
                                lower.endsWith(".aac") || lower.endsWith(".ogg") ||
                                fullLower.contains("mime=audio")
                            ) {
                                ext = lower.contains(".") ? lower.substring(lower.lastIndexOf('.') + 1).toUpperCase(Locale.ROOT) : "M4A";
                                if (ext.length() > 5) ext = "M4A";
                                kind = "audio";
                            } else if (lower.contains(".")) {
                                String tail = lower.substring(lower.lastIndexOf('.') + 1);
                                if (tail.length() <= 5 && tail.matches("[a-z0-9]+")) ext = tail.toUpperCase(Locale.ROOT);
                            }

                            String referer = !refHdr.isEmpty()
                                ? refHdr
                                : (!lastSubFrameUrl[0].isEmpty() ? lastSubFrameUrl[0] : currentPage[0]);
                            String frameUrl = !lastSubFrameUrl[0].isEmpty() ? lastSubFrameUrl[0] : referer;
                            String srcTag = isRangeMediaRequest
                                ? "Range"
                                : (!request.isForMainFrame() ? "iframe" : "WebView");
                            recorder.record(reqUrl, kind, ext, referer, originHdr, frameUrl, srcTag);
                        }
                    } catch (Exception ignored) {
                    }
                    return super.shouldInterceptRequest(view, request);
                }
            });

            urlInput.setOnEditorActionListener((tv, actionId, event) -> {
                if (actionId == EditorInfo.IME_ACTION_GO || actionId == EditorInfo.IME_ACTION_DONE) {
                    String typed = urlInput.getText() != null ? urlInput.getText().toString().trim() : "";
                    if (!typed.isEmpty()) {
                        String target = typed.startsWith("http://") || typed.startsWith("https://")
                            ? typed
                            : (typed.contains(".") && !typed.contains(" ") ? ("https://" + typed) : ("https://duckduckgo.com/?q=" + Uri.encode(typed)));
                        errorCard.setVisibility(View.GONE);
                        webView.loadUrl(target);
                        try {
                            InputMethodManager imm = (InputMethodManager) activity.getSystemService(Context.INPUT_METHOD_SERVICE);
                            if (imm != null) imm.hideSoftInputFromWindow(urlInput.getWindowToken(), 0);
                        } catch (Exception ignored) {
                        }
                        urlInput.clearFocus();
                    }
                    return true;
                }
                return false;
            });

            desktopBtn.setOnClickListener(v -> {
                boolean nextDesk = !desktopMode.get();
                desktopMode.set(nextDesk);
                activeUa[0] = nextDesk ? desktopUa : mobileUa;
                webView.getSettings().setUserAgentString(activeUa[0]);
                desktopBtn.setText(nextDesk ? "PC" : "Mob");
                desktopBtn.setTextColor(nextDesk ? Color.parseColor("#6EE7B7") : Color.parseColor("#C4B5FD"));
                bottomFeed.setText(nextDesk ? "Masaüstü (PC) modu aktif — sayfa yenileniyor…" : "Mobil mod aktif — sayfa yenileniyor…");
                webView.reload();
            });

            idmFab.setOnClickListener(v -> {
                sheetOpen.set(true);
                if (refreshSheetImmediateRef[0] != null) refreshSheetImmediateRef[0].run();
                sheetBackdrop.setVisibility(View.VISIBLE);
            });
            sheetBackdrop.setOnClickListener(v -> {
                sheetOpen.set(false);
                sheetBackdrop.setVisibility(View.GONE);
            });
            sheetCard.setOnClickListener(v -> {
                // Prevent backdrop dismiss when tapping inside sheet
            });
            sheetCloseBtn.setOnClickListener(v -> {
                sheetOpen.set(false);
                sheetBackdrop.setVisibility(View.GONE);
            });
            sheetClearBtn.setOnClickListener(v -> {
                synchronized (captured) {
                    captured.clear();
                }
                if (refreshSheetImmediateRef[0] != null) refreshSheetImmediateRef[0].run();
                applyFabUi.run();
                bottomFeed.setText("Yakalanan liste temizlendi.");
            });
            sheetExportAllBtn.setOnClickListener(v -> finishHelper.complete(null));

            backBtn.setOnClickListener(v -> {
                if (sheetOpen.get()) {
                    sheetOpen.set(false);
                    sheetBackdrop.setVisibility(View.GONE);
                    return;
                }
                errorCard.setVisibility(View.GONE);
                if (webView.canGoBack()) webView.goBack();
            });
            reloadBtn.setOnClickListener(v -> {
                errorCard.setVisibility(View.GONE);
                webView.reload();
            });
            closeBtn.setOnClickListener(v -> finishHelper.complete(null));
            dialog.setOnCancelListener(d -> finishHelper.complete(null));
            dialog.setOnDismissListener(d -> finishHelper.complete(null));

            root.addView(bar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            root.addView(loadBar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(activity, 3)));
            root.addView(webContainer, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
            if (showStatusBar) {
                root.addView(bottomFeed, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            }
            dialog.setContentView(root);
            dialog.show();
            webView.loadUrl(startUrl);
        });
    }

    @PluginMethod
    public void previewMediaStream(PluginCall call) {
        String url = call.getString("url", "");
        if (url == null || url.trim().isEmpty()) {
            call.reject("URL is required");
            return;
        }
        final String streamUrl = url.trim();
        final String title = call.getString("title", "Önizleme");
        final String referer = call.getString("referer", "");
        final String ua = call.getString("userAgent", "");
        final Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable");
            return;
        }

        activity.runOnUiThread(() -> {
            final Dialog dialog = new Dialog(activity);
            activeDialogs.add(new WeakReference<>(dialog));
            dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
            if (dialog.getWindow() != null) {
                dialog.getWindow().setBackgroundDrawableResource(android.R.color.transparent);
            }

            LinearLayout card = new LinearLayout(activity);
            card.setOrientation(LinearLayout.VERTICAL);
            card.setBackground(makeRoundedBg(Color.parseColor("#0D0D16"), dp(activity, 18), Color.parseColor("#2A2A3E"), dp(activity, 1)));
            card.setPadding(dp(activity, 12), dp(activity, 12), dp(activity, 12), dp(activity, 12));

            LinearLayout header = new LinearLayout(activity);
            header.setOrientation(LinearLayout.HORIZONTAL);
            header.setGravity(Gravity.CENTER_VERTICAL);
            header.setPadding(dp(activity, 4), 0, 0, dp(activity, 10));

            TextView titleTv = new TextView(activity);
            titleTv.setText(title);
            titleTv.setTextColor(Color.WHITE);
            titleTv.setTextSize(13f);
            titleTv.setSingleLine(true);
            titleTv.setEllipsize(TextUtils.TruncateAt.END);
            titleTv.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

            Button closeBtn = new Button(activity);
            closeBtn.setText("✕");
            closeBtn.setTextColor(Color.parseColor("#A1A1B5"));
            closeBtn.setBackground(makeRoundedBg(Color.parseColor("#181826"), dp(activity, 15), Color.parseColor("#2A2A3E"), dp(activity, 1)));
            closeBtn.setPadding(0, 0, 0, 0);
            closeBtn.setLayoutParams(new LinearLayout.LayoutParams(dp(activity, 30), dp(activity, 30)));

            header.addView(titleTv);
            header.addView(closeBtn);

            FrameLayout playerBox = new FrameLayout(activity);
            playerBox.setBackgroundColor(Color.BLACK);

            final VideoView videoView = new VideoView(activity);
            final ProgressBar spinner = new ProgressBar(activity);
            final TextView errText = new TextView(activity);
            errText.setTextColor(Color.parseColor("#FDA4AF"));
            errText.setTextSize(12f);
            errText.setGravity(Gravity.CENTER);
            errText.setPadding(dp(activity, 16), dp(activity, 16), dp(activity, 16), dp(activity, 16));
            errText.setVisibility(View.GONE);

            FrameLayout.LayoutParams vLp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(activity, 230));
            vLp.gravity = Gravity.CENTER;
            FrameLayout.LayoutParams sLp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            sLp.gravity = Gravity.CENTER;

            playerBox.addView(videoView, vLp);
            playerBox.addView(spinner, sLp);
            playerBox.addView(errText, vLp);

            MediaController mc = new MediaController(activity);
            mc.setAnchorView(videoView);
            videoView.setMediaController(mc);

            Map<String, String> headers = new HashMap<>();
            headers.put("User-Agent", (ua != null && !ua.trim().isEmpty()) ? ua.trim() : USER_AGENT);
            if (referer != null && !referer.trim().isEmpty()) {
                headers.put("Referer", referer.trim());
            }
            try {
                String cookies = CookieManager.getInstance().getCookie(streamUrl);
                if (cookies != null && !cookies.isEmpty()) {
                    headers.put("Cookie", cookies);
                }
            } catch (Exception ignored) {
            }

            videoView.setOnPreparedListener(mp -> {
                spinner.setVisibility(View.GONE);
                videoView.start();
            });
            videoView.setOnErrorListener((mp, what, extra) -> {
                spinner.setVisibility(View.GONE);
                errText.setText("Akış önizlemesi oynatılamadı (format/DRM veya bağlantı hatası).");
                errText.setVisibility(View.VISIBLE);
                return true;
            });

            closeBtn.setOnClickListener(v -> dialog.dismiss());
            dialog.setOnDismissListener(d -> {
                try {
                    videoView.stopPlayback();
                } catch (Exception ignored) {
                }
            });

            card.addView(header);
            card.addView(playerBox, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(activity, 230)));

            dialog.setContentView(card);
            if (dialog.getWindow() != null) {
                dialog.getWindow().setLayout(
                    Math.round(activity.getResources().getDisplayMetrics().widthPixels * 0.92f),
                    ViewGroup.LayoutParams.WRAP_CONTENT
                );
            }
            dialog.show();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                videoView.setVideoURI(Uri.parse(streamUrl), headers);
            } else {
                videoView.setVideoURI(Uri.parse(streamUrl));
            }

            JSObject res = new JSObject();
            res.put("opened", true);
            call.resolve(res);
        });
    }

    @PluginMethod
    public void openDownloadedFile(PluginCall call) {
        String rawUri = call.getString("uriOrPath", "");
        String mimeHint = call.getString("mimeType", "");
        if (rawUri == null || rawUri.trim().isEmpty()) {
            call.reject("uriOrPath is required");
            return;
        }
        Context appCtx = getContext().getApplicationContext();
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable");
            return;
        }
        try {
            String trimmed = rawUri.trim();
            Uri targetUri;
            String resolvedMime = (mimeHint != null && !mimeHint.trim().isEmpty()) ? mimeHint.trim() : null;

            if (trimmed.startsWith("content://")) {
                targetUri = Uri.parse(trimmed);
                if (resolvedMime == null) {
                    resolvedMime = appCtx.getContentResolver().getType(targetUri);
                }
            } else {
                String fsPath = trimmed.startsWith("file://") ? Uri.parse(trimmed).getPath() : trimmed;
                if (fsPath == null || fsPath.isEmpty()) {
                    call.reject("Invalid file path");
                    return;
                }
                File f = new File(fsPath);
                if (!f.exists()) {
                    call.reject("Dosya bulunamadı: " + f.getName());
                    return;
                }
                if (resolvedMime == null) {
                    resolvedMime = guessMimeFromFile(f.getName());
                }
                try {
                    targetUri = androidx.core.content.FileProvider.getUriForFile(
                        appCtx,
                        appCtx.getPackageName() + ".fileprovider",
                        f
                    );
                } catch (IllegalArgumentException notCovered) {
                    File openDir = new File(appCtx.getCacheDir(), "morph-open");
                    if (!openDir.exists()) openDir.mkdirs();
                    File staged = new File(openDir, f.getName());
                    try (InputStream in = new FileInputStream(f); OutputStream out = new FileOutputStream(staged)) {
                        byte[] buf = new byte[64 * 1024];
                        int len;
                        while ((len = in.read(buf)) > 0) out.write(buf, 0, len);
                    }
                    targetUri = androidx.core.content.FileProvider.getUriForFile(
                        appCtx,
                        appCtx.getPackageName() + ".fileprovider",
                        staged
                    );
                }
            }

            if (resolvedMime == null || resolvedMime.isEmpty()) {
                resolvedMime = "*/*";
            }

            android.content.Intent viewIntent = new android.content.Intent(android.content.Intent.ACTION_VIEW);
            viewIntent.setDataAndType(targetUri, resolvedMime);
            viewIntent.addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION | android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
            android.content.Intent chooser = android.content.Intent.createChooser(viewIntent, "Dosyayı Aç");
            chooser.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
            activity.startActivity(chooser);

            JSObject res = new JSObject();
            res.put("opened", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Dosya açılamadı: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void openDownloadsFolder(PluginCall call) {
        Activity activity = getActivity();
        Context appCtx = getContext() != null ? getContext().getApplicationContext() : null;
        if (activity == null || appCtx == null) {
            call.reject("Activity unavailable");
            return;
        }
        File morphDir = getPublicMorphDir(appCtx);
        try {
            // Open Download/Morph directly in Android Files app (matches getPublicMorphDir)
            Uri docDirUri = Uri.parse(
                "content://com.android.externalstorage.documents/document/primary%3ADownload%2FMorph"
            );
            android.content.Intent safIntent = new android.content.Intent(android.content.Intent.ACTION_VIEW);
            safIntent.setDataAndType(docDirUri, "vnd.android.document/directory");
            safIntent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK | android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
            activity.startActivity(safIntent);
            JSObject res = new JSObject();
            res.put("opened", true);
            res.put("path", morphDir.getAbsolutePath());
            call.resolve(res);
            return;
        } catch (Exception ignoredSaf) {
        }
        try {
            android.content.Intent folderIntent = new android.content.Intent(android.content.Intent.ACTION_VIEW);
            folderIntent.setDataAndType(Uri.fromFile(morphDir), "resource/folder");
            folderIntent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
            activity.startActivity(folderIntent);
            JSObject res = new JSObject();
            res.put("opened", true);
            res.put("path", morphDir.getAbsolutePath());
            call.resolve(res);
            return;
        } catch (Exception ignoredFolder) {
        }
        try {
            android.content.Intent dlIntent = new android.content.Intent(android.app.DownloadManager.ACTION_VIEW_DOWNLOADS);
            dlIntent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
            activity.startActivity(dlIntent);
            JSObject res = new JSObject();
            res.put("opened", true);
            res.put("path", morphDir.getAbsolutePath());
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Klasör açılamadı: " + e.getMessage(), e);
        }
    }

    private static long parseRetryAfterMs(HttpURLConnection conn) {
        if (conn == null) return 0L;
        String ra = conn.getHeaderField("Retry-After");
        if (ra == null || ra.trim().isEmpty()) return 0L;
        String trimmed = ra.trim();
        try {
            long sec = Long.parseLong(trimmed);
            if (sec > 0) return Math.min(120_000L, Math.max(500L, sec * 1000L));
        } catch (NumberFormatException ignored) {
        }
        try {
            java.text.SimpleDateFormat fmt = new java.text.SimpleDateFormat("EEE, dd MMM yyyy HH:mm:ss zzz", Locale.US);
            fmt.setTimeZone(java.util.TimeZone.getTimeZone("GMT"));
            java.util.Date parsed = fmt.parse(trimmed);
            if (parsed != null) {
                long delta = parsed.getTime() - System.currentTimeMillis();
                if (delta > 0L) return Math.min(120_000L, Math.max(500L, delta));
            }
        } catch (Exception ignored) {
        }
        return 0L;
    }

    private static void applyCommonHttpHeaders(
        HttpURLConnection conn,
        String urlStr,
        String referer,
        String ua,
        String explicitOrigin,
        String explicitCookie
    ) {
        conn.setRequestProperty("User-Agent", (ua != null && !ua.isEmpty()) ? ua : USER_AGENT);
        conn.setRequestProperty("Accept", "*/*");
        conn.setRequestProperty("Accept-Language", "tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7");
        if (referer != null && !referer.isEmpty()) {
            conn.setRequestProperty("Referer", referer);
        }
        String effOrigin = (explicitOrigin != null && !explicitOrigin.trim().isEmpty())
            ? explicitOrigin.trim()
            : deriveCrossOriginHeader(urlStr, referer);
        if (!effOrigin.isEmpty()) {
            conn.setRequestProperty("Origin", effOrigin);
        }
        String fetchSite = "cross-site";
        if (referer != null && !referer.isEmpty()) {
            try {
                String h1 = new URL(urlStr).getHost();
                String h2 = new URL(referer).getHost();
                if (h1 != null && h2 != null) {
                    if (h1.equalsIgnoreCase(h2)) {
                        fetchSite = "same-origin";
                    } else if (getRegistrableDomainOrHost(urlStr).equals(getRegistrableDomainOrHost(referer))) {
                        fetchSite = "same-site";
                    }
                }
            } catch (Exception ignored) {
            }
        }
        conn.setRequestProperty("Sec-Fetch-Dest", "empty");
        conn.setRequestProperty("Sec-Fetch-Mode", "cors");
        conn.setRequestProperty("Sec-Fetch-Site", fetchSite);
        if (explicitCookie != null && !explicitCookie.trim().isEmpty()) {
            conn.setRequestProperty("Cookie", explicitCookie.trim());
        } else {
            String cookies = getMergedCookieForUrl(urlStr, referer);
            if (!cookies.isEmpty()) {
                conn.setRequestProperty("Cookie", cookies);
            }
        }
    }

    private static String resolveRelativeUrl(String baseUrl, String rel) throws IOException {
        try {
            return new URL(new URL(baseUrl), rel).toString();
        } catch (Exception e) {
            return URI.create(baseUrl).resolve(rel).toString();
        }
    }

    private RedirectResult openFollowingRedirectsEx(
        String method,
        String urlStr,
        String referer,
        String ua,
        Map<String, String> extraHeaders,
        int readTimeoutMs
    ) throws IOException {
        String cur = urlStr;
        String initialHost = "";
        try {
            initialHost = new URL(urlStr).getHost();
        } catch (Exception ignored) {
        }
        String suppliedOrigin = extraHeaders != null ? extraHeaders.get("Origin") : null;
        for (int hop = 0; hop < 7; hop++) {
            URL url = new URL(cur);
            String curHost = url.getHost();
            boolean sameHost = initialHost != null && curHost != null && initialHost.equalsIgnoreCase(curHost);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(20000);
            conn.setReadTimeout(readTimeoutMs);
            conn.setRequestMethod(method != null ? method : "GET");
            String explicitOrigin = (suppliedOrigin != null && !suppliedOrigin.isEmpty()) ? suppliedOrigin : null;
            String explicitCookie = (sameHost && extraHeaders != null) ? extraHeaders.get("Cookie") : null;
            applyCommonHttpHeaders(conn, cur, referer, ua, explicitOrigin, explicitCookie);
            if (extraHeaders != null) {
                for (Map.Entry<String, String> e : extraHeaders.entrySet()) {
                    String k = e.getKey();
                    if (k == null || e.getValue() == null) continue;
                    if ("Origin".equalsIgnoreCase(k) || "Cookie".equalsIgnoreCase(k)) continue;
                    if (!sameHost) {
                        String kl = k.toLowerCase(Locale.ROOT);
                        if ("authorization".equals(kl)
                            || "proxy-authorization".equals(kl)
                            || "x-api-key".equals(kl)
                            || kl.startsWith("x-auth-")
                            || kl.startsWith("x-token-")
                            || kl.startsWith("x-signature-")) {
                            continue;
                        }
                    }
                    conn.setRequestProperty(k, e.getValue());
                }
            }
            int code = conn.getResponseCode();
            if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null || loc.trim().isEmpty()) {
                    throw new IOException("Redirect without Location (HTTP " + code + ")");
                }
                cur = resolveRelativeUrl(cur, loc.trim());
                continue;
            }
            if (code < 200 || code >= 400) {
                long retryMs = parseRetryAfterMs(conn);
                conn.disconnect();
                throw new HttpStatusException(code, retryMs);
            }
            return new RedirectResult(conn, cur);
        }
        throw new IOException("Too many redirects");
    }

    private HttpURLConnection openFollowingRedirects(String urlStr, String referer, String ua, int readTimeoutMs) throws IOException {
        return openFollowingRedirectsEx("GET", urlStr, referer, ua, null, readTimeoutMs).conn;
    }

    private static boolean isRetryableHttpFailure(IOException e) {
        if (e instanceof HttpStatusException) {
            int code = ((HttpStatusException) e).statusCode;
            return code == 429 || code == 502 || code == 503 || code == 504;
        }
        if (e instanceof SocketTimeoutException || e instanceof EOFException) return true;
        String m = e.getMessage();
        return m != null && (m.contains("HTTP 429") || m.contains("HTTP 502") || m.contains("HTTP 503") || m.contains("HTTP 504"));
    }

    private RedirectResult fetchTextHttpWithFinalUrl(
        String urlStr,
        String referer,
        String ua,
        Map<String, String> extraHdr,
        AtomicBoolean cancelFlag,
        HlsRateLimiter rateLimiter
    ) throws IOException, InterruptedException {
        return fetchTextHttpWithFinalUrl(urlStr, referer, ua, extraHdr, cancelFlag, rateLimiter, false);
    }

    private RedirectResult fetchTextHttpWithFinalUrl(
        String urlStr,
        String referer,
        String ua,
        Map<String, String> extraHdr,
        AtomicBoolean cancelFlag,
        HlsRateLimiter rateLimiter,
        boolean tokenRefresh
    ) throws IOException, InterruptedException {
        IOException lastErr = null;
        final String pid = rateLimiter != null ? rateLimiter.processId : null;
        boolean refreshedTokenOnce = false;
        String overrideCookie = null;
        for (int attempt = 0; attempt < 5; attempt++) {
            if (cancelFlag != null && cancelFlag.get()) throw new InterruptedException("Cancelled");
            boolean acquired = false;
            HttpURLConnection conn = null;
            boolean shouldSleepRetry = false;
            boolean is429 = false;
            long retryAfterMs = 0L;
            try {
                if (rateLimiter != null) {
                    acquired = rateLimiter.enterSequentialIfThrottled(cancelFlag);
                }
                Map<String, String> reqHdr = extraHdr;
                if (overrideCookie != null && !overrideCookie.isEmpty()) {
                    reqHdr = new HashMap<>();
                    if (extraHdr != null) reqHdr.putAll(extraHdr);
                    reqHdr.put("Cookie", overrideCookie);
                }
                RedirectResult rr = openFollowingRedirectsEx("GET", urlStr, referer, ua, reqHdr, 30000);
                conn = rr.conn;
                registerProcessConn(pid, conn);
                try (InputStream in = conn.getInputStream(); ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                    byte[] buf = new byte[16 * 1024];
                    int n;
                    int totalRead = 0;
                    final int maxTextBytes = 12 * 1024 * 1024;
                    while ((n = in.read(buf)) > 0) {
                        if (cancelFlag != null && cancelFlag.get()) throw new InterruptedException("Cancelled");
                        totalRead += n;
                        if (totalRead > maxTextBytes) {
                            throw new IOException("Metin yanıtı 12 MB güvenlik sınırını aştı.");
                        }
                        bos.write(buf, 0, n);
                    }
                    String body = new String(bos.toByteArray(), StandardCharsets.UTF_8);
                    if (rateLimiter != null) rateLimiter.onSuccess();
                    return new RedirectResult(null, body + "\u0000__MORPH_FINAL_URL__" + rr.finalUrl);
                }
            } catch (IOException e) {
                if (cancelFlag != null && cancelFlag.get()) throw new InterruptedException("Cancelled");
                lastErr = e;
                if (e instanceof HttpStatusException) {
                    int hs = ((HttpStatusException) e).statusCode;
                    if ((hs == 401 || hs == 403) && tokenRefresh && !refreshedTokenOnce) {
                        refreshedTokenOnce = true;
                        String refreshed = sanitizeHeaderValue(getMergedCookieForUrl(urlStr, referer), 4096);
                        String prevCookie = overrideCookie != null ? overrideCookie : (extraHdr != null ? extraHdr.get("Cookie") : "");
                        if (!refreshed.isEmpty() && !refreshed.equals(prevCookie)) {
                            overrideCookie = refreshed;
                            if (extraHdr != null) {
                                try {
                                    extraHdr.put("Cookie", refreshed);
                                } catch (UnsupportedOperationException ignored) {
                                }
                            }
                            continue;
                        }
                    }
                }
                is429 = (e instanceof HttpStatusException && ((HttpStatusException) e).statusCode == 429)
                    || (e.getMessage() != null && e.getMessage().contains("HTTP 429"));
                retryAfterMs = (e instanceof HttpStatusException) ? ((HttpStatusException) e).retryAfterMs : 0L;
                if (is429 && rateLimiter != null) {
                    rateLimiter.onRateLimited(retryAfterMs, attempt);
                }
                if (attempt < 4 && isRetryableHttpFailure(e)) {
                    shouldSleepRetry = true;
                } else {
                    throw e;
                }
            } finally {
                unregisterProcessConn(pid, conn);
                if (conn != null) conn.disconnect();
                if (rateLimiter != null) rateLimiter.releaseSequential(acquired);
            }
            if (shouldSleepRetry) {
                long backoff = (is429 && rateLimiter != null)
                    ? 150L
                    : (is429
                        ? Math.min(9000L, Math.max(retryAfterMs, 1200L * (1L << attempt)))
                        : 600L * (attempt + 1));
                long endWait = System.currentTimeMillis() + backoff + ThreadLocalRandom.current().nextLong(220L);
                while (System.currentTimeMillis() < endWait) {
                    if (cancelFlag != null && cancelFlag.get()) throw new InterruptedException("Cancelled");
                    Thread.sleep(Math.min(300L, endWait - System.currentTimeMillis()));
                }
            }
        }
        throw lastErr != null ? lastErr : new IOException("HLS manifest fetch failed");
    }

    private RedirectResult fetchTextHttpWithFinalUrl(String urlStr, String referer, String ua, Map<String, String> extraHdr) throws IOException {
        try {
            return fetchTextHttpWithFinalUrl(urlStr, referer, ua, extraHdr, null, null);
        } catch (InterruptedException ie) {
            Thread.currentThread().interrupt();
            throw new IOException("Cancelled", ie);
        }
    }

    private static String[] splitBodyAndFinalUrl(String packed, String fallbackUrl) {
        int idx = packed.lastIndexOf("\u0000__MORPH_FINAL_URL__");
        if (idx >= 0) {
            return new String[]{packed.substring(0, idx), packed.substring(idx + "\u0000__MORPH_FINAL_URL__".length())};
        }
        return new String[]{packed, fallbackUrl};
    }

    private byte[] fetchBytesHttp(
        String urlStr,
        String referer,
        String ua,
        Map<String, String> extraHdr,
        AtomicBoolean cancelFlag,
        HlsRateLimiter rateLimiter
    ) throws IOException, InterruptedException {
        IOException lastErr = null;
        final String pid = rateLimiter != null ? rateLimiter.processId : null;
        for (int attempt = 0; attempt < 5; attempt++) {
            if (cancelFlag != null && cancelFlag.get()) throw new InterruptedException("Cancelled");
            boolean acquired = false;
            HttpURLConnection conn = null;
            boolean shouldSleepRetry = false;
            boolean is429 = false;
            long retryAfterMs = 0L;
            try {
                if (rateLimiter != null) {
                    acquired = rateLimiter.enterSequentialIfThrottled(cancelFlag);
                }
                conn = openFollowingRedirectsEx("GET", urlStr, referer, ua, extraHdr, 30000).conn;
                registerProcessConn(pid, conn);
                try (InputStream in = conn.getInputStream(); ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                    byte[] buf = new byte[16 * 1024];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        if (cancelFlag != null && cancelFlag.get()) throw new InterruptedException("Cancelled");
                        bos.write(buf, 0, n);
                    }
                    if (rateLimiter != null) rateLimiter.onSuccess();
                    return bos.toByteArray();
                }
            } catch (IOException e) {
                if (cancelFlag != null && cancelFlag.get()) throw new InterruptedException("Cancelled");
                lastErr = e;
                is429 = (e instanceof HttpStatusException && ((HttpStatusException) e).statusCode == 429)
                    || (e.getMessage() != null && e.getMessage().contains("HTTP 429"));
                retryAfterMs = (e instanceof HttpStatusException) ? ((HttpStatusException) e).retryAfterMs : 0L;
                if (is429 && rateLimiter != null) {
                    rateLimiter.onRateLimited(retryAfterMs, attempt);
                }
                if (attempt < 4 && isRetryableHttpFailure(e)) {
                    shouldSleepRetry = true;
                } else {
                    throw e;
                }
            } finally {
                unregisterProcessConn(pid, conn);
                if (conn != null) conn.disconnect();
                if (rateLimiter != null) rateLimiter.releaseSequential(acquired);
            }
            if (shouldSleepRetry) {
                long backoff = (is429 && rateLimiter != null)
                    ? 150L
                    : (is429
                        ? Math.min(9000L, Math.max(retryAfterMs, 1200L * (1L << attempt)))
                        : 600L * (attempt + 1));
                long endWait = System.currentTimeMillis() + backoff + ThreadLocalRandom.current().nextLong(220L);
                while (System.currentTimeMillis() < endWait) {
                    if (cancelFlag != null && cancelFlag.get()) throw new InterruptedException("Cancelled");
                    Thread.sleep(Math.min(300L, endWait - System.currentTimeMillis()));
                }
            }
        }
        throw lastErr != null ? lastErr : new IOException("Key fetch failed");
    }

    private byte[] fetchBytesHttp(String urlStr, String referer, String ua, Map<String, String> extraHdr) throws IOException {
        try {
            return fetchBytesHttp(urlStr, referer, ua, extraHdr, null, null);
        } catch (InterruptedException ie) {
            Thread.currentThread().interrupt();
            throw new IOException("Cancelled", ie);
        }
    }

    private static byte[] parseHexIv(String hex, int seqNum) {
        if (hex != null && !hex.isEmpty()) {
            String clean = hex.startsWith("0x") || hex.startsWith("0X") ? hex.substring(2) : hex;
            while (clean.length() < 32) clean = "0" + clean;
            byte[] out = new byte[16];
            for (int i = 0; i < 16; i++) {
                out[i] = (byte) Integer.parseInt(clean.substring(i * 2, i * 2 + 2), 16);
            }
            return out;
        }
        byte[] iv = new byte[16];
        iv[12] = (byte) ((seqNum >> 24) & 0xFF);
        iv[13] = (byte) ((seqNum >> 16) & 0xFF);
        iv[14] = (byte) ((seqNum >> 8) & 0xFF);
        iv[15] = (byte) (seqNum & 0xFF);
        return iv;
    }

    private long downloadBinaryToFileWithRetry(
        String urlStr,
        File outFile,
        String referer,
        String ua,
        Map<String, String> baseExtraHdr,
        byte[] aesKey,
        byte[] aesIv,
        String rangeHeader,
        AtomicBoolean cancelFlag
    ) throws IOException, InterruptedException {
        return downloadBinaryToFileWithRetry(urlStr, outFile, referer, ua, baseExtraHdr, aesKey, aesIv, rangeHeader, cancelFlag, null);
    }

    private long downloadBinaryToFileWithRetry(
        String urlStr,
        File outFile,
        String referer,
        String ua,
        Map<String, String> baseExtraHdr,
        byte[] aesKey,
        byte[] aesIv,
        String rangeHeader,
        AtomicBoolean cancelFlag,
        HlsRateLimiter rateLimiter
    ) throws IOException, InterruptedException {
        return downloadBinaryToFileWithRetry(urlStr, outFile, referer, ua, baseExtraHdr, aesKey, aesIv, rangeHeader, cancelFlag, rateLimiter, null, false);
    }

    private long downloadBinaryToFileWithRetry(
        String urlStr,
        File outFile,
        String referer,
        String ua,
        Map<String, String> baseExtraHdr,
        byte[] aesKey,
        byte[] aesIv,
        String rangeHeader,
        AtomicBoolean cancelFlag,
        HlsRateLimiter rateLimiter,
        Context appCtx,
        boolean autoNetworkResume
    ) throws IOException, InterruptedException {
        return downloadBinaryToFileWithRetry(urlStr, outFile, referer, ua, baseExtraHdr, aesKey, aesIv, rangeHeader, cancelFlag, rateLimiter, appCtx, autoNetworkResume, false);
    }

    private long downloadBinaryToFileWithRetry(
        String urlStr,
        File outFile,
        String referer,
        String ua,
        Map<String, String> baseExtraHdr,
        byte[] aesKey,
        byte[] aesIv,
        String rangeHeader,
        AtomicBoolean cancelFlag,
        HlsRateLimiter rateLimiter,
        Context appCtx,
        boolean autoNetworkResume,
        boolean tokenRefresh
    ) throws IOException, InterruptedException {
        IOException lastErr = null;
        final int maxAttempts = 7;
        final String pid = rateLimiter != null ? rateLimiter.processId : null;
        boolean refreshedTokenOnce = false;
        String overrideCookie = null;
        for (int attempt = 0; attempt < maxAttempts; attempt++) {
            if (cancelFlag.get()) throw new InterruptedException("Cancelled");
            boolean acquiredSeq = false;
            HttpURLConnection conn = null;
            boolean shouldSleepRetry = false;
            boolean is429 = false;
            long retryAfterMs = 0L;
            try {
                if (rateLimiter != null) {
                    acquiredSeq = rateLimiter.enterSequentialIfThrottled(cancelFlag);
                }
                Map<String, String> extraHdr = null;
                if ((baseExtraHdr != null && !baseExtraHdr.isEmpty()) || (rangeHeader != null && !rangeHeader.isEmpty()) || (overrideCookie != null && !overrideCookie.isEmpty())) {
                    extraHdr = new HashMap<>();
                    if (baseExtraHdr != null) extraHdr.putAll(baseExtraHdr);
                    if (overrideCookie != null && !overrideCookie.isEmpty()) {
                        extraHdr.put("Cookie", overrideCookie);
                    }
                    if (rangeHeader != null && !rangeHeader.isEmpty()) {
                        extraHdr.put("Range", rangeHeader);
                    }
                }
                conn = openFollowingRedirectsEx("GET", urlStr, referer, ua, extraHdr, 45000).conn;
                registerProcessConn(pid, conn);
                long expectedLen = conn.getContentLengthLong();
                if (aesKey != null && aesKey.length == 16) {
                    ByteArrayOutputStream bos = new ByteArrayOutputStream();
                    try (InputStream in = conn.getInputStream()) {
                        byte[] buf = new byte[64 * 1024];
                        int n;
                        while ((n = in.read(buf)) > 0) {
                            if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                            bos.write(buf, 0, n);
                        }
                    }
                    byte[] enc = bos.toByteArray();
                    if (enc.length == 0 || (expectedLen > 0 && enc.length < expectedLen)) {
                        throw new IOException("Eksik şifreli segment (" + enc.length + "/" + expectedLen + ")");
                    }
                    try {
                        Cipher cipher = Cipher.getInstance("AES/CBC/PKCS5Padding");
                        cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(aesKey, "AES"), new IvParameterSpec(aesIv));
                        byte[] dec = cipher.doFinal(enc);
                        try (FileOutputStream fos = new FileOutputStream(outFile)) {
                            fos.write(dec);
                        }
                        if (rateLimiter != null) rateLimiter.onSuccess();
                        return dec.length;
                    } catch (Exception ce) {
                        throw new IOException("AES-128 decrypt failed: " + ce.getMessage(), ce);
                    }
                } else {
                    long written = 0;
                    try (InputStream in = conn.getInputStream(); FileOutputStream fos = new FileOutputStream(outFile)) {
                        byte[] buf = new byte[64 * 1024];
                        int n;
                        while ((n = in.read(buf)) > 0) {
                            if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                            fos.write(buf, 0, n);
                            written += n;
                        }
                    }
                    if (written <= 0 || (expectedLen > 0 && written < expectedLen)) {
                        throw new IOException("Eksik segment verisi (" + written + "/" + expectedLen + " B)");
                    }
                    if (rateLimiter != null) rateLimiter.onSuccess();
                    return written;
                }
            } catch (IOException e) {
                if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                lastErr = e;
                if (e instanceof HttpStatusException) {
                    int hs = ((HttpStatusException) e).statusCode;
                    if ((hs == 401 || hs == 403) && tokenRefresh && !refreshedTokenOnce) {
                        refreshedTokenOnce = true;
                        String refreshed = sanitizeHeaderValue(getMergedCookieForUrl(urlStr, referer), 4096);
                        String prevCookie = overrideCookie != null ? overrideCookie : (baseExtraHdr != null ? baseExtraHdr.get("Cookie") : "");
                        if (!refreshed.isEmpty() && !refreshed.equals(prevCookie)) {
                            overrideCookie = refreshed;
                            if (baseExtraHdr != null) {
                                try {
                                    baseExtraHdr.put("Cookie", refreshed);
                                } catch (UnsupportedOperationException ignored) {
                                }
                            }
                            continue;
                        }
                    }
                }
                is429 = (e instanceof HttpStatusException && ((HttpStatusException) e).statusCode == 429)
                    || (e.getMessage() != null && e.getMessage().contains("HTTP 429"));
                retryAfterMs = (e instanceof HttpStatusException) ? ((HttpStatusException) e).retryAfterMs : 0L;
                if (is429 && rateLimiter != null) {
                    rateLimiter.onRateLimited(retryAfterMs, attempt);
                }
                if (attempt < maxAttempts - 1) {
                    shouldSleepRetry = true;
                }
            } finally {
                unregisterProcessConn(pid, conn);
                if (conn != null) conn.disconnect();
                if (rateLimiter != null) rateLimiter.releaseSequential(acquiredSeq);
            }
            if (shouldSleepRetry) {
                if (autoNetworkResume && !is429 && appCtx != null && !isDeviceNetworkAvailable(appCtx)) {
                    waitForNetworkReconnect(appCtx, cancelFlag, 90_000L, null);
                } else {
                    long backoff = (is429 && rateLimiter != null)
                        ? 160L
                        : (is429
                            ? Math.min(9000L, Math.max(retryAfterMs, 1200L * (1L << Math.min(attempt, 3))))
                            : 500L * (attempt + 1));
                    long endWait = System.currentTimeMillis() + backoff + ThreadLocalRandom.current().nextLong(220L);
                    while (System.currentTimeMillis() < endWait) {
                        if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                        Thread.sleep(Math.min(300L, endWait - System.currentTimeMillis()));
                    }
                }
            }
        }
        throw lastErr != null ? lastErr : new IOException("Segment download failed");
    }

    private void remuxTsToMp4(File tsFile, File mp4File, AtomicBoolean cancelFlag) throws IOException, InterruptedException {
        remuxTsToMp4(tsFile, mp4File, cancelFlag, null);
    }

    private void remuxTsToMp4(
        File tsFile,
        File mp4File,
        AtomicBoolean cancelFlag,
        MuxProgressListener progressCb
    ) throws IOException, InterruptedException {
        MediaExtractor extractor = new MediaExtractor();
        MediaMuxer muxer = null;
        VideoTimestampSchedule vSchedule = null;
        try {
            extractor.setDataSource(tsFile.getAbsolutePath());
            int vIdx = selectTrackByPrefix(extractor, "video/");
            int aIdx = selectTrackByPrefix(extractor, "audio/");
            if (vIdx < 0 && aIdx < 0) {
                throw new IOException("No video/audio tracks in stream");
            }
            long videoStepUs = 33_333L;
            long audioStepUs = 21_333L;
            muxer = new MediaMuxer(mp4File.getAbsolutePath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            int dstV = -1;
            int dstA = -1;
            if (vIdx >= 0) {
                android.media.MediaFormat vFmt = extractor.getTrackFormat(vIdx);
                try {
                    if (vFmt.containsKey(android.media.MediaFormat.KEY_FRAME_RATE)) {
                        int fps = vFmt.getInteger(android.media.MediaFormat.KEY_FRAME_RATE);
                        if (fps > 0 && fps <= 240) videoStepUs = Math.max(4_000L, 1_000_000L / fps);
                    }
                } catch (Exception ignored) {}
                extractor.selectTrack(vIdx);
                dstV = muxer.addTrack(vFmt);
            }
            if (aIdx >= 0) {
                android.media.MediaFormat aFmt = extractor.getTrackFormat(aIdx);
                try {
                    if (aFmt.containsKey(android.media.MediaFormat.KEY_SAMPLE_RATE)) {
                        int sr = aFmt.getInteger(android.media.MediaFormat.KEY_SAMPLE_RATE);
                        if (sr >= 8000 && sr <= 192000) audioStepUs = Math.max(5_000L, (1024L * 1_000_000L) / sr);
                    }
                } catch (Exception ignored) {}
                extractor.selectTrack(aIdx);
                dstA = muxer.addTrack(aFmt);
            }

            long firstRawPts = extractor.getSampleTime();
            long basePtsUs = firstRawPts > 1_000_000L ? Math.max(0L, firstRawPts - 150_000L) : 0L;
            if (vIdx >= 0) {
                if (progressCb != null) progressCb.onProgress(0.02f, "MP4 birleştirme hazırlanıyor (%2)…");
                long[] rawVideoTimes = scanTrackSampleTimes(
                    tsFile,
                    vIdx,
                    cancelFlag,
                    progressCb != null
                        ? (f, st) -> progressCb.onProgress(0.02f + f * 0.14f, st)
                        : null
                );
                vSchedule = computeVideoDtsSchedule(rawVideoTimes, basePtsUs, videoStepUs);
            }
            long ctsShiftUs = vSchedule != null ? vSchedule.ctsShiftUs : 0L;

            muxer.start();
            if (progressCb != null) progressCb.onProgress(0.18f, "MP4 birleştiriliyor (%0)…");

            ByteBuffer buffer = ByteBuffer.allocate(2 * 1024 * 1024);
            MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
            int vSampleIdx = 0;
            int totalVSamples = vSchedule != null ? Math.max(1, vSchedule.dtsUs.length) : 0;
            long lastEmitMs = android.os.SystemClock.uptimeMillis();
            long lastV = -1L;
            long lastA = -1L;
            long prevRawA = Long.MIN_VALUE;
            long maxRawA = Long.MIN_VALUE;
            long aDiscOffsetUs = 0L;

            while (true) {
                if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                int trackIdx = extractor.getSampleTrackIndex();
                if (trackIdx < 0) break;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    buffer = ensureSampleBuffer(buffer, extractor.getSampleSize());
                }
                info.offset = 0;
                info.size = extractor.readSampleData(buffer, 0);
                if (info.size < 0) break;
                long rawPts = extractor.getSampleTime();
                if (rawPts < 0) break;
                int dstTrack;
                long pts;
                if (trackIdx == vIdx) {
                    pts = (vSchedule != null && vSampleIdx < vSchedule.dtsUs.length)
                        ? vSchedule.dtsUs[vSampleIdx]
                        : (lastV + videoStepUs);
                    if (pts <= lastV) pts = lastV + 1000L;
                    lastV = pts;
                    vSampleIdx++;
                    if (progressCb != null && totalVSamples > 0 && (vSampleIdx & 127) == 0) {
                        long nowMs = android.os.SystemClock.uptimeMillis();
                        if (nowMs - lastEmitMs >= 180L) {
                            lastEmitMs = nowMs;
                            float muxFrac = 0.18f + 0.76f * Math.min(1f, (float) vSampleIdx / (float) totalVSamples);
                            int subPct = Math.min(99, Math.max(1, Math.round((vSampleIdx * 100f) / totalVSamples)));
                            progressCb.onProgress(muxFrac, "MP4 birleştiriliyor (%" + subPct + ")…");
                        }
                    }
                    dstTrack = dstV;
                } else if (trackIdx == aIdx) {
                    if (prevRawA != Long.MIN_VALUE && rawPts + 2_000_000L < prevRawA) {
                        aDiscOffsetUs += (maxRawA + audioStepUs) - rawPts;
                    }
                    prevRawA = rawPts;
                    if (rawPts > maxRawA) maxRawA = rawPts;
                    pts = Math.max(0L, (rawPts - basePtsUs) + aDiscOffsetUs) + ctsShiftUs;
                    if (pts <= lastA) {
                        pts = lastA + audioStepUs;
                    }
                    lastA = pts;
                    dstTrack = dstA;
                } else {
                    extractor.advance();
                    continue;
                }
                info.presentationTimeUs = pts;
                int exFlags = extractor.getSampleFlags();
                info.flags = ((exFlags & MediaExtractor.SAMPLE_FLAG_SYNC) != 0) ? MediaCodec.BUFFER_FLAG_KEY_FRAME : 0;
                muxer.writeSampleData(dstTrack, buffer, info);
                extractor.advance();
            }
            if (progressCb != null) progressCb.onProgress(0.95f, "MP4 sonlandırılıyor (%95)…");
            muxer.stop();
        } finally {
            if (muxer != null) {
                try { muxer.release(); } catch (Exception ignored) {}
            }
            try { extractor.release(); } catch (Exception ignored) {}
        }

        if (vSchedule != null && vSchedule.hasBFrames && vSchedule.ctsOffsetUs != null) {
            if (progressCb != null) progressCb.onProgress(0.98f, "MP4 kare zamanlaması kaydediliyor (%98)…");
            injectVideoCttsBox(mp4File, vSchedule.ctsOffsetUs);
        }
        if (progressCb != null) progressCb.onProgress(1.0f, "MP4 hazır (%100)");
    }

    private static final class HlsParsedPlaylist {
        final List<String> segUrls = new ArrayList<>();
        final List<byte[]> segKeys = new ArrayList<>();
        final List<byte[]> segIvs = new ArrayList<>();
        final List<String> segRanges = new ArrayList<>();
        String mapInitUrl = null;
        String mapInitRange = null;
        boolean hasFmp4 = false;
    }

    private HlsParsedPlaylist parseHlsMediaPlaylist(
        String playlistUrl,
        String manifest,
        String ref,
        String ua,
        Map<String, String> extraHdr
    ) throws IOException, InterruptedException {
        return parseHlsMediaPlaylist(playlistUrl, manifest, ref, ua, extraHdr, null, null);
    }

    private HlsParsedPlaylist parseHlsMediaPlaylist(
        String playlistUrl,
        String manifest,
        String ref,
        String ua,
        Map<String, String> extraHdr,
        AtomicBoolean cancelFlag,
        HlsRateLimiter rateLimiter
    ) throws IOException, InterruptedException {
        return parseHlsMediaPlaylist(playlistUrl, manifest, ref, ua, extraHdr, cancelFlag, rateLimiter, true);
    }

    private HlsParsedPlaylist parseHlsMediaPlaylist(
        String playlistUrl,
        String manifest,
        String ref,
        String ua,
        Map<String, String> extraHdr,
        AtomicBoolean cancelFlag,
        HlsRateLimiter rateLimiter,
        boolean allowFmp4Aes
    ) throws IOException, InterruptedException {
        HlsParsedPlaylist parsed = new HlsParsedPlaylist();
        byte[] currentKey = null;
        String currentIvHex = "";
        int mediaSeq = 0;
        long nextByteRangeOffset = 0L;
        String pendingByteRange = null;

        for (String rawLine : manifest.split("\\r?\\n")) {
            String l = rawLine.trim();
            if (l.isEmpty()) continue;
            String upperL = l.toUpperCase(Locale.ROOT);
            if (upperL.startsWith("#EXT-X-MEDIA-SEQUENCE:")) {
                try { mediaSeq = Integer.parseInt(l.substring(22).trim()); } catch (Exception ignored) {}
                continue;
            }
            if (upperL.startsWith("#EXT-X-MAP:")) {
                if (!allowFmp4Aes) {
                    throw new IOException("HLS fMP4 (EXT-X-MAP) desteği ayarlardan kapatılmış.");
                }
                int uIdx = l.indexOf("URI=\"");
                if (uIdx >= 0) {
                    int endQ = l.indexOf('"', uIdx + 5);
                    if (endQ > uIdx + 5) {
                        parsed.mapInitUrl = resolveRelativeUrl(playlistUrl, l.substring(uIdx + 5, endQ));
                        parsed.hasFmp4 = true;
                    }
                }
                int brIdx = upperL.indexOf("BYTERANGE=\"");
                if (brIdx >= 0) {
                    int endQ = l.indexOf('"', brIdx + 11);
                    if (endQ > brIdx + 11) {
                        String spec = l.substring(brIdx + 11, endQ);
                        String[] parts = spec.split("@");
                        long len = Long.parseLong(parts[0].trim());
                        long off = parts.length > 1 ? Long.parseLong(parts[1].trim()) : 0L;
                        parsed.mapInitRange = "bytes=" + off + "-" + (off + len - 1);
                    }
                }
                continue;
            }
            if (upperL.startsWith("#EXT-X-BYTERANGE:")) {
                String spec = l.substring(17).trim();
                try {
                    String[] parts = spec.split("@");
                    long len = Long.parseLong(parts[0].trim());
                    long off = parts.length > 1 ? Long.parseLong(parts[1].trim()) : nextByteRangeOffset;
                    nextByteRangeOffset = off + len;
                    pendingByteRange = "bytes=" + off + "-" + (off + len - 1);
                } catch (Exception ignored) {
                    pendingByteRange = null;
                }
                continue;
            }
            if (upperL.startsWith("#EXT-X-KEY:")) {
                if (upperL.contains("METHOD=NONE")) {
                    currentKey = null;
                    currentIvHex = "";
                } else if (upperL.contains("METHOD=AES-128")) {
                    if (!allowFmp4Aes) {
                        throw new IOException("HLS AES-128 şifre çözme desteği ayarlardan kapatılmış.");
                    }
                    int uIdx = l.indexOf("URI=\"");
                    if (uIdx >= 0) {
                        int endQ = l.indexOf('"', uIdx + 5);
                        if (endQ > uIdx + 5) {
                            String keyUrl = resolveRelativeUrl(playlistUrl, l.substring(uIdx + 5, endQ));
                            currentKey = fetchBytesHttp(keyUrl, ref, ua, extraHdr, cancelFlag, rateLimiter);
                        }
                    }
                    int ivIdx = upperL.indexOf("IV=");
                    if (ivIdx >= 0) {
                        currentIvHex = l.substring(ivIdx + 3).split("[,\\s]")[0].trim();
                    } else {
                        currentIvHex = "";
                    }
                } else {
                    throw new IOException("DRM korumalı HLS akışı desteklenmiyor.");
                }
                continue;
            }
            if (l.startsWith("#")) continue;
            String absSeg = resolveRelativeUrl(playlistUrl, l);
            String cleanLower = absSeg.split("\\?")[0].toLowerCase(Locale.ROOT);
            if (cleanLower.endsWith(".m4s") || cleanLower.endsWith(".mp4")) {
                parsed.hasFmp4 = true;
            }
            parsed.segUrls.add(absSeg);
            parsed.segKeys.add(currentKey);
            parsed.segIvs.add(currentKey != null ? parseHexIv(currentIvHex, mediaSeq + parsed.segUrls.size() - 1) : null);
            parsed.segRanges.add(pendingByteRange);
            pendingByteRange = null;
        }
        return parsed;
    }

    private void downloadHlsTrackFile(
        HlsParsedPlaylist pl,
        File stageDir,
        String prefix,
        File outCombined,
        String ref,
        String ua,
        final Map<String, String> extraHdr,
        ExecutorService segPool,
        AtomicBoolean cancelFlag,
        HlsRateLimiter rateLimiter,
        AtomicInteger latestPctHundredths,
        String processId,
        float pctOffset,
        float pctSpan,
        AtomicLong totalBytes,
        long downloadStartMs,
        int globalSegOffset,
        int globalTotalSegs,
        boolean hlsResume,
        RateLimitThrottle throttle,
        Context appCtx,
        boolean autoNetworkResume,
        boolean tokenRefresh
    ) throws Exception {
        int totalSegs = pl.segUrls.size();
        final int displayTotalSegs = Math.max(totalSegs, globalTotalSegs);
        AtomicInteger doneSegs = new AtomicInteger(0);
        List<File> segFiles = new ArrayList<>(totalSegs + 1);
        List<Future<?>> futures = new ArrayList<>(totalSegs);

        if (pl.mapInitUrl != null) {
            File initFile = new File(stageDir, prefix + "_init.mp4");
            if (!(hlsResume && initFile.isFile() && initFile.length() > 0L)) {
                File initTmp = new File(stageDir, prefix + "_init.mp4.tmp");
                downloadBinaryToFileWithRetry(pl.mapInitUrl, initTmp, ref, ua, extraHdr, null, null, pl.mapInitRange, cancelFlag, rateLimiter, appCtx, autoNetworkResume, tokenRefresh);
                if (!initTmp.renameTo(initFile)) {
                    moveOrCopyFile(initTmp, initFile);
                    //noinspection ResultOfMethodCallIgnored
                    initTmp.delete();
                }
            }
            segFiles.add(initFile);
        }

        final long effectiveStartMs = downloadStartMs > 0L ? downloadStartMs : System.currentTimeMillis();
        for (int i = 0; i < totalSegs; i++) {
            final String segUrl = pl.segUrls.get(i);
            final byte[] sKey = pl.segKeys.get(i);
            final byte[] sIv = pl.segIvs.get(i);
            final String sRange = pl.segRanges.get(i);
            final File segFile = new File(stageDir, String.format(Locale.ROOT, "%s_%05d.seg", prefix, i));
            segFiles.add(segFile);
            futures.add(segPool.submit(() -> {
                if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                long b;
                if (hlsResume && segFile.isFile() && segFile.length() > 0L) {
                    b = segFile.length();
                } else {
                    File segTmp = new File(stageDir, segFile.getName() + ".tmp");
                    b = downloadBinaryToFileWithRetry(segUrl, segTmp, ref, ua, extraHdr, sKey, sIv, sRange, cancelFlag, rateLimiter, appCtx, autoNetworkResume, tokenRefresh);
                    if (throttle != null && b > 0L) {
                        throttle.consume((int) Math.min(Integer.MAX_VALUE, b), cancelFlag);
                    }
                    if (!segTmp.renameTo(segFile)) {
                        moveOrCopyFile(segTmp, segFile);
                        //noinspection ResultOfMethodCallIgnored
                        segTmp.delete();
                    }
                }
                long curBytes = totalBytes.addAndGet(b);
                int done = doneSegs.incrementAndGet();
                int globalDone = Math.min(displayTotalSegs, globalSegOffset + done);
                float pct = pctOffset + (done * pctSpan) / Math.max(1, totalSegs);
                if (latestPctHundredths != null) {
                    latestPctHundredths.set(Math.max(100, Math.round(pct * 100f)));
                }
                long elapsedMs = Math.max(250L, System.currentTimeMillis() - effectiveStartMs);
                long speedBps = (curBytes * 1000L) / elapsedMs;
                String sizeMbStr = curBytes >= (1024L * 1024L * 100L)
                    ? ((curBytes / (1024L * 1024L)) + " MB")
                    : String.format(Locale.US, "%.1f MB", curBytes / (1024.0 * 1024.0));
                JSObject ev = new JSObject();
                ev.put("processId", processId);
                ev.put("progress", pct);
                ev.put("bytes", curBytes);
                ev.put("speedBps", speedBps);
                ev.put("line", "HLS " + globalDone + "/" + displayTotalSegs + " (" + sizeMbStr + ")");
                notifyListeners("newpipeProgress", ev);
                return null;
            }));
        }

        for (Future<?> f : futures) {
            if (cancelFlag.get()) throw new InterruptedException("Cancelled");
            f.get();
        }

        try (FileOutputStream fos = new FileOutputStream(outCombined)) {
            byte[] buf = new byte[64 * 1024];
            for (File sf : segFiles) {
                try (FileInputStream fis = new FileInputStream(sf)) {
                    int n;
                    while ((n = fis.read(buf)) > 0) fos.write(buf, 0, n);
                }
                if (!hlsResume) {
                    //noinspection ResultOfMethodCallIgnored
                    sf.delete();
                }
            }
        }
    }

    @PluginMethod
    public void downloadHlsToMp4(PluginCall call) {
        final String url = call.getString("url", "");
        final String explicitAudioUrl = call.getString("audioUrl", "");
        final String referer = call.getString("referer", "");
        final String origin = call.getString("origin", "");
        final String cookie = call.getString("cookie", "");
        final String customUa = call.getString("userAgent", "");
        final String titleHint = call.getString("title", "morph-hls");
        final boolean rateLimited = Boolean.TRUE.equals(call.getBoolean("rateLimited", false));
        final boolean hlsResume = !Boolean.FALSE.equals(call.getBoolean("hlsResume", true));
        final boolean hlsFmp4Aes = !Boolean.FALSE.equals(call.getBoolean("hlsFmp4Aes", true));
        final boolean manifestCache = !Boolean.FALSE.equals(call.getBoolean("manifestCache", true));
        final boolean autoNetworkResume = !Boolean.FALSE.equals(call.getBoolean("autoNetworkResume", true));
        final boolean integrityGuard = !Boolean.FALSE.equals(call.getBoolean("integrityGuard", true));
        final boolean tokenRefresh = !Boolean.FALSE.equals(call.getBoolean("tokenRefresh", true));
        final JSObject callExtraHeaders = call.getObject("extraHeaders");
        final Integer fragsObj = call.getInt("concurrentFragments", 4);
        final int threads = rateLimited ? 1 : (fragsObj != null ? Math.max(1, Math.min(8, fragsObj)) : 4);
        final String processId = call.getString("processId", "hls-" + System.currentTimeMillis());
        final Integer rateLimitObj = call.getInt("rateLimitKbps", 0);
        final int rateLimitKbps = rateLimitObj != null ? Math.max(0, rateLimitObj) : 0;
        final boolean autoSubFolder = Boolean.TRUE.equals(call.getBoolean("autoSubFolder", false));

        if (url == null || !url.trim().matches("(?i)^https?://.+")) {
            call.reject("Geçerli bir http/https bağlantısı girin.");
            return;
        }
        final Context appCtx = getContext() != null ? getContext().getApplicationContext() : null;
        if (appCtx == null) {
            call.reject("Uygulama bağlamı hazır değil.");
            return;
        }
        if (executor.isShutdown()) {
            call.reject("İndirme yürütücüsü kapalı.");
            return;
        }

        final AtomicBoolean cancelFlag = new AtomicBoolean(false);
        newPipeJobs.put(processId, cancelFlag);
        requestNotificationPermissionIfNeeded();

        executor.execute(() -> {
            PowerManager.WakeLock wakeLock = acquireWakeLockSafe(appCtx, "hls");
            WifiManager.WifiLock wifiLock = acquireWifiLockSafe(appCtx, "hls");
            final RateLimitThrottle hlsThrottle = rateLimitKbps > 0 ? new RateLimitThrottle(rateLimitKbps) : null;
            startDownloadServiceSafe(appCtx, titleHint != null ? titleHint : "HLS Video");
            String ckptKey = Integer.toHexString(url.trim().hashCode());
            boolean acquiredCkpt = false;
            if (hlsResume) {
                long waitDeadlineMs = System.currentTimeMillis() + 2000L;
                while (System.currentTimeMillis() < waitDeadlineMs && !cancelFlag.get()) {
                    if (activeHlsStageKeys.add(ckptKey)) {
                        acquiredCkpt = true;
                        break;
                    }
                    try {
                        Thread.sleep(100L);
                    } catch (InterruptedException ignored) {
                        break;
                    }
                }
            }
            final boolean ownedCkptKey = acquiredCkpt;
            final boolean effectiveHlsResume = hlsResume && ownedCkptKey;
            File stageDir = effectiveHlsResume
                ? new File(appCtx.getCacheDir(), "hls-ckpt-" + ckptKey)
                : new File(appCtx.getCacheDir(), "hls-" + processId.replaceAll("[^a-zA-Z0-9_-]", ""));
            if (!stageDir.exists()) stageDir.mkdirs();
            boolean hlsSucceeded = false;
            ExecutorService segPool = null;
            final AtomicInteger latestPctHundredths = new AtomicInteger(600);
            final HlsRateLimiter rateLimiter = new HlsRateLimiter(
                processId,
                rateLimited || threads <= 1,
                notice -> emitNewPipeProgress(processId, latestPctHundredths.get() / 100f, notice)
            );
            try {
                String activeUrl = url.trim();
                final String ua = (customUa != null && !customUa.trim().isEmpty()) ? customUa.trim() : USER_AGENT;
                final String ref = (referer != null) ? referer.trim() : "";
                final String effOrigin = (origin != null) ? origin.trim() : "";
                final String effCookie = (cookie != null) ? cookie.trim() : "";
                final Map<String, String> hlsExtraHdr = new ConcurrentHashMap<>();
                if (!effOrigin.isEmpty()) hlsExtraHdr.put("Origin", effOrigin);
                if (!effCookie.isEmpty()) hlsExtraHdr.put("Cookie", effCookie);
                if (callExtraHeaders != null) {
                    Iterator<String> hk = callExtraHeaders.keys();
                    while (hk.hasNext()) {
                        String key = hk.next();
                        String val = callExtraHeaders.getString(key, "");
                        if (key != null && !key.trim().isEmpty() && val != null && !val.trim().isEmpty()) {
                            hlsExtraHdr.put(sanitizeHeaderValue(key, 128), sanitizeHeaderValue(val, 2048));
                        }
                    }
                }

                String manifest = manifestCache ? getCachedHlsManifest(activeUrl) : null;
                if (manifest == null) {
                    String[] rootResp = splitBodyAndFinalUrl(
                        fetchTextHttpWithFinalUrl(activeUrl, ref, ua, hlsExtraHdr, cancelFlag, rateLimiter, tokenRefresh).finalUrl,
                        activeUrl
                    );
                    manifest = rootResp[0];
                    activeUrl = rootResp[1];
                }

                String audioPlaylistUrl = explicitAudioUrl != null ? explicitAudioUrl.trim() : "";

                // Follow Master Playlist to highest bandwidth variant + matched separate audio group
                if (manifest.toUpperCase(Locale.ROOT).contains("#EXT-X-STREAM-INF")) {
                    String[] lines = manifest.split("\\r?\\n");
                    Map<String, String> audioByGroup = new HashMap<>();
                    String bestAudio = "";
                    boolean foundDefaultAudio = false;
                    for (String rawL : lines) {
                        String l = rawL.trim();
                        String upperL = l.toUpperCase(Locale.ROOT);
                        if (upperL.startsWith("#EXT-X-MEDIA:") && upperL.contains("TYPE=AUDIO") && l.contains("URI=\"")) {
                            String uriAttr = parseHlsAttr(l, "URI");
                            String grpAttr = parseHlsAttr(l, "GROUP-ID");
                            if (!uriAttr.isEmpty()) {
                                String cand = resolveRelativeUrl(activeUrl, uriAttr);
                                if (!grpAttr.isEmpty() && !audioByGroup.containsKey(grpAttr)) {
                                    audioByGroup.put(grpAttr, cand);
                                }
                                if (upperL.contains("DEFAULT=YES")) {
                                    bestAudio = cand;
                                    foundDefaultAudio = true;
                                } else if (!foundDefaultAudio && (bestAudio.isEmpty() || upperL.contains("AUTOSELECT=YES"))) {
                                    bestAudio = cand;
                                }
                            }
                        }
                    }

                    long bestBw = -1;
                    String bestRel = "";
                    String bestAudioGrp = "";
                    for (int i = 0; i < lines.length; i++) {
                        String l = lines[i].trim();
                        if (!l.toUpperCase(Locale.ROOT).startsWith("#EXT-X-STREAM-INF")) continue;
                        long bw = 0;
                        String bwAttr = parseHlsAttr(l, "BANDWIDTH");
                        if (!bwAttr.isEmpty()) {
                            try { bw = Long.parseLong(bwAttr); } catch (Exception ignored) {}
                        }
                        int nextIdx = i + 1;
                        while (nextIdx < lines.length && (lines[nextIdx].trim().isEmpty() || lines[nextIdx].trim().startsWith("#"))) {
                            nextIdx++;
                        }
                        String nextLine = (nextIdx < lines.length) ? lines[nextIdx].trim() : "";
                        if (!nextLine.isEmpty() && !nextLine.startsWith("#") && bw >= bestBw) {
                            bestBw = bw;
                            bestRel = nextLine;
                            bestAudioGrp = parseHlsAttr(l, "AUDIO");
                        }
                    }
                    if (!bestAudioGrp.isEmpty() && audioByGroup.containsKey(bestAudioGrp)) {
                        audioPlaylistUrl = audioByGroup.get(bestAudioGrp);
                    } else if (!bestAudio.isEmpty() && audioPlaylistUrl.isEmpty()) {
                        audioPlaylistUrl = bestAudio;
                    }
                    if (!bestRel.isEmpty()) {
                        activeUrl = resolveRelativeUrl(activeUrl, bestRel);
                        String cachedVar = manifestCache ? getCachedHlsManifest(activeUrl) : null;
                        if (cachedVar != null) {
                            manifest = cachedVar;
                        } else {
                            String[] vResp = splitBodyAndFinalUrl(
                                fetchTextHttpWithFinalUrl(activeUrl, ref, ua, hlsExtraHdr, cancelFlag, rateLimiter, tokenRefresh).finalUrl,
                                activeUrl
                            );
                            manifest = vResp[0];
                            activeUrl = vResp[1];
                        }
                    }
                }

                HlsParsedPlaylist videoPl = parseHlsMediaPlaylist(activeUrl, manifest, ref, ua, hlsExtraHdr, cancelFlag, rateLimiter, hlsFmp4Aes);
                if (videoPl.segUrls.isEmpty()) {
                    // Fallback to fresh live fetch in case cached manifest was incomplete
                    String[] retryResp = splitBodyAndFinalUrl(
                        fetchTextHttpWithFinalUrl(activeUrl, ref, ua, hlsExtraHdr, cancelFlag, rateLimiter, tokenRefresh).finalUrl,
                        activeUrl
                    );
                    videoPl = parseHlsMediaPlaylist(retryResp[1], retryResp[0], ref, ua, hlsExtraHdr, cancelFlag, rateLimiter, hlsFmp4Aes);
                }
                if (videoPl.segUrls.isEmpty()) {
                    throw new IOException("HLS listesinde indirilebilir segment bulunamadı.");
                }

                HlsParsedPlaylist audioPl = null;
                if (!audioPlaylistUrl.isEmpty()) {
                    try {
                        String cachedAud = manifestCache ? getCachedHlsManifest(audioPlaylistUrl) : null;
                        String aBody = cachedAud;
                        String aFinal = audioPlaylistUrl;
                        if (aBody == null) {
                            String[] aResp = splitBodyAndFinalUrl(
                                fetchTextHttpWithFinalUrl(audioPlaylistUrl, ref, ua, hlsExtraHdr, cancelFlag, rateLimiter, tokenRefresh).finalUrl,
                                audioPlaylistUrl
                            );
                            aBody = aResp[0];
                            aFinal = aResp[1];
                        }
                        HlsParsedPlaylist parsedAudio = parseHlsMediaPlaylist(aFinal, aBody, ref, ua, hlsExtraHdr, cancelFlag, rateLimiter, hlsFmp4Aes);
                        if (!parsedAudio.segUrls.isEmpty()) {
                            audioPl = parsedAudio;
                        }
                    } catch (Exception ignored) {
                    }
                }

                int effectiveThreads = rateLimited
                    ? 1
                    : (videoPl.segUrls.size() >= 120 ? Math.min(threads, 2) : threads);
                segPool = Executors.newFixedThreadPool(effectiveThreads);
                newPipePools.put(processId, segPool);

                final AtomicLong totalBytes = new AtomicLong(0);
                final long hlsTransferStartMs = System.currentTimeMillis();
                final int videoSegCount = videoPl.segUrls.size();
                final int combinedTotalSegs = videoSegCount + (audioPl != null ? audioPl.segUrls.size() : 0);
                String firstVidSeg = videoPl.segUrls.get(0).split("\\?")[0].toLowerCase(Locale.ROOT);
                String vidExt = videoPl.hasFmp4 ? ".mp4" : (firstVidSeg.endsWith(".aac") ? ".aac" : ".ts");
                File combinedVideo = new File(stageDir, "combined_v" + vidExt);
                float vSpan = audioPl != null ? 58f : 80f;
                downloadHlsTrackFile(videoPl, stageDir, "vseg", combinedVideo, ref, ua, hlsExtraHdr, segPool, cancelFlag, rateLimiter, latestPctHundredths, processId, 0f, vSpan, totalBytes, hlsTransferStartMs, 0, combinedTotalSegs, effectiveHlsResume, hlsThrottle, appCtx, autoNetworkResume, tokenRefresh);

                File combinedAudio = null;
                if (audioPl != null) {
                    String firstAudSeg = audioPl.segUrls.get(0).split("\\?")[0].toLowerCase(Locale.ROOT);
                    String audExt = audioPl.hasFmp4 ? ".mp4" : (firstAudSeg.endsWith(".aac") ? ".aac" : (firstAudSeg.endsWith(".mp3") ? ".mp3" : ".ts"));
                    combinedAudio = new File(stageDir, "combined_a" + audExt);
                    downloadHlsTrackFile(audioPl, stageDir, "aseg", combinedAudio, ref, ua, hlsExtraHdr, segPool, cancelFlag, rateLimiter, latestPctHundredths, processId, 58f, 22f, totalBytes, hlsTransferStartMs, videoSegCount, combinedTotalSegs, effectiveHlsResume, hlsThrottle, appCtx, autoNetworkResume, tokenRefresh);
                }

                emitNewPipeProgress(processId, 80f, "MP4 video ve ses birleştiriliyor…");
                final MuxProgressListener hlsMuxCb = (frac, stage) ->
                    emitNewPipeProgress(processId, 80f + frac * 19f, stage);

                File docsMorph = getPublicMorphSubDir(appCtx, autoSubFolder ? "Video" : "");
                String baseClean = sanitizeFileName(titleHint.replaceAll("\\.[a-zA-Z0-9]{2,5}$", ""));
                File outFile = uniqueDestinationFile(docsMorph, baseClean + ".mp4");
                try {
                    if (combinedAudio != null) {
                        muxMp4VideoAndAudio(combinedVideo, combinedAudio, outFile, cancelFlag, hlsMuxCb);
                    } else {
                        remuxTsToMp4(combinedVideo, outFile, cancelFlag, hlsMuxCb);
                    }
                } catch (Exception muxErr) {
                    if (combinedAudio != null && mediaHasVideoTrack(combinedVideo) && mediaHasAudioTrack(combinedVideo)) {
                        remuxTsToMp4(combinedVideo, outFile, cancelFlag, hlsMuxCb);
                    } else if (combinedAudio == null && videoPl.hasFmp4 && videoPl.mapInitUrl != null && combinedVideo.length() > 0) {
                        moveOrCopyFile(combinedVideo, outFile);
                    } else {
                        if (outFile.exists()) {
                            //noinspection ResultOfMethodCallIgnored
                            outFile.delete();
                        }
                        throw new IOException("MP4 birleştirme başarısız: " + muxErr.getMessage(), muxErr);
                    }
                }

                if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                if (integrityGuard) {
                    emitNewPipeProgress(processId, 98f, "Dosya doğrulanıyor…");
                    try {
                        verifyDownloadedMediaIntegrity(outFile);
                    } catch (IOException vErr) {
                        if (outFile.exists()) {
                            //noinspection ResultOfMethodCallIgnored
                            outFile.delete();
                        }
                        throw vErr;
                    }
                }
                emitNewPipeProgress(processId, 99f, "Kaydediliyor…");
                String outMime = guessMimeFromFile(outFile.getName());
                try {
                    MediaScannerConnection.scanFile(
                        appCtx,
                        new String[]{outFile.getAbsolutePath()},
                        new String[]{outMime},
                        null
                    );
                } catch (Exception ignored) {
                }

                notifyDownloadCompleteSafe(appCtx, outFile.getName(), outFile.getAbsolutePath(), outMime);
                JSObject ret = new JSObject();
                ret.put("filePath", outFile.getAbsolutePath());
                ret.put("fileName", outFile.getName());
                ret.put("mimeType", outMime);
                ret.put("size", outFile.length());
                ret.put("uri", Uri.fromFile(outFile).toString());
                hlsSucceeded = true;
                call.resolve(ret);
            } catch (InterruptedException ie) {
                call.reject("Cancelled", ie);
            } catch (Throwable t) {
                Throwable cause = t.getCause() != null ? t.getCause() : t;
                if (cancelFlag.get()) {
                    call.reject("Cancelled");
                } else {
                    String msg = cause.getMessage() != null ? cause.getMessage() : cause.getClass().getSimpleName();
                    call.reject("HLS indirme hatası: " + msg);
                }
            } finally {
                if (segPool != null) segPool.shutdownNow();
                abortProcessResources(processId);
                newPipeJobs.remove(processId);
                if (ownedCkptKey) activeHlsStageKeys.remove(ckptKey);
                if (hlsSucceeded || !effectiveHlsResume) {
                    deleteDirRecursive(stageDir);
                }
                releaseWifiLockSafe(wifiLock);
                releaseWakeLockSafe(wakeLock);
                stopDownloadServiceSafe(appCtx);
            }
        });
    }

    @PluginMethod
    public void downloadMuxedStreamsToMp4(PluginCall call) {
        final String videoUrl = call.getString("videoUrl", "");
        final String audioUrl = call.getString("audioUrl", "");
        final String referer = call.getString("referer", "");
        final String origin = call.getString("origin", "");
        final String cookie = call.getString("cookie", "");
        final String customUa = call.getString("userAgent", "");
        final String titleHint = call.getString("title", "morph-video");
        final JSObject callExtraHeaders = call.getObject("extraHeaders");
        final boolean strictMux = Boolean.TRUE.equals(call.getBoolean("strictAudio", false));
        final String processId = call.getString("processId", "mux-" + System.currentTimeMillis());

        if (videoUrl == null || !videoUrl.trim().matches("(?i)^https?://.+")) {
            call.reject("Geçerli bir video bağlantısı girin.");
            return;
        }
        final Context appCtx = getContext() != null ? getContext().getApplicationContext() : null;
        if (appCtx == null) {
            call.reject("Uygulama bağlamı hazır değil.");
            return;
        }
        if (executor.isShutdown()) {
            call.reject("İndirme yürütücüsü kapalı.");
            return;
        }

        final AtomicBoolean cancelFlag = new AtomicBoolean(false);
        newPipeJobs.put(processId, cancelFlag);

        executor.execute(() -> {
            PowerManager.WakeLock wakeLock = acquireWakeLockSafe(appCtx, "mux");
            startDownloadServiceSafe(appCtx, titleHint != null ? titleHint : "Video + Ses");
            File stageDir = new File(appCtx.getCacheDir(), "mux-" + processId.replaceAll("[^a-zA-Z0-9_-]", ""));
            if (!stageDir.exists()) stageDir.mkdirs();
            try {
                final String ua = (customUa != null && !customUa.trim().isEmpty()) ? sanitizeHeaderValue(customUa, 512) : USER_AGENT;
                final String ref = sanitizeHeaderValue(referer, 2048);
                final String effOrigin = sanitizeHeaderValue(origin, 512);
                final String effCookie = sanitizeHeaderValue(cookie, 4096);
                final Map<String, String> extraHdr = new HashMap<>();
                if (!effOrigin.isEmpty()) extraHdr.put("Origin", effOrigin);
                if (!effCookie.isEmpty()) extraHdr.put("Cookie", effCookie);
                if (callExtraHeaders != null) {
                    Iterator<String> hk = callExtraHeaders.keys();
                    while (hk.hasNext()) {
                        String key = hk.next();
                        String val = callExtraHeaders.getString(key, "");
                        if (key != null && !key.trim().isEmpty() && val != null && !val.trim().isEmpty()) {
                            extraHdr.put(sanitizeHeaderValue(key, 128), sanitizeHeaderValue(val, 2048));
                        }
                    }
                }

                File videoPart = new File(stageDir, "video_track.mp4");
                emitNewPipeProgress(processId, 6f, "Video akışı indiriliyor…");
                downloadStreamWithHeadersToFile(videoUrl.trim(), videoPart, ref, ua, extraHdr, cancelFlag, (dl, tot) -> {
                    float pct = tot > 0 ? (6f + (dl * 56f / tot)) : 34f;
                    emitNewPipeProgress(processId, pct, "Video: " + formatBytesReadable(dl));
                });

                boolean vHasVideo = mediaHasVideoTrack(videoPart);
                boolean vHasAudio = mediaHasAudioTrack(videoPart);

                File docsMorph = getPublicMorphDir(appCtx);
                String baseClean = sanitizeFileName((titleHint != null ? titleHint : "morph-video").replaceAll("\\.[a-zA-Z0-9]{2,5}$", ""));
                File outFile = uniqueDestinationFile(docsMorph, baseClean + ".mp4");

                if (vHasVideo && vHasAudio) {
                    emitNewPipeProgress(processId, 95f, "Video + ses hazır, kaydediliyor…");
                    moveOrCopyFile(videoPart, outFile);
                } else if (audioUrl != null && audioUrl.trim().matches("(?i)^https?://.+")) {
                    File audioPart = new File(stageDir, "audio_track.m4a");
                    emitNewPipeProgress(processId, 62f, "Ses izi indiriliyor…");
                    try {
                        downloadStreamWithHeadersToFile(audioUrl.trim(), audioPart, ref, ua, extraHdr, cancelFlag, (dl, tot) -> {
                            float pct = tot > 0 ? (62f + (dl * 18f / tot)) : 72f;
                            emitNewPipeProgress(processId, pct, "Ses: " + formatBytesReadable(dl));
                        });
                        final MuxProgressListener streamMuxCb = (frac, stage) ->
                            emitNewPipeProgress(processId, 80f + frac * 19f, stage);
                        if (vHasVideo) {
                            emitNewPipeProgress(processId, 80f, "MP4 video ve ses birleştiriliyor…");
                            muxMp4VideoAndAudio(videoPart, audioPart, outFile, cancelFlag, streamMuxCb);
                        } else if (mediaHasVideoTrack(audioPart) && vHasAudio) {
                            emitNewPipeProgress(processId, 80f, "MP4 video ve ses birleştiriliyor…");
                            muxMp4VideoAndAudio(audioPart, videoPart, outFile, cancelFlag, streamMuxCb);
                        } else {
                            throw new IOException("Birleştirilecek uyumlu video/ses izi bulunamadı.");
                        }
                    } catch (Exception muxErr) {
                        if (!strictMux && vHasVideo && videoPart.exists() && videoPart.length() > 0) {
                            moveOrCopyFile(videoPart, outFile);
                        } else {
                            throw muxErr;
                        }
                    }
                } else {
                    if (strictMux && !vHasAudio) {
                        throw new IOException("Geçerli bir ses akışı bulunamadı (sessiz video engellendi).");
                    }
                    moveOrCopyFile(videoPart, outFile);
                }

                String outMime = guessMimeFromFile(outFile.getName());
                try {
                    MediaScannerConnection.scanFile(appCtx, new String[]{outFile.getAbsolutePath()}, new String[]{outMime}, null);
                } catch (Exception ignored) {}

                notifyDownloadCompleteSafe(appCtx, outFile.getName());
                JSObject ret = new JSObject();
                ret.put("filePath", outFile.getAbsolutePath());
                ret.put("fileName", outFile.getName());
                ret.put("mimeType", outMime);
                ret.put("size", outFile.length());
                ret.put("uri", Uri.fromFile(outFile).toString());
                call.resolve(ret);
            } catch (InterruptedException ie) {
                call.reject("Cancelled", ie);
            } catch (Throwable t) {
                Throwable cause = t.getCause() != null ? t.getCause() : t;
                if (cancelFlag.get()) {
                    call.reject("Cancelled");
                } else {
                    String msg = cause.getMessage() != null ? cause.getMessage() : cause.getClass().getSimpleName();
                    call.reject("Video + ses birleştirme hatası: " + msg);
                }
            } finally {
                newPipeJobs.remove(processId);
                deleteDirRecursive(stageDir);
                releaseWakeLockSafe(wakeLock);
                stopDownloadServiceSafe(appCtx);
            }
        });
    }

    private void downloadStreamWithHeadersToFile(
        String streamUrl,
        File destFile,
        String referer,
        String ua,
        Map<String, String> baseExtraHdr,
        AtomicBoolean cancelFlag,
        ByteProgressListener onProgress
    ) throws IOException, InterruptedException {
        downloadStreamWithHeadersToFile(streamUrl, destFile, referer, ua, baseExtraHdr, cancelFlag, onProgress, null, false);
    }

    private void downloadStreamWithHeadersToFile(
        String streamUrl,
        File destFile,
        String referer,
        String ua,
        Map<String, String> baseExtraHdr,
        AtomicBoolean cancelFlag,
        ByteProgressListener onProgress,
        Context appCtx,
        boolean autoNetworkResume
    ) throws IOException, InterruptedException {
        downloadStreamWithHeadersToFile(streamUrl, destFile, referer, ua, baseExtraHdr, cancelFlag, onProgress, appCtx, autoNetworkResume, false);
    }

    private void downloadStreamWithHeadersToFile(
        String streamUrl,
        File destFile,
        String referer,
        String ua,
        Map<String, String> baseExtraHdr,
        AtomicBoolean cancelFlag,
        ByteProgressListener onProgress,
        Context appCtx,
        boolean autoNetworkResume,
        boolean tokenRefresh
    ) throws IOException, InterruptedException {
        long downloaded = 0L;
        long totalBytes = -1L;
        boolean append = false;
        int consecutiveErrs = 0;
        boolean refreshedTokenOnce = false;
        String overrideCookie = null;
        while (true) {
            if (cancelFlag.get()) throw new InterruptedException("Cancelled");
            Map<String, String> hdr = new HashMap<>();
            if (baseExtraHdr != null) hdr.putAll(baseExtraHdr);
            if (overrideCookie != null && !overrideCookie.isEmpty()) {
                hdr.put("Cookie", overrideCookie);
            }
            long rangeEnd = totalBytes > 0
                ? Math.min(totalBytes - 1, downloaded + RANGE_CHUNK_BYTES - 1)
                : (downloaded + RANGE_CHUNK_BYTES - 1);
            hdr.put("Range", "bytes=" + downloaded + "-" + rangeEnd);

            HttpURLConnection conn = null;
            boolean isPartial;
            try {
                RedirectResult rr = openFollowingRedirectsEx("GET", streamUrl, referer, ua, hdr, 30000);
                conn = rr.conn;
                int status = conn.getResponseCode();
                isPartial = (status == HttpURLConnection.HTTP_PARTIAL);
                if (isPartial && totalBytes <= 0) {
                    String cr = conn.getHeaderField("Content-Range");
                    if (cr != null && cr.contains("/")) {
                        String totPart = cr.substring(cr.lastIndexOf('/') + 1).trim();
                        if (!"*".equals(totPart)) {
                            try { totalBytes = Long.parseLong(totPart); } catch (NumberFormatException ignored) {}
                        }
                    }
                } else if (!isPartial && totalBytes <= 0) {
                    long cl = conn.getContentLengthLong();
                    if (cl > 0) totalBytes = cl;
                    downloaded = 0L;
                    append = false;
                }
                try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(destFile, append)) {
                    byte[] buf = new byte[64 * 1024];
                    int r;
                    boolean firstBlock = !append;
                    long lastEmit = 0L;
                    while ((r = in.read(buf)) != -1) {
                        if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                        if (firstBlock) {
                            firstBlock = false;
                            if (isHtmlHeadBytes(buf, r, conn.getContentType())) {
                                throw new IOException("Sunucu medya yerine HTML yanıtı döndürdü.");
                            }
                        }
                        out.write(buf, 0, r);
                        downloaded += r;
                        long now = System.currentTimeMillis();
                        if (onProgress != null && now - lastEmit >= 160L) {
                            lastEmit = now;
                            onProgress.onProgress(downloaded, totalBytes);
                        }
                    }
                }
                consecutiveErrs = 0;
            } catch (IOException ioe) {
                if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                if (ioe instanceof HttpStatusException) {
                    int hs = ((HttpStatusException) ioe).statusCode;
                    if ((hs == 401 || hs == 403) && tokenRefresh && !refreshedTokenOnce) {
                        refreshedTokenOnce = true;
                        String refreshed = sanitizeHeaderValue(getMergedCookieForUrl(streamUrl, referer), 4096);
                        String prevCookie = overrideCookie != null ? overrideCookie : (baseExtraHdr != null ? baseExtraHdr.get("Cookie") : "");
                        if (!refreshed.isEmpty() && !refreshed.equals(prevCookie)) {
                            overrideCookie = refreshed;
                            if (baseExtraHdr != null) {
                                try {
                                    baseExtraHdr.put("Cookie", refreshed);
                                } catch (UnsupportedOperationException ignored) {
                                }
                            }
                            continue;
                        }
                    }
                }
                consecutiveErrs++;
                if (!autoNetworkResume || consecutiveErrs > 3) {
                    throw ioe;
                }
                if (appCtx != null && !isDeviceNetworkAvailable(appCtx)) {
                    waitForNetworkReconnect(appCtx, cancelFlag, 90_000L, null);
                } else {
                    Thread.sleep(Math.min(4000L, 1000L * consecutiveErrs));
                }
                continue;
            } finally {
                if (conn != null) conn.disconnect();
            }
            if (onProgress != null) onProgress.onProgress(downloaded, totalBytes);
            append = true;
            if (!isPartial || totalBytes <= 0 || downloaded >= totalBytes) break;
        }
    }

    @Override
    protected void handleOnDestroy() {
        try {
            for (AtomicBoolean cancelFlag : newPipeJobs.values()) {
                cancelFlag.set(true);
            }
            newPipeJobs.clear();
            for (AtomicBoolean cancelFlag : diskJobs.values()) {
                cancelFlag.set(true);
            }
            diskJobs.clear();
            for (Map.Entry<String, AtomicBoolean> entry : ytDlpCancelFlags.entrySet()) {
                entry.getValue().set(true);
                abortProcessResources(entry.getKey());
            }
            ytDlpCancelFlags.clear();
            for (String procId : new ArrayList<>(activeYtDlpIds)) {
                try {
                    YoutubeDL.getInstance().destroyProcessById(procId);
                } catch (Throwable ignored) {
                }
                try {
                    YoutubeDL.getInstance().destroyProcessById(procId + "-pair");
                } catch (Throwable ignored) {
                }
                abortProcessResources(procId);
            }
            activeYtDlpIds.clear();
            for (Process proc : new ArrayList<>(activeFfmpegProcs.values())) {
                if (proc != null) {
                    try {
                        proc.destroyForcibly();
                    } catch (Throwable ignored) {
                    }
                }
            }
            activeFfmpegProcs.clear();
            cancelledFfmpegIds.clear();
            synchronized (activeDialogs) {
                for (WeakReference<Dialog> ref : activeDialogs) {
                    Dialog d = ref.get();
                    if (d != null && d.isShowing()) {
                        try {
                            d.dismiss();
                        } catch (Throwable ignored) {
                        }
                    }
                }
                activeDialogs.clear();
            }
            synchronized (activeWebViews) {
                for (WeakReference<WebView> ref : activeWebViews) {
                    WebView wv = ref.get();
                    if (wv != null) {
                        try {
                            wv.stopLoading();
                            wv.onPause();
                            wv.loadUrl("about:blank");
                            ViewParent vp = wv.getParent();
                            if (vp instanceof ViewGroup) {
                                ((ViewGroup) vp).removeView(wv);
                            }
                            wv.removeAllViews();
                            wv.destroy();
                        } catch (Throwable ignored) {
                        }
                    }
                }
                activeWebViews.clear();
            }
            executor.shutdownNow();
            snifferProbeExecutor.shutdownNow();
        } catch (Throwable ignored) {
        }
        super.handleOnDestroy();
    }

    private static void verifyDownloadedMediaIntegrity(File file) throws IOException {
        if (file == null || !file.exists() || file.length() <= 0) {
            throw new IOException("İndirilen dosya boş (0 byte).");
        }
        byte[] head = new byte[(int) Math.min(256, file.length())];
        try (FileInputStream fis = new FileInputStream(file)) {
            int n = fis.read(head);
            if (n > 10) {
                String snippet = new String(head, 0, n, StandardCharsets.UTF_8).trim().toLowerCase(Locale.ROOT);
                if (snippet.startsWith("<!doctype html") || snippet.startsWith("<html") || snippet.startsWith("<head")) {
                    throw new IOException("Sunucu video yerine HTML hata sayfası (403/404) döndürdü.");
                }
            }
        }
    }

    @PluginMethod
    public void downloadDashToMp4(PluginCall call) {
        final String url = call.getString("url", "");
        final String referer = call.getString("referer", "");
        final String origin = call.getString("origin", "");
        final String cookie = call.getString("cookie", "");
        final String customUa = call.getString("userAgent", "");
        final String titleHint = call.getString("title", "morph-dash");
        final boolean manifestCache = !Boolean.FALSE.equals(call.getBoolean("manifestCache", true));
        final boolean autoNetworkResume = !Boolean.FALSE.equals(call.getBoolean("autoNetworkResume", true));
        final boolean integrityGuard = !Boolean.FALSE.equals(call.getBoolean("integrityGuard", true));
        final boolean tokenRefresh = !Boolean.FALSE.equals(call.getBoolean("tokenRefresh", true));
        final JSObject callExtraHeaders = call.getObject("extraHeaders");
        final String processId = call.getString("processId", "dash-" + System.currentTimeMillis());

        if (url == null || !url.trim().matches("(?i)^https?://.+")) {
            call.reject("Geçerli bir DASH (.mpd) bağlantısı girin.");
            return;
        }
        final Context appCtx = getContext() != null ? getContext().getApplicationContext() : null;
        if (appCtx == null) {
            call.reject("Uygulama bağlamı hazır değil.");
            return;
        }
        final AtomicBoolean cancelFlag = new AtomicBoolean(false);
        newPipeJobs.put(processId, cancelFlag);
        requestNotificationPermissionIfNeeded();

        executor.execute(() -> {
            PowerManager.WakeLock wakeLock = acquireWakeLockSafe(appCtx, "dash");
            startDownloadServiceSafe(appCtx, titleHint != null ? titleHint : "DASH Video");
            File stageDir = new File(appCtx.getCacheDir(), "dash-" + processId.replaceAll("[^a-zA-Z0-9_-]", ""));
            if (!stageDir.exists()) stageDir.mkdirs();
            try {
                final String ua = (customUa != null && !customUa.trim().isEmpty()) ? sanitizeHeaderValue(customUa, 512) : USER_AGENT;
                final String ref = sanitizeHeaderValue(referer, 2048);
                final String effOrigin = sanitizeHeaderValue(origin, 512);
                final String effCookie = sanitizeHeaderValue(cookie, 4096);
                final Map<String, String> extraHdr = new ConcurrentHashMap<>();
                if (!effOrigin.isEmpty()) extraHdr.put("Origin", effOrigin);
                if (!effCookie.isEmpty()) extraHdr.put("Cookie", effCookie);
                if (callExtraHeaders != null) {
                    Iterator<String> hk = callExtraHeaders.keys();
                    while (hk.hasNext()) {
                        String key = hk.next();
                        String val = callExtraHeaders.getString(key, "");
                        if (key != null && !key.trim().isEmpty() && val != null && !val.trim().isEmpty()) {
                            extraHdr.put(sanitizeHeaderValue(key, 128), sanitizeHeaderValue(val, 2048));
                        }
                    }
                }
                String activeUrl = url.trim();
                String mpdBody = manifestCache ? getCachedHlsManifest(activeUrl) : null;
                if (mpdBody == null || mpdBody.isEmpty()) {
                    HlsRateLimiter rl = new HlsRateLimiter(processId, false, n -> emitNewPipeProgress(processId, 10f, n));
                    String[] resp = splitBodyAndFinalUrl(
                        fetchTextHttpWithFinalUrl(activeUrl, ref, ua, extraHdr, cancelFlag, rl, tokenRefresh).finalUrl,
                        activeUrl
                    );
                    mpdBody = resp[0];
                    activeUrl = resp[1];
                }
                if (mpdBody == null || !mpdBody.contains("<BaseURL")) {
                    throw new IOException("DASH manifestinde doğrudan BaseURL akışı bulunamadı (yt-dlp yedeğine geçiliyor).");
                }
                // Extract BaseURL candidates for video and audio AdaptationSets
                String bestVideoUrl = "";
                String bestAudioUrl = "";
                Matcher adaptMatcher = Pattern.compile("(?is)<AdaptationSet([^>]*)>(.*?)</AdaptationSet>").matcher(mpdBody);
                while (adaptMatcher.find()) {
                    String attrs = adaptMatcher.group(1) != null ? adaptMatcher.group(1).toLowerCase(Locale.ROOT) : "";
                    String block = adaptMatcher.group(2) != null ? adaptMatcher.group(2) : "";
                    boolean isAudio = attrs.contains("audio");
                    boolean isVideo = attrs.contains("video") || !isAudio;
                    Matcher baseM = Pattern.compile("(?is)<BaseURL[^>]*>([^<]+)</BaseURL>").matcher(block);
                    String lastBase = "";
                    while (baseM.find()) {
                        String cand = baseM.group(1).trim().replace("&amp;", "&");
                        if (!cand.isEmpty()) lastBase = resolveRelativeUrl(activeUrl, cand);
                    }
                    if (!lastBase.isEmpty()) {
                        if (isAudio && bestAudioUrl.isEmpty()) bestAudioUrl = lastBase;
                        else if (isVideo) bestVideoUrl = lastBase;
                    }
                }
                if (bestVideoUrl.isEmpty()) {
                    throw new IOException("DASH manifestinde indirilebilir video akışı bulunamadı.");
                }
                File videoPart = new File(stageDir, "dash_v.mp4");
                emitNewPipeProgress(processId, 18f, "DASH video indiriliyor…");
                downloadStreamWithHeadersToFile(bestVideoUrl, videoPart, ref, ua, extraHdr, cancelFlag, (dl, tot) -> {
                    float pct = tot > 0 ? (18f + (dl * 48f / tot)) : 42f;
                    emitNewPipeProgress(processId, pct, "DASH Video: " + formatBytesReadable(dl));
                }, appCtx, autoNetworkResume, tokenRefresh);
                if (integrityGuard) verifyDownloadedMediaIntegrity(videoPart);

                File docsMorph = getPublicMorphDir(appCtx);
                String baseClean = sanitizeFileName((titleHint != null ? titleHint : "morph-dash").replaceAll("\\.[a-zA-Z0-9]{2,5}$", ""));
                File outFile = uniqueDestinationFile(docsMorph, baseClean + ".mp4");

                if (!bestAudioUrl.isEmpty() && !bestAudioUrl.equals(bestVideoUrl)) {
                    File audioPart = new File(stageDir, "dash_a.m4a");
                    emitNewPipeProgress(processId, 68f, "DASH ses indiriliyor…");
                    downloadStreamWithHeadersToFile(bestAudioUrl, audioPart, ref, ua, extraHdr, cancelFlag, (dl, tot) -> {
                        float pct = tot > 0 ? (68f + (dl * 14f / tot)) : 75f;
                        emitNewPipeProgress(processId, pct, "DASH Ses: " + formatBytesReadable(dl));
                    }, appCtx, autoNetworkResume, tokenRefresh);
                    if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                    if (integrityGuard) {
                        emitNewPipeProgress(processId, 83f, "Ses dosyası kontrol ediliyor…");
                        verifyDownloadedMediaIntegrity(audioPart);
                    }
                    emitNewPipeProgress(processId, 84f, "MP4 video ve ses birleştiriliyor…");
                    muxMp4VideoAndAudio(videoPart, audioPart, outFile, cancelFlag, (frac, st) ->
                        emitNewPipeProgress(processId, 84f + frac * 15f, st)
                    );
                } else {
                    moveOrCopyFile(videoPart, outFile);
                }
                if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                if (integrityGuard) {
                    emitNewPipeProgress(processId, 99f, "Dosya doğrulanıyor…");
                    verifyDownloadedMediaIntegrity(outFile);
                }
                emitNewPipeProgress(processId, 99f, "Kaydediliyor…");

                String outMime = guessMimeFromFile(outFile.getName());
                try {
                    MediaScannerConnection.scanFile(appCtx, new String[]{outFile.getAbsolutePath()}, new String[]{outMime}, null);
                } catch (Exception ignored) {}

                notifyDownloadCompleteSafe(appCtx, outFile.getName());
                JSObject ret = new JSObject();
                ret.put("filePath", outFile.getAbsolutePath());
                ret.put("fileName", outFile.getName());
                ret.put("mimeType", outMime);
                ret.put("size", outFile.length());
                ret.put("uri", Uri.fromFile(outFile).toString());
                call.resolve(ret);
            } catch (InterruptedException ie) {
                call.reject("Cancelled", ie);
            } catch (Throwable t) {
                if (cancelFlag.get()) call.reject("Cancelled");
                else call.reject("DASH indirme hatası: " + (t.getMessage() != null ? t.getMessage() : t.getClass().getSimpleName()));
            } finally {
                newPipeJobs.remove(processId);
                deleteDirRecursive(stageDir);
                releaseWakeLockSafe(wakeLock);
                stopDownloadServiceSafe(appCtx);
            }
        });
    }

    @PluginMethod
    public void getNativeFfmpegStatus(PluginCall call) {
        final Context appCtx = getContext() != null ? getContext().getApplicationContext() : null;
        if (appCtx == null) {
            JSObject ret = new JSObject();
            ret.put("available", false);
            ret.put("binaryPath", "");
            call.resolve(ret);
            return;
        }
        executor.execute(() -> {
            JSObject ret = new JSObject();
            try {
                File bin = ensureNativeFfmpegReady(appCtx);
                ret.put("available", bin != null && bin.exists() && bin.canExecute());
                ret.put("binaryPath", bin != null ? bin.getAbsolutePath() : "");
            } catch (Throwable t) {
                ret.put("available", false);
                ret.put("binaryPath", "");
                ret.put("error", t.getMessage() != null ? t.getMessage() : t.getClass().getSimpleName());
            }
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void ffmpegCancel(PluginCall call) {
        final String jobId = call.getString("jobId", "");
        boolean killed = false;
        if (jobId != null && !jobId.isEmpty()) {
            cancelledFfmpegIds.add(jobId);
            Process p = activeFfmpegProcs.remove(jobId);
            if (p != null) {
                try {
                    p.destroyForcibly();
                    killed = true;
                } catch (Throwable ignored) {
                }
            } else {
                killed = true;
            }
        }
        JSObject ret = new JSObject();
        ret.put("cancelled", killed);
        call.resolve(ret);
    }

    @PluginMethod
    public void bgJobNotificationStart(PluginCall call) {
        final Context appCtx = getContext() != null ? getContext().getApplicationContext() : null;
        requestNotificationPermissionIfNeeded();
        if (appCtx != null) {
            String title = call.getString("title", "Morph Video İşleniyor");
            String label = call.getString("label", "Video dışa aktarılıyor…");
            activeJsBgNotifs.incrementAndGet();
            startDownloadServiceSafe(appCtx, label, title);
        }
        call.resolve();
    }

    @PluginMethod
    public void bgJobNotificationProgress(PluginCall call) {
        final Context appCtx = getContext() != null ? getContext().getApplicationContext() : null;
        if (appCtx != null && activeFgDownloads.get() > 0) {
            String title = call.getString("title", "Morph Video İşleniyor");
            String label = call.getString("label", "Video işleniyor…");
            int progress = call.getInt("progress", -1);
            String speedText = call.getString("speedText", null);
            String etaText = call.getString("etaText", null);
            updateDownloadServiceProgressSafe(appCtx, label, progress, 0L, 0, title, speedText, etaText);
        }
        call.resolve();
    }

    @PluginMethod
    public void bgJobNotificationComplete(PluginCall call) {
        final Context appCtx = getContext() != null ? getContext().getApplicationContext() : null;
        if (appCtx != null) {
            String completeTitle = call.getString("completeTitle", "Video hazır");
            String label = call.getString("label", "Dışa aktarma tamamlandı");
            String filePath = call.getString("filePath", null);
            String mimeType = call.getString("mimeType", null);
            notifyDownloadCompleteSafe(appCtx, label, filePath, mimeType, completeTitle);
        }
        call.resolve();
    }

    @PluginMethod
    public void bgJobNotificationStop(PluginCall call) {
        final Context appCtx = getContext() != null ? getContext().getApplicationContext() : null;
        int cur = activeJsBgNotifs.decrementAndGet();
        if (cur < 0) activeJsBgNotifs.set(0);
        if (appCtx != null && activeFgDownloads.get() > 0) {
            stopDownloadServiceSafe(appCtx);
        }
        call.resolve();
    }

    private static double parseFfmpegClockSec(String hms) {
        if (hms == null || hms.trim().isEmpty()) return 0.0;
        String[] parts = hms.trim().split(":");
        if (parts.length != 3) return 0.0;
        try {
            double h = Double.parseDouble(parts[0]);
            double m = Double.parseDouble(parts[1]);
            double s = Double.parseDouble(parts[2]);
            double total = h * 3600.0 + m * 60.0 + s;
            return Double.isFinite(total) && total > 0.0 ? total : 0.0;
        } catch (Throwable ignored) {
            return 0.0;
        }
    }

    @PluginMethod
    public void ffmpegRun(PluginCall call) {
        final String jobId = call.getString("jobId", "ff-" + System.currentTimeMillis());
        final String workDirRel = call.getString("workDirRel", "");
        final JSArray argsArr = call.getArray("args");
        final Context appCtx = getContext() != null ? getContext().getApplicationContext() : null;
        if (appCtx == null) {
            call.reject("Uygulama bağlamı hazır değil.");
            return;
        }
        if (workDirRel == null || workDirRel.isEmpty() || workDirRel.contains("..") || workDirRel.startsWith("/") || workDirRel.contains("\\")) {
            call.reject("Geçersiz çalışma dizini.");
            return;
        }
        if (argsArr == null || argsArr.length() == 0) {
            call.reject("FFmpeg argümanları boş.");
            return;
        }

        final List<String> argList = new ArrayList<>();
        try {
            for (int i = 0; i < argsArr.length(); i++) {
                String a = argsArr.getString(i);
                if (a != null) argList.add(a);
            }
        } catch (Throwable t) {
            call.reject("FFmpeg argümanları okunamadı.");
            return;
        }

        requestNotificationPermissionIfNeeded();
        final boolean manageFgNotifHere = activeJsBgNotifs.get() <= 0;

        executor.execute(() -> {
            Process proc = null;
            PowerManager.WakeLock wakeLock = acquireWakeLockSafe(appCtx, "ffmpeg");
            if (manageFgNotifHere) {
                startDownloadServiceSafe(appCtx, "Video işleniyor…", "Morph Video İşleniyor");
            }
            try {
                File bin = ensureNativeFfmpegReady(appCtx);
                File cacheRoot = appCtx.getCacheDir().getCanonicalFile();
                File workDir = new File(cacheRoot, workDirRel).getCanonicalFile();
                if (!workDir.getPath().startsWith(cacheRoot.getPath() + File.separator)) {
                    call.reject("Çalışma dizini cache dışına çıkamaz.");
                    return;
                }
                if (!workDir.exists()) workDir.mkdirs();

                List<String> currentArgs = argList;
                int finalRc = 1;
                String finalTail = "";
                File expectedOutFile = resolveFfmpegOutputFileInWorkDir(workDir, argList);

                for (int attempt = 0; attempt < 2; attempt++) {
                    if (cancelledFfmpegIds.contains(jobId)) {
                        call.reject("Cancelled");
                        return;
                    }
                    List<String> cmd = new ArrayList<>(currentArgs.size() + 2);
                    cmd.add(bin.getAbsolutePath());
                    if (!currentArgs.contains("-nostdin")) {
                        cmd.add("-nostdin");
                    }
                    cmd.addAll(currentArgs);

                    ProcessBuilder pb = new ProcessBuilder(cmd);
                    pb.directory(workDir);
                    pb.redirectErrorStream(true);

                    Map<String, String> env = pb.environment();
                    String ldPath = buildNativeFfmpegLdLibraryPath(appCtx, env.get("LD_LIBRARY_PATH"));
                    if (!ldPath.isEmpty()) {
                        env.put("LD_LIBRARY_PATH", ldPath);
                    }

                    proc = pb.start();
                    activeFfmpegProcs.put(jobId, proc);
                    if (cancelledFfmpegIds.contains(jobId)) {
                        try {
                            proc.destroyForcibly();
                        } catch (Throwable ignored) {
                        }
                        call.reject("Cancelled");
                        return;
                    }

                    List<String> logTail = new ArrayList<>();
                    StringBuilder lineBuf = new StringBuilder();
                    double totalDurationSec = 0.0;
                    Pattern durPat = Pattern.compile("Duration:\\s*(\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?)");
                    Pattern timePat = Pattern.compile("time=(\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?)");
                    try (java.io.InputStreamReader isr = new java.io.InputStreamReader(
                        proc.getInputStream(), StandardCharsets.UTF_8
                    )) {
                        int ch;
                        while ((ch = isr.read()) != -1) {
                            if (ch == '\r' || ch == '\n') {
                                if (lineBuf.length() > 0) {
                                    String line = lineBuf.toString();
                                    lineBuf.setLength(0);
                                    if (!line.trim().isEmpty()) {
                                        if (logTail.size() >= 60) logTail.remove(0);
                                        logTail.add(line);
                                        JSObject ev = new JSObject();
                                        ev.put("jobId", jobId);
                                        ev.put("line", line);
                                        notifyListeners("ffmpegProgress", ev);
                                        if (manageFgNotifHere) {
                                            Matcher dm = durPat.matcher(line);
                                            if (dm.find()) {
                                                double d = parseFfmpegClockSec(dm.group(1));
                                                if (d > totalDurationSec) totalDurationSec = d;
                                            }
                                            Matcher tm = timePat.matcher(line);
                                            if (tm.find()) {
                                                double curSec = parseFfmpegClockSec(tm.group(1));
                                                int pct = totalDurationSec > 0.1
                                                    ? Math.max(1, Math.min(99, (int) Math.round((curSec / totalDurationSec) * 100.0)))
                                                    : -1;
                                                updateDownloadServiceProgressSafe(
                                                    appCtx,
                                                    "Video kodlanıyor…",
                                                    pct,
                                                    0L,
                                                    0,
                                                    "Morph Video İşleniyor",
                                                    null,
                                                    null
                                                );
                                            }
                                        }
                                    }
                                }
                            } else {
                                lineBuf.append((char) ch);
                                if (lineBuf.length() >= 2048) {
                                    String line = lineBuf.toString();
                                    lineBuf.setLength(0);
                                    if (logTail.size() >= 60) logTail.remove(0);
                                    logTail.add(line);
                                    JSObject ev = new JSObject();
                                    ev.put("jobId", jobId);
                                    ev.put("line", line);
                                    notifyListeners("ffmpegProgress", ev);
                                }
                            }
                        }
                        if (lineBuf.length() > 0) {
                            String line = lineBuf.toString();
                            if (!line.trim().isEmpty()) {
                                if (logTail.size() >= 60) logTail.remove(0);
                                logTail.add(line);
                                JSObject ev = new JSObject();
                                ev.put("jobId", jobId);
                                ev.put("line", line);
                                notifyListeners("ffmpegProgress", ev);
                            }
                        }
                    }
                    int rc = proc.waitFor();
                    try {
                        proc.destroy();
                    } catch (Throwable ignored) {}
                    proc = null;

                    if (cancelledFfmpegIds.contains(jobId)) {
                        call.reject("Cancelled");
                        return;
                    }
                    String joinedTail = TextUtils.join("\n", logTail);
                    if (rc != 0 && isNativeLinkerFailureText(joinedTail)) {
                        verifiedNativeFfmpegPath = null;
                    }
                    boolean emptyOut = rc == 0 && expectedOutFile != null && (!expectedOutFile.exists() || expectedOutFile.length() == 0L);
                    if (emptyOut) {
                        rc = 1;
                        if (joinedTail.isEmpty()) {
                            joinedTail = "Native FFmpeg produced empty 0-byte output file";
                        }
                    }
                    finalRc = rc;
                    finalTail = joinedTail;

                    if (rc == 0) {
                        break;
                    }
                    if (attempt == 0 && !isNativeLinkerFailureText(joinedTail) && usesHardwareVideoEncoderOrAccel(currentArgs)) {
                        if (expectedOutFile != null && expectedOutFile.exists()) {
                            try {
                                expectedOutFile.delete();
                            } catch (Throwable ignored) {}
                        }
                        currentArgs = withSoftwareEncoderFallback(currentArgs);
                        JSObject retryEv = new JSObject();
                        retryEv.put("jobId", jobId);
                        retryEv.put("line", "[Morph] Video kodlama başarısız (codec/donanım). Yazılım kodlayıcıya geçiliyor... (rc=" + rc + ", retrying with libx264 software encoder)");
                        notifyListeners("ffmpegProgress", retryEv);
                        continue;
                    }
                    break;
                }

                JSObject ret = new JSObject();
                ret.put("rc", finalRc);
                ret.put("logTail", finalTail);
                call.resolve(ret);
            } catch (InterruptedException ie) {
                call.reject("Cancelled", ie);
            } catch (Throwable t) {
                call.reject("Native FFmpeg hatası: " + (t.getMessage() != null ? t.getMessage() : t.getClass().getSimpleName()));
            } finally {
                activeFfmpegProcs.remove(jobId);
                cancelledFfmpegIds.remove(jobId);
                if (proc != null) {
                    try {
                        proc.destroy();
                    } catch (Throwable ignored) {
                    }
                }
                releaseWakeLockSafe(wakeLock);
                if (manageFgNotifHere) {
                    stopDownloadServiceSafe(appCtx);
                }
            }
        });
    }

    @PluginMethod
    public void consumePendingShare(PluginCall call) {
        JSObject payload = pendingSharePayload;
        pendingSharePayload = null;
        if (payload == null) {
            JSObject empty = new JSObject();
            empty.put("text", "");
            empty.put("urls", new JSArray());
            empty.put("files", new JSArray());
            call.resolve(empty);
            return;
        }
        call.resolve(payload);
    }

    private void captureShareIntent(Intent intent, boolean emitEvent) {
        if (intent == null) return;
        String action = intent.getAction();
        // [Roadmap 1.13] Support ACTION_SEND, ACTION_SEND_MULTIPLE, and ACTION_VIEW ("Open with Morph")
        if (!Intent.ACTION_SEND.equals(action)
            && !Intent.ACTION_SEND_MULTIPLE.equals(action)
            && !Intent.ACTION_VIEW.equals(action)) {
            return;
        }
        int intentId = System.identityHashCode(intent);
        if (intentId == lastProcessedShareIntentId) return;
        lastProcessedShareIntentId = intentId;

        Context ctx = getContext();
        if (ctx == null) return;
        final Context appCtx = ctx.getApplicationContext();

        executor.execute(() -> {
            try {
                String sharedText = intent.getStringExtra(Intent.EXTRA_TEXT);
                if (sharedText == null) sharedText = "";
                JSArray urls = new JSArray();
                if (!sharedText.trim().isEmpty()) {
                    Matcher m = Pattern.compile("https?://\\S+", Pattern.CASE_INSENSITIVE).matcher(sharedText);
                    Set<String> seenUrls = new LinkedHashSet<>();
                    while (m.find()) {
                        String found = m.group().replaceAll("[),.;!?\\]]+$", "");
                        if (seenUrls.add(found)) {
                            urls.put(found);
                        }
                    }
                }

                List<Uri> streamUris = new ArrayList<>();
                if (Intent.ACTION_VIEW.equals(action)) {
                    Uri viewUri = intent.getData();
                    if (viewUri != null) {
                        String scheme = viewUri.getScheme() != null ? viewUri.getScheme().toLowerCase(Locale.ROOT) : "";
                        if ("http".equals(scheme) || "https".equals(scheme)) {
                            urls.put(viewUri.toString());
                        } else {
                            streamUris.add(viewUri);
                        }
                    }
                } else if (Intent.ACTION_SEND.equals(action)) {
                    Uri singleUri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                    if (singleUri != null) streamUris.add(singleUri);
                } else if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
                    ArrayList<Uri> multiUris = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                    if (multiUris != null) {
                        for (Uri u : multiUris) {
                            if (u != null) streamUris.add(u);
                        }
                    }
                }
                if (streamUris.isEmpty() && intent.getClipData() != null) {
                    ClipData cd = intent.getClipData();
                    for (int i = 0; i < cd.getItemCount(); i++) {
                        Uri u = cd.getItemAt(i).getUri();
                        if (u != null) streamUris.add(u);
                    }
                }

                JSArray filesArr = new JSArray();
                if (!streamUris.isEmpty()) {
                    File shareDir = new File(appCtx.getCacheDir(), "morph_shared");
                    if (!shareDir.exists()) shareDir.mkdirs();
                    for (Uri uri : streamUris) {
                        if (uri == null) continue;
                        try {
                            String rawName = null;
                            String mime = appCtx.getContentResolver().getType(uri);
                            try (Cursor cursor = appCtx.getContentResolver().query(
                                uri,
                                new String[]{OpenableColumns.DISPLAY_NAME},
                                null,
                                null,
                                null
                            )) {
                                if (cursor != null && cursor.moveToFirst()) {
                                    int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                                    if (idx >= 0) rawName = cursor.getString(idx);
                                }
                            } catch (Throwable ignored) {
                            }
                            String safeName = sanitizeSharedFileName(rawName, mime);
                            File outFile = new File(shareDir, System.currentTimeMillis() + "-" + safeName);
                            long copied = 0L;
                            try (
                                InputStream in = appCtx.getContentResolver().openInputStream(uri);
                                OutputStream out = new FileOutputStream(outFile)
                            ) {
                                if (in == null) continue;
                                byte[] buf = new byte[65536];
                                int read;
                                while ((read = in.read(buf)) != -1) {
                                    out.write(buf, 0, read);
                                    copied += read;
                                }
                            }
                            if (copied > 0L) {
                                JSObject fileObj = new JSObject();
                                fileObj.put("name", safeName);
                                fileObj.put("mimeType", mime != null ? mime : "application/octet-stream");
                                fileObj.put("size", copied);
                                fileObj.put("filePath", outFile.getAbsolutePath());
                                fileObj.put("uri", Uri.fromFile(outFile).toString());
                                filesArr.put(fileObj);
                            } else if (outFile.exists()) {
                                outFile.delete();
                            }
                        } catch (Throwable ignored) {
                        }
                    }
                }

                if (urls.length() == 0 && filesArr.length() == 0 && sharedText.trim().isEmpty()) {
                    return;
                }

                JSObject payload = new JSObject();
                payload.put("text", sharedText.trim());
                payload.put("urls", urls);
                payload.put("files", filesArr);

                try {
                    intent.setAction(null);
                } catch (Throwable ignored) {
                }

                if (emitEvent) {
                    notifyListeners("incomingShare", payload);
                } else {
                    pendingSharePayload = payload;
                }
            } catch (Throwable ignored) {
            }
        });
    }

    private static String sanitizeSharedFileName(String rawName, String mimeType) {
        String base = rawName != null ? rawName.replaceAll("[\\\\/:*?\"<>|\\x00-\\x1F]", "_").trim() : "";
        if (base.isEmpty() || ".".equals(base) || "..".equals(base)) {
            String ext = null;
            if (mimeType != null && !mimeType.isEmpty()) {
                ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(mimeType);
            }
            base = "shared-" + System.currentTimeMillis() + (ext != null && !ext.isEmpty() ? "." + ext : "");
        }
        return base;
    }

    // -------------------------------------------------------------------------
    // AndroidKeyStore AES/GCM Secret Vault + Streaming File Hash (1 MB buffer)
    // -------------------------------------------------------------------------
    private static final String VAULT_PREFS_NAME = "morph_secure_vault";
    private static final String VAULT_KEY_ALIAS_V1 = "morph_vault_aes_v1";
    private static final String VAULT_KEY_ALIAS_V2 = "morph_vault_aes_v2";
    private static final String VAULT_V2_PREFIX = "v2:";
    private static final String VAULT_KEYSTORE_PROVIDER = "AndroidKeyStore";
    private static final String VAULT_CIPHER_TRANSFORMATION = "AES/GCM/NoPadding";
    private static final int VAULT_GCM_IV_BYTES = 12;
    private static final int VAULT_GCM_TAG_BITS = 128;
    private static final int HASH_STREAM_BUFFER_BYTES = 1024 * 1024; // 1 MB

    private SecretKey getOrCreateVaultSecretKeyV2() throws Exception {
        KeyStore keyStore = KeyStore.getInstance(VAULT_KEYSTORE_PROVIDER);
        keyStore.load(null);
        if (keyStore.containsAlias(VAULT_KEY_ALIAS_V2)) {
            KeyStore.Entry entry = keyStore.getEntry(VAULT_KEY_ALIAS_V2, null);
            if (entry instanceof KeyStore.SecretKeyEntry) {
                return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
            }
        }
        KeyGenerator keyGen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, VAULT_KEYSTORE_PROVIDER);
        KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
                VAULT_KEY_ALIAS_V2,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setRandomizedEncryptionRequired(true)
                .build();
        keyGen.init(spec);
        return keyGen.generateKey();
    }

    private SecretKey getLegacyVaultSecretKeyV1() throws Exception {
        KeyStore keyStore = KeyStore.getInstance(VAULT_KEYSTORE_PROVIDER);
        keyStore.load(null);
        if (keyStore.containsAlias(VAULT_KEY_ALIAS_V1)) {
            KeyStore.Entry entry = keyStore.getEntry(VAULT_KEY_ALIAS_V1, null);
            if (entry instanceof KeyStore.SecretKeyEntry) {
                return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
            }
        }
        return null;
    }

    private void deleteVaultKeyAlias(String alias) {
        try {
            KeyStore keyStore = KeyStore.getInstance(VAULT_KEYSTORE_PROVIDER);
            keyStore.load(null);
            if (keyStore.containsAlias(alias)) {
                keyStore.deleteEntry(alias);
            }
        } catch (Throwable ignored) {
        }
    }

    private void resetVaultKeyAndClearCorruptEntry(String key, boolean deleteKeyAliases) {
        try {
            if (deleteKeyAliases) {
                deleteVaultKeyAlias(VAULT_KEY_ALIAS_V2);
                deleteVaultKeyAlias(VAULT_KEY_ALIAS_V1);
            }
            Context ctx = getContext();
            if (ctx != null) {
                ctx.getSharedPreferences(VAULT_PREFS_NAME, Context.MODE_PRIVATE)
                        .edit()
                        .remove(key)
                        .apply();
            }
        } catch (Throwable ignored) {
        }
    }

    @PluginMethod
    public void saveVaultSecret(PluginCall call) {
        final String key = call.getString("key", "").trim();
        final String value = call.getString("value", null);
        if (key.isEmpty() || value == null) {
            JSObject res = new JSObject();
            res.put("saved", false);
            call.resolve(res);
            return;
        }
        final Context ctx = getContext();
        if (ctx == null) {
            JSObject res = new JSObject();
            res.put("saved", false);
            call.resolve(res);
            return;
        }
        executor.execute(() -> {
            try {
                SecretKey secretKey = getOrCreateVaultSecretKeyV2();
                Cipher cipher = Cipher.getInstance(VAULT_CIPHER_TRANSFORMATION);
                cipher.init(Cipher.ENCRYPT_MODE, secretKey);
                byte[] iv = cipher.getIV();
                if (iv == null || iv.length != VAULT_GCM_IV_BYTES) {
                    throw new IllegalStateException("Unexpected GCM IV length from AndroidKeyStore");
                }
                byte[] ciphertext = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
                byte[] combined = new byte[iv.length + ciphertext.length];
                System.arraycopy(iv, 0, combined, 0, iv.length);
                System.arraycopy(ciphertext, 0, combined, iv.length, ciphertext.length);
                String encoded = VAULT_V2_PREFIX + Base64.encodeToString(combined, Base64.NO_WRAP);
                boolean saved = ctx.getSharedPreferences(VAULT_PREFS_NAME, Context.MODE_PRIVATE)
                        .edit()
                        .putString(key, encoded)
                        .commit();
                JSObject res = new JSObject();
                res.put("saved", saved);
                call.resolve(res);
            } catch (KeyPermanentlyInvalidatedException err) {
                deleteVaultKeyAlias(VAULT_KEY_ALIAS_V2);
                try {
                    SecretKey freshKey = getOrCreateVaultSecretKeyV2();
                    Cipher cipher = Cipher.getInstance(VAULT_CIPHER_TRANSFORMATION);
                    cipher.init(Cipher.ENCRYPT_MODE, freshKey);
                    byte[] iv = cipher.getIV();
                    byte[] ciphertext = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
                    byte[] combined = new byte[iv.length + ciphertext.length];
                    System.arraycopy(iv, 0, combined, 0, iv.length);
                    System.arraycopy(ciphertext, 0, combined, iv.length, ciphertext.length);
                    String encoded = VAULT_V2_PREFIX + Base64.encodeToString(combined, Base64.NO_WRAP);
                    boolean saved = ctx.getSharedPreferences(VAULT_PREFS_NAME, Context.MODE_PRIVATE)
                            .edit()
                            .putString(key, encoded)
                            .commit();
                    JSObject res = new JSObject();
                    res.put("saved", saved);
                    call.resolve(res);
                } catch (Throwable retryErr) {
                    JSObject res = new JSObject();
                    res.put("saved", false);
                    call.resolve(res);
                }
            } catch (Throwable err) {
                JSObject res = new JSObject();
                res.put("saved", false);
                call.resolve(res);
            }
        });
    }

    @PluginMethod
    public void loadVaultSecret(PluginCall call) {
        final String key = call.getString("key", "").trim();
        if (key.isEmpty()) {
            JSObject res = new JSObject();
            res.put("value", JSObject.NULL);
            call.resolve(res);
            return;
        }
        final Context ctx = getContext();
        if (ctx == null) {
            JSObject res = new JSObject();
            res.put("value", JSObject.NULL);
            call.resolve(res);
            return;
        }
        executor.execute(() -> {
            JSObject res = new JSObject();
            res.put("value", JSObject.NULL);
            String encoded = ctx.getSharedPreferences(VAULT_PREFS_NAME, Context.MODE_PRIVATE)
                    .getString(key, null);
            if (encoded == null || encoded.isEmpty()) {
                call.resolve(res);
                return;
            }
            final boolean isV2 = encoded.startsWith(VAULT_V2_PREFIX);
            final String payloadB64 = isV2 ? encoded.substring(VAULT_V2_PREFIX.length()) : encoded;
            try {
                byte[] combined = Base64.decode(payloadB64, Base64.NO_WRAP);
                if (combined.length <= VAULT_GCM_IV_BYTES) {
                    resetVaultKeyAndClearCorruptEntry(key, false);
                    call.resolve(res);
                    return;
                }
                byte[] iv = new byte[VAULT_GCM_IV_BYTES];
                byte[] ciphertext = new byte[combined.length - VAULT_GCM_IV_BYTES];
                System.arraycopy(combined, 0, iv, 0, VAULT_GCM_IV_BYTES);
                System.arraycopy(combined, VAULT_GCM_IV_BYTES, ciphertext, 0, ciphertext.length);

                SecretKey secretKey = isV2 ? getOrCreateVaultSecretKeyV2() : getLegacyVaultSecretKeyV1();
                if (secretKey == null) {
                    resetVaultKeyAndClearCorruptEntry(key, false);
                    call.resolve(res);
                    return;
                }
                Cipher cipher = Cipher.getInstance(VAULT_CIPHER_TRANSFORMATION);
                cipher.init(Cipher.DECRYPT_MODE, secretKey, new GCMParameterSpec(VAULT_GCM_TAG_BITS, iv));
                byte[] plain = cipher.doFinal(ciphertext);
                res.put("value", new String(plain, StandardCharsets.UTF_8));
                call.resolve(res);
            } catch (KeyPermanentlyInvalidatedException err) {
                resetVaultKeyAndClearCorruptEntry(key, true);
                call.resolve(res);
            } catch (AEADBadTagException err) {
                resetVaultKeyAndClearCorruptEntry(key, false);
                call.resolve(res);
            } catch (javax.crypto.BadPaddingException | IllegalArgumentException err) {
                resetVaultKeyAndClearCorruptEntry(key, false);
                call.resolve(res);
            } catch (Throwable err) {
                // O-9: Transient KeyStore/Binder/IO errors must never wipe stored vault secrets.
                call.resolve(res);
            }
        });
    }

    @PluginMethod
    public void deleteVaultSecret(PluginCall call) {
        final String key = call.getString("key", "").trim();
        if (key.isEmpty()) {
            JSObject res = new JSObject();
            res.put("deleted", false);
            call.resolve(res);
            return;
        }
        final Context ctx = getContext();
        if (ctx == null) {
            JSObject res = new JSObject();
            res.put("deleted", false);
            call.resolve(res);
            return;
        }
        executor.execute(() -> {
            JSObject res = new JSObject();
            try {
                boolean deleted = ctx.getSharedPreferences(VAULT_PREFS_NAME, Context.MODE_PRIVATE)
                        .edit()
                        .remove(key)
                        .commit();
                res.put("deleted", deleted);
            } catch (Throwable err) {
                res.put("deleted", false);
            }
            call.resolve(res);
        });
    }

    private boolean isAllowedHashFilePath(Context ctx, File target) {
        try {
            String canonical = target.getCanonicalPath();
            File[] roots = new File[] {
                ctx.getFilesDir(),
                ctx.getCacheDir(),
                ctx.getExternalFilesDir(null),
                ctx.getExternalCacheDir(),
                new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "Morph"),
                new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES), "Morph"),
                new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS), "Morph"),
                new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), "Morph")
            };
            for (File root : roots) {
                if (root == null) continue;
                String rootCanonical = root.getCanonicalPath();
                if (canonical.equals(rootCanonical) || canonical.startsWith(rootCanonical + File.separator)) {
                    return true;
                }
            }
        } catch (Throwable ignored) {
        }
        return false;
    }

    @PluginMethod
    public void hashFile(PluginCall call) {
        final String rawPath = call.getString("filePath", "").trim();
        final String rawAlgo = call.getString("algorithm", "SHA-256").trim().toUpperCase();
        final String algo;
        if ("SHA-512".equals(rawAlgo)) {
            algo = "SHA-512";
        } else if ("MD5".equals(rawAlgo)) {
            algo = "MD5";
        } else {
            algo = "SHA-256";
        }
        if (rawPath.isEmpty()) {
            call.reject("filePath is required");
            return;
        }
        final Context ctx = getContext();
        if (ctx == null) {
            call.reject("Context unavailable");
            return;
        }
        executor.execute(() -> {
            InputStream rawStream = null;
            try {
                if (rawPath.startsWith("content://")) {
                    Uri uri = Uri.parse(rawPath);
                    rawStream = ctx.getContentResolver().openInputStream(uri);
                    if (rawStream == null) {
                        call.reject("Unable to open content URI");
                        return;
                    }
                } else {
                    String path = rawPath.startsWith("file://") ? Uri.parse(rawPath).getPath() : rawPath;
                    if (path == null || path.isEmpty()) {
                        call.reject("Invalid file path");
                        return;
                    }
                    File file = new File(path);
                    if (!isAllowedHashFilePath(ctx, file)) {
                        call.reject("Access outside allowed Morph directories is forbidden");
                        return;
                    }
                    if (!file.exists() || !file.isFile()) {
                        call.reject("File not found");
                        return;
                    }
                    rawStream = new FileInputStream(file);
                }

                MessageDigest digest = MessageDigest.getInstance(algo);
                byte[] buffer = new byte[HASH_STREAM_BUFFER_BYTES];
                long totalSize = 0L;
                try (BufferedInputStream bis = new BufferedInputStream(rawStream, HASH_STREAM_BUFFER_BYTES)) {
                    int read;
                    while ((read = bis.read(buffer)) != -1) {
                        digest.update(buffer, 0, read);
                        totalSize += read;
                    }
                }
                byte[] hashBytes = digest.digest();
                StringBuilder hex = new StringBuilder(hashBytes.length * 2);
                for (byte b : hashBytes) {
                    hex.append(String.format("%02x", b & 0xff));
                }
                JSObject res = new JSObject();
                res.put("hex", hex.toString());
                res.put("size", totalSize);
                call.resolve(res);
            } catch (Throwable err) {
                call.reject(err.getMessage() != null ? err.getMessage() : "hashFile failed");
            } finally {
                if (rawStream != null) {
                    try {
                        rawStream.close();
                    } catch (Throwable ignored) {
                    }
                }
            }
        });
    }
}
