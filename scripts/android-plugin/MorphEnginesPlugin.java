package com.morphstudio.app;

import android.app.Activity;
import android.app.Dialog;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaMuxer;
import android.media.MediaScannerConnection;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Message;
import android.os.PowerManager;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.MediaController;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.VideoView;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.yausername.youtubedl_android.YoutubeDL;
import com.yausername.youtubedl_android.YoutubeDLRequest;
import com.yausername.youtubedl_android.YoutubeDLResponse;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.lang.ref.WeakReference;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import javax.crypto.Cipher;
import javax.crypto.spec.IvParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import javax.annotation.Nonnull;
import kotlin.Unit;
import org.json.JSONArray;
import org.json.JSONObject;
import org.schabi.newpipe.extractor.Image;
import org.schabi.newpipe.extractor.MediaFormat;
import org.schabi.newpipe.extractor.NewPipe;
import org.schabi.newpipe.extractor.downloader.Downloader;
import org.schabi.newpipe.extractor.downloader.Request;
import org.schabi.newpipe.extractor.downloader.Response;
import org.schabi.newpipe.extractor.exceptions.ReCaptchaException;
import org.schabi.newpipe.extractor.localization.Localization;
import org.schabi.newpipe.extractor.stream.AudioStream;
import org.schabi.newpipe.extractor.stream.StreamInfo;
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
    private final ConcurrentHashMap<String, AtomicBoolean> newPipeJobs = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, AtomicBoolean> diskJobs = new ConcurrentHashMap<>();
    private final List<WeakReference<Dialog>> activeDialogs = Collections.synchronizedList(new ArrayList<>());
    private final List<WeakReference<WebView>> activeWebViews = Collections.synchronizedList(new ArrayList<>());
    private volatile boolean newPipeInitialized = false;
    private volatile boolean ytDlpInitialized = false;

    private interface ByteProgressListener {
        void onProgress(long downloadedBytes, long totalBytes);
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
                        while ((r = stream.read(buf)) != -1) {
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

    private synchronized void ensureYtDlpReady(Context appCtx) throws Exception {
        if (!ytDlpInitialized) {
            YoutubeDL.getInstance().init(appCtx);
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

    private static AudioStream pickBestAudioStream(List<AudioStream> audios) {
        if (audios == null || audios.isEmpty()) return null;
        AudioStream bestAudio = null;
        for (AudioStream a : audios) {
            if (!a.isUrl() || a.getContent() == null || a.getContent().isEmpty()) continue;
            if (bestAudio == null) {
                bestAudio = a;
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

    private static VideoStream pickAdaptiveMp4VideoStream(List<VideoStream> videoOnlyList, int targetHeight) {
        if (videoOnlyList == null || videoOnlyList.isEmpty()) return null;
        List<VideoStream> mp4Candidates = new ArrayList<>();
        for (VideoStream v : videoOnlyList) {
            if (!v.isUrl() || v.getContent() == null || v.getContent().isEmpty()) continue;
            if (v.getFormat() != MediaFormat.MPEG_4) continue;
            String codec = v.getCodec() != null ? v.getCodec().toLowerCase(Locale.ROOT) : "";
            // Exclude AV1 so Android hardware MediaMuxer accepts H.264/HEVC tracks universally
            if (codec.startsWith("av01")) continue;
            mp4Candidates.add(v);
        }
        if (mp4Candidates.isEmpty()) return null;

        Collections.sort(mp4Candidates, (a, b) -> {
            int cmp = Integer.compare(b.getHeight(), a.getHeight());
            if (cmp != 0) return cmp;
            boolean aAvc = a.getCodec() != null && a.getCodec().startsWith("avc1");
            boolean bAvc = b.getCodec() != null && b.getCodec().startsWith("avc1");
            return Boolean.compare(bAvc, aAvc);
        });

        for (VideoStream v : mp4Candidates) {
            if (targetHeight <= 0 || v.getHeight() <= targetHeight) {
                return v;
            }
        }
        return mp4Candidates.get(mp4Candidates.size() - 1);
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
                VideoStream muxedChosen = pickMuxedVideoStream(info.getVideoStreams(), targetHeight);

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

                // Modern YouTube DASH fallback: pair adaptive H.264/MP4 video stream + M4A audio stream
                VideoStream adaptiveVideo = pickAdaptiveMp4VideoStream(info.getVideoOnlyStreams(), targetHeight);
                if (adaptiveVideo != null && bestAudio != null && bestAudio.getFormat() == MediaFormat.M4A) {
                    JSObject ret = new JSObject();
                    ret.put("url", adaptiveVideo.getContent());
                    ret.put("audioUrl", bestAudio.getContent());
                    ret.put("title", rawTitle);
                    ret.put("suggestedName", safeBase + ".mp4");
                    ret.put("mimeType", "video/mp4");
                    ret.put("durationSec", durationSec);
                    ret.put("adaptiveMuxRequired", true);
                    ret.put("resolution", adaptiveVideo.getHeight() + "p");
                    if (thumbUrl != null) ret.put("thumbnailUrl", thumbUrl);
                    call.resolve(ret);
                    return;
                }

                if (adaptiveVideo != null) {
                    JSObject ret = new JSObject();
                    ret.put("url", adaptiveVideo.getContent());
                    ret.put("title", rawTitle);
                    ret.put("suggestedName", safeBase + ".mp4");
                    ret.put("mimeType", "video/mp4");
                    ret.put("durationSec", durationSec);
                    ret.put("adaptiveMuxRequired", false);
                    ret.put("resolution", adaptiveVideo.getHeight() + "p");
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

    @PluginMethod
    public void downloadWithNewPipe(PluginCall call) {
        final String url = call.getString("url", "");
        final String mode = call.getString("mode", "video");
        final String quality = call.getString("quality", "720p");
        final String processId = call.getString("processId", "morph-np-" + System.currentTimeMillis());

        if (url == null || url.trim().isEmpty()) {
            call.reject("Bağlantı adresi boş.");
            return;
        }

        final AtomicBoolean cancelFlag = new AtomicBoolean(false);
        newPipeJobs.put(processId, cancelFlag);

        executor.execute(() -> {
            Context appCtx = getContext().getApplicationContext();
            File stageDir = new File(appCtx.getCacheDir(), "newpipe-" + processId.replaceAll("[^a-zA-Z0-9_-]", ""));
            if (!stageDir.exists()) stageDir.mkdirs();

            try {
                ensureNewPipeReady();
                emitNewPipeProgress(processId, 6f, "Akış çözümleniyor…");

                StreamInfo info = StreamInfo.getInfo(url.trim());
                if (cancelFlag.get()) throw new InterruptedException("Cancelled");

                String rawTitle = info.getName() != null ? info.getName().trim() : "morph-media";
                String safeBase = sanitizeBaseName(rawTitle);

                File docsMorph = getPublicMorphDir(appCtx);
                File producedFile;
                String finalMime;

                if ("thumbnail".equalsIgnoreCase(mode)) {
                    List<Image> thumbs = info.getThumbnails();
                    if (thumbs == null || thumbs.isEmpty()) {
                        throw new IOException("Bu içerikte kapak görseli bulunamadı.");
                    }
                    String thumbUrl = thumbs.get(thumbs.size() - 1).getUrl();
                    producedFile = new File(stageDir, safeBase + "-cover.jpg");
                    downloadStreamRangeChunked(thumbUrl, producedFile, cancelFlag, (dl, tot) -> {
                        float pct = tot > 0 ? (10f + (dl * 86f / tot)) : 55f;
                        emitNewPipeProgress(processId, pct, "Kapak indiriliyor…");
                    });
                    finalMime = "image/jpeg";
                } else if ("audio".equalsIgnoreCase(mode)) {
                    AudioStream bestAudio = pickBestAudioStream(info.getAudioStreams());
                    if (bestAudio == null) {
                        throw new IOException("NewPipe uygun ses akışı bulamadı.");
                    }
                    MediaFormat fmt = bestAudio.getFormat();
                    String ext = fmt != null && fmt.getSuffix() != null ? fmt.getSuffix() : "m4a";
                    finalMime = fmt != null && fmt.getMimeType() != null ? fmt.getMimeType() : "audio/mp4";
                    producedFile = new File(stageDir, safeBase + "." + ext);
                    downloadStreamRangeChunked(bestAudio.getContent(), producedFile, cancelFlag, (dl, tot) -> {
                        float pct = tot > 0 ? (12f + (dl * 84f / tot)) : 50f;
                        emitNewPipeProgress(processId, pct, "Ses indiriliyor…");
                    });
                } else {
                    int targetHeight = parseQualityHeight(quality);
                    VideoStream muxed = pickMuxedVideoStream(info.getVideoStreams(), targetHeight);

                    // Prefer adaptive DASH when targetHeight > muxed height (e.g. 720p/1080p) or when muxed is absent
                    VideoStream adaptiveVideo = pickAdaptiveMp4VideoStream(info.getVideoOnlyStreams(), targetHeight);
                    AudioStream bestAudio = pickBestAudioStream(info.getAudioStreams());
                    boolean canMuxAdaptive =
                        adaptiveVideo != null && bestAudio != null && bestAudio.getFormat() == MediaFormat.M4A;

                    if (canMuxAdaptive && (muxed == null || adaptiveVideo.getHeight() > muxed.getHeight())) {
                        File videoPart = new File(stageDir, "video_track.mp4");
                        File audioPart = new File(stageDir, "audio_track.m4a");
                        producedFile = new File(stageDir, safeBase + ".mp4");

                        downloadStreamRangeChunked(adaptiveVideo.getContent(), videoPart, cancelFlag, (dl, tot) -> {
                            float pct = tot > 0 ? (10f + (dl * 62f / tot)) : 40f;
                            emitNewPipeProgress(processId, pct, "Video akışı indiriliyor (" + adaptiveVideo.getHeight() + "p)…");
                        });

                        downloadStreamRangeChunked(bestAudio.getContent(), audioPart, cancelFlag, (dl, tot) -> {
                            float pct = tot > 0 ? (72f + (dl * 19f / tot)) : 82f;
                            emitNewPipeProgress(processId, pct, "Ses kanalı indiriliyor…");
                        });

                        emitNewPipeProgress(processId, 93f, "Ses ve video birleştiriliyor…");
                        muxMp4VideoAndAudio(videoPart, audioPart, producedFile, cancelFlag);
                        finalMime = "video/mp4";
                    } else if (muxed != null) {
                        MediaFormat fmt = muxed.getFormat();
                        String ext = fmt != null && fmt.getSuffix() != null ? fmt.getSuffix() : "mp4";
                        finalMime = fmt != null && fmt.getMimeType() != null ? fmt.getMimeType() : "video/mp4";
                        producedFile = new File(stageDir, safeBase + "." + ext);
                        downloadStreamRangeChunked(muxed.getContent(), producedFile, cancelFlag, (dl, tot) -> {
                            float pct = tot > 0 ? (10f + (dl * 86f / tot)) : 50f;
                            emitNewPipeProgress(processId, pct, "Video indiriliyor…");
                        });
                    } else {
                        throw new IOException("NewPipe bu video için uyumlu MP4 akışı bulamadı.");
                    }
                }

                if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                if (!producedFile.exists() || producedFile.length() <= 0) {
                    throw new IOException("NewPipe çıktı dosyası oluşturulamadı.");
                }

                String cleanName = sanitizeFileName(producedFile.getName());
                File finalDest = uniqueDestinationFile(docsMorph, cleanName);
                moveOrCopyFile(producedFile, finalDest);

                JSObject ret = new JSObject();
                ret.put("filePath", finalDest.getAbsolutePath());
                ret.put("fileName", finalDest.getName());
                ret.put("mimeType", finalMime);
                ret.put("size", finalDest.length());
                ret.put("uri", Uri.fromFile(finalDest).toString());
                ret.put("title", rawTitle);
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
        }
        JSObject ret = new JSObject();
        ret.put("cancelled", cancelled);
        call.resolve(ret);
    }

    private void emitNewPipeProgress(String processId, float progress, String line) {
        JSObject ev = new JSObject();
        ev.put("processId", processId);
        ev.put("progress", Math.max(0f, Math.min(100f, progress)));
        ev.put("line", line != null ? line : "");
        notifyListeners("newpipeProgress", ev);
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
            conn.setRequestProperty("Range", "bytes=" + downloaded + "-" + rangeEnd);

            int status = conn.getResponseCode();
            if (status < 200 || status >= 300) {
                conn.disconnect();
                throw new IOException("Medya akışı HTTP " + status + " döndürdü.");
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

            try (
                InputStream in = conn.getInputStream();
                FileOutputStream out = new FileOutputStream(destFile, append)
            ) {
                byte[] buf = new byte[64 * 1024];
                int r;
                long lastEmit = 0L;
                while ((r = in.read(buf)) != -1) {
                    if (cancelFlag.get()) throw new InterruptedException("Cancelled");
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

            if (onProgress != null) {
                onProgress.onProgress(downloaded, totalBytes);
            }

            append = true;
            if (!isPartial || totalBytes <= 0 || downloaded >= totalBytes) {
                break;
            }
        }
    }

    private static void startDownloadServiceSafe(Context appCtx, String label) {
        if (appCtx == null) return;
        try {
            String pkg = MorphEnginesPlugin.class.getPackage() != null
                ? MorphEnginesPlugin.class.getPackage().getName()
                : appCtx.getPackageName();
            Class<?> svcClass;
            try {
                svcClass = Class.forName(pkg + ".MorphDownloadService");
            } catch (ClassNotFoundException ignored) {
                svcClass = Class.forName(appCtx.getPackageName() + ".MorphDownloadService");
            }
            Intent intent = new Intent(appCtx, svcClass);
            intent.setAction("com.morphstudio.app.START_DOWNLOAD");
            intent.putExtra("label", label != null ? label : "İndirme sürüyor");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                appCtx.startForegroundService(intent);
            } else {
                appCtx.startService(intent);
            }
        } catch (Exception ignored) {
        }
    }

    private static void stopDownloadServiceSafe(Context appCtx) {
        if (appCtx == null) return;
        try {
            String pkg = MorphEnginesPlugin.class.getPackage() != null
                ? MorphEnginesPlugin.class.getPackage().getName()
                : appCtx.getPackageName();
            Class<?> svcClass;
            try {
                svcClass = Class.forName(pkg + ".MorphDownloadService");
            } catch (ClassNotFoundException ignored) {
                svcClass = Class.forName(appCtx.getPackageName() + ".MorphDownloadService");
            }
            Intent intent = new Intent(appCtx, svcClass);
            appCtx.stopService(intent);
        } catch (Exception ignored) {
        }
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

    private static ByteBuffer ensureSampleBuffer(ByteBuffer buf, long sampleSize) {
        if (sampleSize <= 0 || sampleSize <= buf.capacity()) return buf;
        int target = (int) Math.min(32L * 1024L * 1024L, Math.max(sampleSize + 65536L, (long) buf.capacity() * 2L));
        return ByteBuffer.allocate(target);
    }

    private static void muxMp4VideoAndAudio(
        File videoFile,
        File audioFile,
        File outputFile,
        AtomicBoolean cancelFlag
    ) throws IOException, InterruptedException {
        MediaExtractor videoExtractor = new MediaExtractor();
        MediaExtractor audioExtractor = new MediaExtractor();
        MediaMuxer muxer = null;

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

            muxer = new MediaMuxer(outputFile.getAbsolutePath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            int dstVideoTrack = muxer.addTrack(videoFormat);
            int dstAudioTrack = muxer.addTrack(audioFormat);
            muxer.start();

            ByteBuffer buffer = ByteBuffer.allocate(2 * 1024 * 1024);
            MediaCodec.BufferInfo bufferInfo = new MediaCodec.BufferInfo();

            buffer = copyExtractorSamples(videoExtractor, muxer, dstVideoTrack, buffer, bufferInfo, cancelFlag);
            copyExtractorSamples(audioExtractor, muxer, dstAudioTrack, buffer, bufferInfo, cancelFlag);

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

    private static ByteBuffer copyExtractorSamples(
        MediaExtractor extractor,
        MediaMuxer muxer,
        int muxerTrackIndex,
        ByteBuffer buffer,
        MediaCodec.BufferInfo info,
        AtomicBoolean cancelFlag
    ) throws InterruptedException {
        long lastPtsUs = -1L;
        long basePtsUs = Long.MIN_VALUE;
        while (true) {
            if (cancelFlag.get()) throw new InterruptedException("Cancelled");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                buffer = ensureSampleBuffer(buffer, extractor.getSampleSize());
            }
            info.offset = 0;
            info.size = extractor.readSampleData(buffer, 0);
            if (info.size < 0) break;

            long pts = extractor.getSampleTime();
            if (pts < 0) break;
            if (basePtsUs == Long.MIN_VALUE) {
                basePtsUs = pts > 1_000_000L ? pts : 0L;
            }
            pts = Math.max(0L, pts - basePtsUs);
            if (pts <= lastPtsUs) {
                pts = lastPtsUs + 1L;
            }
            lastPtsUs = pts;
            info.presentationTimeUs = pts;

            int exFlags = extractor.getSampleFlags();
            int codecFlags = 0;
            if ((exFlags & MediaExtractor.SAMPLE_FLAG_SYNC) != 0) {
                codecFlags |= MediaCodec.BUFFER_FLAG_KEY_FRAME;
            }
            info.flags = codecFlags;

            muxer.writeSampleData(muxerTrackIndex, buffer, info);
            extractor.advance();
        }
        return buffer;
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
                .trim()
                .toLowerCase(Locale.ROOT);
            if (
                s.startsWith("<!doctype") ||
                s.startsWith("<html") ||
                s.startsWith("<head") ||
                s.contains("just a moment") ||
                s.contains("challenge-platform") ||
                s.contains("cf-browser-verification")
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
        return "";
    }

    private void emitDiskProgress(String processId, long bytes, long total, long speedBps, int etaSec, String state) {
        JSObject ev = new JSObject();
        ev.put("processId", processId);
        ev.put("bytes", bytes);
        ev.put("total", total);
        ev.put("speedBps", speedBps);
        ev.put("etaSec", etaSec);
        ev.put("state", state != null ? state : "downloading");
        notifyListeners("diskProgress", ev);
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
        }
        JSObject ret = new JSObject();
        ret.put("cancelled", cancelled);
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadUrlToDisk(PluginCall call) {
        final String rawUrl = call.getString("url", "");
        final String requestedName = call.getString("fileName", "");
        final String referer = call.getString("referer", "");
        final String customUa = call.getString("userAgent", "");
        final Integer connObj = call.getInt("connections", 4);
        final int connections = connObj != null ? Math.max(1, Math.min(8, connObj)) : 4;
        final String processId = call.getString("processId", "disk-" + System.currentTimeMillis());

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

        executor.execute(() -> {
            PowerManager.WakeLock wakeLock = acquireWakeLockSafe(appCtx, "disk");
            startDownloadServiceSafe(appCtx, requestedName != null && !requestedName.isEmpty() ? requestedName : "Medya indiriliyor");
            ExecutorService chunkPool = null;
            try {
                final String ua = (customUa != null && !customUa.trim().isEmpty()) ? customUa.trim() : USER_AGENT;
                final String ref = referer != null ? referer.trim() : "";

                // Probe metadata via HEAD then fallback to GET Range 0-0
                String finalUrl = trimmedUrl;
                long totalBytes = -1L;
                boolean acceptRanges = false;
                String etag = "";
                String lastMod = "";
                String cdHeader = "";
                String contentType = "";

                try {
                    RedirectResult headRes = openFollowingRedirectsEx("HEAD", trimmedUrl, ref, ua, null, 20000);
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

                if (isHtmlHeadBytes(null, 0, contentType)) {
                    throw new IOException("Sunucu medya yerine HTML web sayfası döndürdü. Akış Avcısı ile gerçek video akışını yakalayın.");
                }

                if (totalBytes <= 0 || !acceptRanges || contentType == null || contentType.isEmpty()) {
                    Map<String, String> probeHdr = new HashMap<>();
                    probeHdr.put("Range", "bytes=0-0");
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
                String hashKey = sha256Hex(trimmedUrl).substring(0, 16);
                File partFile = new File(docsMorph, resolvedName + "." + hashKey + ".morphpart");
                File metaFile = new File(appCtx.getCacheDir(), "morphpart-" + hashKey + ".json");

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

                    final AtomicLong downloadedAtomic = new AtomicLong(alreadyBytes);
                    final AtomicLong lastEmitMs = new AtomicLong(0L);
                    final Object metaLock = new Object();
                    final String effUrl = finalUrl;
                    final String effEtag = etag != null ? etag : "";
                    final String effLastMod = lastMod != null ? lastMod : "";
                    final long effTotalBytes = totalBytes;

                    chunkPool = Executors.newFixedThreadPool(connections);
                    List<Future<?>> futures = new ArrayList<>();
                    for (int idx = 0; idx < numChunks; idx++) {
                        if (doneChunks[idx]) continue;
                        final int cIdx = idx;
                        final long cStart = cIdx * chunkSize;
                        final long cEnd = Math.min(effTotalBytes - 1, cStart + chunkSize - 1);
                        futures.add(chunkPool.submit(() -> {
                            IOException lastErr = null;
                            for (int attempt = 0; attempt < 4; attempt++) {
                                if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                                HttpURLConnection cConn = null;
                                long chunkRead = 0L;
                                try {
                                    Map<String, String> chHdr = new HashMap<>();
                                    chHdr.put("Range", "bytes=" + cStart + "-" + cEnd);
                                    RedirectResult rr = openFollowingRedirectsEx("GET", effUrl, ref, ua, chHdr, 35000);
                                    cConn = rr.conn;
                                    try (InputStream in = cConn.getInputStream(); RandomAccessFile raf = new RandomAccessFile(partFile, "rw")) {
                                        raf.seek(cStart);
                                        byte[] buf = new byte[64 * 1024];
                                        int n;
                                        long expectedLen = (cEnd - cStart) + 1;
                                        while ((n = in.read(buf)) > 0) {
                                            if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                                            if (cIdx == 0 && chunkRead == 0L && isHtmlHeadBytes(buf, n, cConn.getContentType())) {
                                                throw new IOException("Sunucu medya yerine HTML yanıtı döndürdü.");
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
                                            }
                                        }
                                        if (chunkRead < expectedLen) {
                                            throw new IOException("Parça eksik indi (" + chunkRead + "/" + expectedLen + ")");
                                        }
                                    }
                                    synchronized (metaLock) {
                                        doneChunks[cIdx] = true;
                                        try {
                                            JSONObject mj = new JSONObject();
                                            mj.put("totalBytes", effTotalBytes);
                                            mj.put("etag", effEtag);
                                            mj.put("lastModified", effLastMod);
                                            JSONArray ja = new JSONArray();
                                            for (boolean dc : doneChunks) ja.put(dc);
                                            mj.put("done", ja);
                                            try (FileOutputStream mfos = new FileOutputStream(metaFile)) {
                                                mfos.write(mj.toString().getBytes(StandardCharsets.UTF_8));
                                            }
                                        } catch (Exception ignored) {
                                        }
                                    }
                                    return null;
                                } catch (IOException ioe) {
                                    if (chunkRead > 0) downloadedAtomic.addAndGet(-chunkRead);
                                    lastErr = ioe;
                                    if (attempt < 3) Thread.sleep(500L * (attempt + 1));
                                } finally {
                                    if (cConn != null) cConn.disconnect();
                                }
                            }
                            throw lastErr != null ? lastErr : new IOException("Parça indirilemedi");
                        }));
                    }
                    for (Future<?> f : futures) {
                        f.get();
                    }
                } else {
                    // Sequential single-stream download (with resume if server supports Range)
                    long existing = (acceptRanges && partFile.exists() && totalBytes > 0 && partFile.length() < totalBytes) ? partFile.length() : 0L;
                    Map<String, String> hdr = new HashMap<>();
                    if (existing > 0) {
                        hdr.put("Range", "bytes=" + existing + "-");
                    }
                    RedirectResult rr = openFollowingRedirectsEx("GET", finalUrl, ref, ua, hdr, 45000);
                    HttpURLConnection conn = rr.conn;
                    try {
                        finalUrl = rr.finalUrl;
                        int code = conn.getResponseCode();
                        boolean resuming = existing > 0 && code == HttpURLConnection.HTTP_PARTIAL;
                        long written = resuming ? existing : 0L;
                        if (totalBytes <= 0) {
                            long cl = conn.getContentLengthLong();
                            if (cl > 0) totalBytes = cl;
                        }
                        try (InputStream in = conn.getInputStream(); FileOutputStream fos = new FileOutputStream(partFile, resuming)) {
                            byte[] buf = new byte[64 * 1024];
                            int n;
                            boolean firstBlock = !resuming;
                            long lastEmit = 0L;
                            while ((n = in.read(buf)) > 0) {
                                if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                                if (firstBlock) {
                                    firstBlock = false;
                                    if (isHtmlHeadBytes(buf, n, conn.getContentType())) {
                                        throw new IOException("Sunucu medya yerine HTML sayfası döndürdü.");
                                    }
                                }
                                fos.write(buf, 0, n);
                                written += n;
                                long now = System.currentTimeMillis();
                                if (now - lastEmit >= 180L) {
                                    lastEmit = now;
                                    long elapsedMs = Math.max(1L, now - startMs);
                                    long bps = (written * 1000L) / elapsedMs;
                                    int eta = (totalBytes > 0 && bps > 0) ? (int) ((totalBytes - written) / bps) : 0;
                                    emitDiskProgress(processId, written, totalBytes, bps, eta, "downloading");
                                }
                            }
                        }
                        if (written <= 0 || (totalBytes > 0 && written < totalBytes)) {
                            throw new IOException("İndirme eksik tamamlandı (" + written + "/" + totalBytes + " B).");
                        }
                    } finally {
                        conn.disconnect();
                    }
                }

                if (!partFile.exists() || partFile.length() <= 0) {
                    throw new IOException("İndirilen dosya boş.");
                }

                File finalDest = uniqueDestinationFile(docsMorph, resolvedName);
                moveOrCopyFile(partFile, finalDest);
                if (metaFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    metaFile.delete();
                }

                String finalMime = guessMimeFromFile(finalDest.getName());
                if ((finalMime == null || finalMime.equals("application/octet-stream")) && contentType != null && !contentType.isEmpty()) {
                    finalMime = contentType.split(";")[0].trim();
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

                JSObject ret = new JSObject();
                ret.put("filePath", finalDest.getAbsolutePath());
                ret.put("fileName", finalDest.getName());
                ret.put("mimeType", finalMime);
                ret.put("size", finalDest.length());
                ret.put("uri", fileUriStr);
                ret.put("finalUrl", finalUrl);
                call.resolve(ret);
            } catch (InterruptedException ie) {
                call.reject("Cancelled", ie);
            } catch (Exception e) {
                Throwable cause = e.getCause() != null ? e.getCause() : e;
                if (cancelFlag.get()) {
                    call.reject("Cancelled", e);
                } else {
                    call.reject("Disk indirme hatası: " + cause.getMessage(), e);
                }
            } finally {
                if (chunkPool != null) chunkPool.shutdownNow();
                diskJobs.remove(processId);
                releaseWakeLockSafe(wakeLock);
                stopDownloadServiceSafe(appCtx);
            }
        });
    }

    @PluginMethod
    public void downloadWithYtDlp(PluginCall call) {
        final String url = call.getString("url", "");
        final String mode = call.getString("mode", "video");
        final String quality = call.getString("quality", "720p");
        final Integer fragsObj = call.getInt("concurrentFragments", 4);
        final int concurrentFragments = fragsObj != null ? Math.max(1, Math.min(16, fragsObj)) : 4;
        final String processId = call.getString("processId", "morph-" + System.currentTimeMillis());
        final String referer = call.getString("referer", "");
        final String customUa = call.getString("userAgent", "");

        final String trimmedUrl = url != null ? url.trim() : "";
        if (trimmedUrl.isEmpty() || !trimmedUrl.matches("(?i)^https?://.+") || trimmedUrl.startsWith("-")) {
            call.reject("Geçerli bir http/https bağlantısı girin.");
            return;
        }
        final Context appCtx = getContext() != null ? getContext().getApplicationContext() : null;
        if (appCtx == null) {
            call.reject("Uygulama bağlamı hazır değil.");
            return;
        }

        executor.execute(() -> {
            File stageDir = new File(appCtx.getCacheDir(), "ytdlp-" + processId.replaceAll("[^a-zA-Z0-9_-]", ""));
            if (!stageDir.exists()) stageDir.mkdirs();

            try {
                ensureYtDlpReady(appCtx);

                YoutubeDLRequest req = new YoutubeDLRequest(trimmedUrl);
                req.addOption("--no-playlist");
                req.addOption("--no-mtime");
                req.addOption("--windows-filenames");
                req.addOption("--concurrent-fragments", concurrentFragments);
                req.addOption("--retries", "10");
                req.addOption("--fragment-retries", "10");
                if (referer != null && !referer.trim().isEmpty()) {
                    req.addOption("--referer", referer.trim());
                }
                try {
                    String ck = CookieManager.getInstance().getCookie(trimmedUrl);
                    if (ck != null && !ck.isEmpty()) {
                        req.addOption("--add-header", "Cookie:" + ck);
                    }
                } catch (Exception ignored) {
                }
                if (customUa != null && !customUa.trim().isEmpty()) {
                    req.addOption("--user-agent", customUa.trim());
                } else {
                    req.addOption("--user-agent", USER_AGENT);
                }
                req.addOption("-o", new File(stageDir, "%(title).80B.%(ext)s").getAbsolutePath());

                if ("audio".equalsIgnoreCase(mode)) {
                    req.addOption("-f", "bestaudio[ext=m4a]/bestaudio/best");
                } else if ("thumbnail".equalsIgnoreCase(mode)) {
                    req.addOption("--write-thumbnail");
                    req.addOption("--skip-download");
                } else {
                    int h = parseQualityHeight(quality);
                    if (h > 0) {
                        req.addOption(
                            "-f",
                            "best[height<=" + h + "][ext=mp4]/best[height<=" + h + "]/best[ext=mp4]/best"
                        );
                    } else {
                        req.addOption("-f", "best[ext=mp4]/best");
                    }
                }

                YoutubeDLResponse response = YoutubeDL.getInstance().execute(
                    req,
                    processId,
                    false,
                    (Float progress, Long etaInSeconds, String line) -> {
                        JSObject ev = new JSObject();
                        ev.put("processId", processId);
                        ev.put("progress", progress != null ? progress : 0f);
                        ev.put("etaSec", etaInSeconds != null ? etaInSeconds : 0L);
                        ev.put("line", line != null ? line : "");
                        notifyListeners("ytdlpProgress", ev);
                        return Unit.INSTANCE;
                    }
                );

                File produced = findLargestOutputFile(stageDir);
                if (produced == null || !produced.exists() || produced.length() <= 0) {
                    throw new IOException(
                        "yt-dlp çıktı dosyası oluşturmadı (kod " + response.getExitCode() + ")."
                    );
                }

                File docsMorph = getPublicMorphDir(appCtx);
                String cleanName = sanitizeFileName(produced.getName());
                File finalDest = uniqueDestinationFile(docsMorph, cleanName);

                moveOrCopyFile(produced, finalDest);
                String mime = guessMimeFromFile(finalDest.getName());
                String ver = YoutubeDL.getInstance().version(appCtx);

                JSObject ret = new JSObject();
                ret.put("filePath", finalDest.getAbsolutePath());
                ret.put("fileName", finalDest.getName());
                ret.put("mimeType", mime);
                ret.put("size", finalDest.length());
                ret.put("uri", Uri.fromFile(finalDest).toString());
                ret.put("ytdlpVersion", ver != null && !ver.isEmpty() ? ver : "bundled-0.18.1");
                call.resolve(ret);
            } catch (YoutubeDL.CanceledException ce) {
                call.reject("Cancelled", ce);
            } catch (Exception e) {
                call.reject("yt-dlp indirme hatası: " + e.getMessage(), e);
            } finally {
                deleteDirRecursive(stageDir);
            }
        });
    }

    @PluginMethod
    public void cancelYtDlp(PluginCall call) {
        final String processId = call.getString("processId", "");
        boolean cancelled = false;
        if (processId != null && !processId.isEmpty()) {
            try {
                cancelled = YoutubeDL.getInstance().destroyProcessById(processId);
            } catch (Exception ignored) {}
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

        android.app.Activity activity = getActivity();
        Context launchCtx = (activity != null && !activity.isFinishing()) ? activity : appCtx;

        try {
            android.content.Intent installIntent = new android.content.Intent(android.content.Intent.ACTION_VIEW);
            installIntent.setDataAndType(contentUri, "application/vnd.android.package-archive");
            installIntent.addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
            installIntent.addFlags(android.content.Intent.FLAG_ACTIVITY_CLEAR_TOP);
            if (launchCtx == appCtx) {
                installIntent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
            }
            launchCtx.startActivity(installIntent);
            return true;
        } catch (Exception ignoredView) {
            try {
                android.content.Intent fallbackIntent = new android.content.Intent(android.content.Intent.ACTION_INSTALL_PACKAGE);
                fallbackIntent.setData(contentUri);
                fallbackIntent.addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
                if (launchCtx == appCtx) {
                    fallbackIntent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
                }
                launchCtx.startActivity(fallbackIntent);
                return true;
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
                return false;
            }
        }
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
            "github.com/husedogan/morph/",
            "github.com/husedogan/morphmobile/"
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
        File docsMorph = new File(
            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS),
            "Morph"
        );
        if (!docsMorph.exists() && !docsMorph.mkdirs()) {
            docsMorph = new File(appCtx.getExternalFilesDir(null), "Morph");
            if (!docsMorph.exists()) docsMorph.mkdirs();
        }
        return docsMorph;
    }

    private static File uniqueDestinationFile(File dir, String cleanName) {
        File dest = new File(dir, cleanName);
        if (dest.exists()) {
            int dot = cleanName.lastIndexOf('.');
            String base = dot > 0 ? cleanName.substring(0, dot) : cleanName;
            String ext = dot > 0 ? cleanName.substring(dot) : "";
            dest = new File(dir, base + "-" + (System.currentTimeMillis() % 10000) + ext);
        }
        return dest;
    }

    private static int parseQualityHeight(String q) {
        if (q == null || q.equalsIgnoreCase("best")) return 0;
        String digits = q.replaceAll("\\D+", "");
        if (digits.isEmpty()) return 720;
        try {
            return Integer.parseInt(digits);
        } catch (NumberFormatException e) {
            return 720;
        }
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

    private static File findLargestOutputFile(File dir) {
        File[] files = dir.listFiles();
        if (files == null || files.length == 0) return null;
        File best = null;
        for (File f : files) {
            if (f.isDirectory()) continue;
            String n = f.getName().toLowerCase(Locale.ROOT);
            if (n.endsWith(".part") || n.endsWith(".ytdl") || n.endsWith(".temp")) continue;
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
        String[] adTokens = new String[]{
            "plseo.com", "popads", "popcash", "propellerads", "adsterra",
            "doubleclick.net", "googlesyndication", "juicyads", "exoclick",
            "clickadu", "hilltopads", "monetag", "trafficjunky", "adsco.re",
            "onclkds", "tsyndicate", "yandex.ru/metrika", "mc.yandex",
            "reklam", "bet", "casino", "1xbet", "mostbet"
        };
        for (String tok : adTokens) {
            if (host.contains(tok) || lower.contains("://" + tok)) return true;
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
        final Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable");
            return;
        }

        activity.runOnUiThread(() -> {
            final Map<String, JSObject> captured = Collections.synchronizedMap(new LinkedHashMap<>());
            final AtomicBoolean resolved = new AtomicBoolean(false);
            final String[] currentPage = new String[]{startUrl};
            final String[] lastSubFrameUrl = new String[]{""};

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

            // Modern Top Glass Toolbar with safe-area status bar padding
            LinearLayout bar = new LinearLayout(activity);
            bar.setOrientation(LinearLayout.HORIZONTAL);
            bar.setGravity(Gravity.CENTER_VERTICAL);
            int topPad = getStatusBarHeightPx(activity) + dp(activity, 8);
            bar.setPadding(dp(activity, 12), topPad, dp(activity, 12), dp(activity, 10));
            bar.setBackgroundColor(Color.parseColor("#0D0D16"));

            Button backBtn = new Button(activity);
            backBtn.setText("‹");
            backBtn.setTextSize(18f);
            backBtn.setTextColor(Color.parseColor("#D4D4E4"));
            backBtn.setBackground(makeRoundedBg(Color.parseColor("#181826"), dp(activity, 18), Color.parseColor("#2A2A3E"), dp(activity, 1)));
            backBtn.setPadding(0, 0, 0, 0);
            LinearLayout.LayoutParams navBtnLp = new LinearLayout.LayoutParams(dp(activity, 34), dp(activity, 34));
            navBtnLp.setMargins(0, 0, dp(activity, 6), 0);
            backBtn.setLayoutParams(navBtnLp);

            Button reloadBtn = new Button(activity);
            reloadBtn.setText("↻");
            reloadBtn.setTextSize(15f);
            reloadBtn.setTextColor(Color.parseColor("#D4D4E4"));
            reloadBtn.setBackground(makeRoundedBg(Color.parseColor("#181826"), dp(activity, 18), Color.parseColor("#2A2A3E"), dp(activity, 1)));
            reloadBtn.setPadding(0, 0, 0, 0);
            LinearLayout.LayoutParams reloadLp = new LinearLayout.LayoutParams(dp(activity, 34), dp(activity, 34));
            reloadLp.setMargins(0, 0, dp(activity, 10), 0);
            reloadBtn.setLayoutParams(reloadLp);

            LinearLayout infoCol = new LinearLayout(activity);
            infoCol.setOrientation(LinearLayout.VERTICAL);
            LinearLayout.LayoutParams infoLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
            infoLp.setMargins(0, 0, dp(activity, 8), 0);
            infoCol.setLayoutParams(infoLp);

            final TextView hostText = new TextView(activity);
            hostText.setText(!startHost.isEmpty() ? startHost : "Tarayıcı");
            hostText.setTextColor(Color.parseColor("#F4F4FA"));
            hostText.setTextSize(12.5f);
            hostText.setSingleLine(true);
            hostText.setEllipsize(TextUtils.TruncateAt.END);

            final TextView statusText = new TextView(activity);
            statusText.setText("0 akış • oynatıcıyı aç");
            statusText.setTextColor(Color.parseColor("#A78BFA"));
            statusText.setTextSize(11f);
            statusText.setSingleLine(true);
            statusText.setEllipsize(TextUtils.TruncateAt.END);

            infoCol.addView(hostText);
            infoCol.addView(statusText);

            Button doneBtn = new Button(activity);
            doneBtn.setText("Akışları Al");
            doneBtn.setAllCaps(false);
            doneBtn.setTextSize(12.5f);
            doneBtn.setTextColor(Color.WHITE);
            GradientDrawable gradDone = new GradientDrawable(
                GradientDrawable.Orientation.LEFT_RIGHT,
                new int[]{Color.parseColor("#EC4899"), Color.parseColor("#8B5CF6")}
            );
            gradDone.setCornerRadius(dp(activity, 20));
            doneBtn.setBackground(gradDone);
            doneBtn.setPadding(dp(activity, 14), 0, dp(activity, 14), 0);
            LinearLayout.LayoutParams doneLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(activity, 34));
            doneLp.setMargins(0, 0, dp(activity, 6), 0);
            doneBtn.setLayoutParams(doneLp);

            Button closeBtn = new Button(activity);
            closeBtn.setText("✕");
            closeBtn.setTextSize(13f);
            closeBtn.setTextColor(Color.parseColor("#A1A1B5"));
            closeBtn.setBackground(makeRoundedBg(Color.parseColor("#181826"), dp(activity, 17), Color.parseColor("#2A2A3E"), dp(activity, 1)));
            closeBtn.setPadding(0, 0, 0, 0);
            closeBtn.setLayoutParams(new LinearLayout.LayoutParams(dp(activity, 34), dp(activity, 34)));

            bar.addView(backBtn);
            bar.addView(reloadBtn);
            bar.addView(infoCol);
            bar.addView(doneBtn);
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
            ws.setUserAgentString(
                (customUa != null && !customUa.trim().isEmpty()) ? customUa.trim() : USER_AGENT
            );

            // Bottom live capture feedback strip (with navigation bar safe-area padding)
            final TextView bottomFeed = new TextView(activity);
            bottomFeed.setText("Sayfadaki videoyu oynat; M3U8 / MP4 akışları otomatik yakalanır.");
            bottomFeed.setTextColor(Color.parseColor("#9CA3AF"));
            bottomFeed.setTextSize(11.5f);
            bottomFeed.setSingleLine(true);
            bottomFeed.setEllipsize(TextUtils.TruncateAt.END);
            bottomFeed.setBackgroundColor(Color.parseColor("#0D0D16"));
            int bottomSafePad = getNavigationBarHeightPx(activity) + dp(activity, 12);
            bottomFeed.setPadding(dp(activity, 14), dp(activity, 10), dp(activity, 14), bottomSafePad);

            // Error recovery card (replaces ugly white Android error page)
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

            Button retryPageBtn = new Button(activity);
            retryPageBtn.setText("Tekrar Dene");
            retryPageBtn.setAllCaps(false);
            retryPageBtn.setTextColor(Color.WHITE);
            retryPageBtn.setBackground(gradDone);
            retryPageBtn.setPadding(dp(activity, 20), dp(activity, 8), dp(activity, 20), dp(activity, 8));
            retryPageBtn.setOnClickListener(v -> {
                errorCard.setVisibility(View.GONE);
                webView.loadUrl(currentPage[0]);
            });

            errorCard.addView(errorTitle);
            errorCard.addView(errorDetail);
            errorCard.addView(retryPageBtn);

            FrameLayout webContainer = new FrameLayout(activity);
            webContainer.addView(webView, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            webContainer.addView(errorCard, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

            final Runnable finishCapture = () -> {
                if (!resolved.compareAndSet(false, true)) return;
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                        CookieManager.getInstance().flush();
                    }
                } catch (Exception ignored) {
                }
                JSArray arr = new JSArray();
                synchronized (captured) {
                    for (JSObject obj : captured.values()) {
                        arr.put(obj);
                    }
                }
                try {
                    webView.stopLoading();
                    webView.destroy();
                } catch (Exception ignored) {
                }
                if (dialog.isShowing()) {
                    try {
                        dialog.dismiss();
                    } catch (Exception ignored) {
                    }
                }
                JSObject res = new JSObject();
                res.put("streams", arr);
                call.resolve(res);
            };

            final class SnifferJsBridge {
                @JavascriptInterface
                public void reportStream(String rawStreamUrl, String kindHint, String extHint, String pageRef) {
                    if (rawStreamUrl == null || !rawStreamUrl.startsWith("http")) return;
                    String cleanExt = (extHint != null && !extHint.isEmpty()) ? extHint.toUpperCase(Locale.ROOT) : "M3U8";
                    String cleanKind = (kindHint != null && !kindHint.isEmpty()) ? kindHint : "stream";
                    String frameRef = (pageRef != null && pageRef.startsWith("http")) ? pageRef : (!lastSubFrameUrl[0].isEmpty() ? lastSubFrameUrl[0] : currentPage[0]);
                    if (!captured.containsKey(rawStreamUrl)) {
                        JSObject item = new JSObject();
                        item.put("url", rawStreamUrl);
                        item.put("kind", cleanKind);
                        item.put("ext", cleanExt);
                        String pathPart = Uri.parse(rawStreamUrl).getLastPathSegment();
                        String label = (pathPart != null && !pathPart.isEmpty()) ? pathPart : cleanExt + " Stream";
                        item.put("label", label);
                        item.put("referer", frameRef);
                        item.put("frameUrl", frameRef);
                        item.put("sourceFrame", "JS-Spy");
                        captured.put(rawStreamUrl, item);

                        final int count = captured.size();
                        final String badge = cleanExt + " • " + label;
                        activity.runOnUiThread(() -> {
                            statusText.setText(count + " akış yakalandı");
                            statusText.setTextColor(Color.parseColor("#34D399"));
                            bottomFeed.setText("Yakalandı: " + badge);
                            bottomFeed.setTextColor(Color.parseColor("#E4E4EE"));
                        });
                    }
                }
            }
            webView.addJavascriptInterface(new SnifferJsBridge(), "MorphSniffer");

            webView.setWebChromeClient(new WebChromeClient() {
                @Override
                public void onProgressChanged(WebView view, int newProgress) {
                    loadBar.setProgress(newProgress);
                    loadBar.setVisibility(newProgress >= 100 ? View.INVISIBLE : View.VISIBLE);
                }

                @Override
                public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                    return false;
                }
            });

            webView.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    String reqUrl = request != null && request.getUrl() != null ? request.getUrl().toString() : "";
                    if (isLikelyAdOrRedirectUrl(reqUrl)) {
                        activity.runOnUiThread(() -> bottomFeed.setText("Reklam/yönlendirme engellendi"));
                        return true;
                    }
                    return false;
                }

                @Override
                public void onPageStarted(WebView view, String url, Bitmap favicon) {
                    if (url != null && url.startsWith("http") && !isLikelyAdOrRedirectUrl(url)) {
                        currentPage[0] = url;
                        try {
                            String h = Uri.parse(url).getHost();
                            if (h != null) activity.runOnUiThread(() -> hostText.setText(h));
                        } catch (Exception ignored) {
                        }
                    }
                    super.onPageStarted(view, url, favicon);
                }

                @Override
                public void onPageFinished(WebView view, String url) {
                    if (url != null && url.startsWith("http") && !isLikelyAdOrRedirectUrl(url)) {
                        currentPage[0] = url;
                        try {
                            String h = Uri.parse(url).getHost();
                            if (h != null) activity.runOnUiThread(() -> hostText.setText(h));
                        } catch (Exception ignored) {
                        }
                    }
                    // Inject JS spy to catch extensionless HLS (#EXTM3U) from fetch/XHR & <video> src
                    String spyJs =
                        "(function(){" +
                        "if(window.__morphSpyLoaded)return;window.__morphSpyLoaded=true;" +
                        "var rep=function(u,k,e){try{if(u&&typeof u==='string'&&u.indexOf('http')===0&&window.MorphSniffer){window.MorphSniffer.reportStream(u,k,e,location.href);}}catch(x){}};" +
                        "var origFetch=window.fetch;" +
                        "if(origFetch){window.fetch=function(){var arg=arguments[0];var u=(typeof arg==='string')?arg:(arg&&arg.url?arg.url:'');" +
                        "return origFetch.apply(this,arguments).then(function(r){try{var ct=(r.headers&&r.headers.get('content-type'))||'';" +
                        "if(ct.indexOf('mpegurl')!==-1||ct.indexOf('dash+xml')!==-1){rep(r.url||u,'stream',ct.indexOf('dash')!==-1?'MPD':'M3U8');}" +
                        "else if(u&&u.indexOf('.ts')===-1&&u.indexOf('.m4s')===-1&&(ct.indexOf('text')!==-1||ct.indexOf('octet-stream')!==-1||u.indexOf('master')!==-1||u.indexOf('playlist')!==-1)){" +
                        "r.clone().text().then(function(t){if(t&&t.trim().indexOf('#EXTM3U')===0)rep(r.url||u,'stream','M3U8');}).catch(function(){});}}catch(x){}return r;});};}" +
                        "var origOpen=XMLHttpRequest.prototype.open;var origSend=XMLHttpRequest.prototype.send;" +
                        "XMLHttpRequest.prototype.open=function(m,u){this.__mUrl=u;return origOpen.apply(this,arguments);};" +
                        "XMLHttpRequest.prototype.send=function(){this.addEventListener('load',function(){try{var ru=this.responseURL||this.__mUrl||'';" +
                        "if(typeof this.responseText==='string'&&this.responseText.trim().indexOf('#EXTM3U')===0){rep(ru,'stream','M3U8');}}catch(x){}});return origSend.apply(this,arguments);};" +
                        "setInterval(function(){try{document.querySelectorAll('video,source').forEach(function(el){var s=el.currentSrc||el.src;if(s&&s.indexOf('http')===0)rep(s,'video','MP4');});}catch(x){}},1500);" +
                        "})();";
                    view.evaluateJavascript(spyJs, null);
                    super.onPageFinished(view, url);
                }

                @Override
                public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                    if (request == null || !request.isForMainFrame()) {
                        return;
                    }
                    String failingUrl = request.getUrl() != null ? request.getUrl().toString() : "";
                    String failHost = "";
                    try {
                        String h = Uri.parse(failingUrl).getHost();
                        if (h != null) failHost = h.toLowerCase(Locale.ROOT);
                    } catch (Exception ignored) {
                    }
                    if (!startHost.isEmpty() && !failHost.isEmpty() && !failHost.endsWith(startHost) && !startHost.endsWith(failHost)) {
                        final String blockedHost = failHost;
                        activity.runOnUiThread(() -> {
                            bottomFeed.setText("Engellenen yönlendirme atlandı: " + blockedHost);
                            if (view.canGoBack()) {
                                view.goBack();
                            } else {
                                view.loadUrl(startUrl);
                            }
                        });
                        return;
                    }
                    CharSequence desc = (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && error != null)
                        ? error.getDescription()
                        : "Bağlantı hatası";
                    activity.runOnUiThread(() -> {
                        errorDetail.setText(String.valueOf(desc));
                        errorCard.setVisibility(View.VISIBLE);
                    });
                }

                @Override
                public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                    try {
                        String reqUrl = request.getUrl() != null ? request.getUrl().toString() : "";
                        String fullLower = reqUrl.toLowerCase(Locale.ROOT);
                        String lower = reqUrl.split("\\?")[0].toLowerCase(Locale.ROOT);
                        Map<String, String> hdrs = request.getRequestHeaders();
                        String acceptHdr = (hdrs != null && hdrs.get("Accept") != null) ? hdrs.get("Accept").toLowerCase(Locale.ROOT) : "";

                        if (
                            !request.isForMainFrame() &&
                            reqUrl.startsWith("http") &&
                            !isLikelyAdOrRedirectUrl(reqUrl) &&
                            (acceptHdr.contains("text/html") || fullLower.contains("embed") || fullLower.contains("player") || fullLower.contains("iframe"))
                        ) {
                            lastSubFrameUrl[0] = reqUrl;
                        }

                        boolean excludedAsset =
                            lower.endsWith(".ts") || lower.endsWith(".m4s") || lower.endsWith(".key") ||
                            lower.endsWith(".js") || lower.endsWith(".css") || lower.endsWith(".png") ||
                            lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".webp") ||
                            lower.endsWith(".gif") || lower.endsWith(".svg") || lower.endsWith(".woff") ||
                            lower.endsWith(".woff2") || lower.endsWith(".vtt") || lower.endsWith(".srt");
                        boolean extensionlessStream =
                            !request.isForMainFrame() &&
                            !excludedAsset &&
                            !acceptHdr.contains("text/html") &&
                            (lower.endsWith("/master") || lower.endsWith("/index"));
                        if (
                            reqUrl.startsWith("http") &&
                            !excludedAsset &&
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
                                extensionlessStream)
                        ) {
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
                            } else if (lower.endsWith(".mp3") || lower.endsWith(".m4a") || lower.endsWith(".aac") || lower.endsWith(".ogg")) {
                                ext = lower.substring(lower.lastIndexOf('.') + 1).toUpperCase(Locale.ROOT);
                                kind = "audio";
                            } else if (lower.contains(".")) {
                                String tail = lower.substring(lower.lastIndexOf('.') + 1);
                                if (tail.length() <= 5) ext = tail.toUpperCase(Locale.ROOT);
                            }

                            String referer = !lastSubFrameUrl[0].isEmpty() ? lastSubFrameUrl[0] : currentPage[0];
                            if (hdrs != null && hdrs.get("Referer") != null && !hdrs.get("Referer").isEmpty()) {
                                referer = hdrs.get("Referer");
                            }
                            String frameUrl = !lastSubFrameUrl[0].isEmpty() ? lastSubFrameUrl[0] : referer;

                            if (!captured.containsKey(reqUrl)) {
                                JSObject item = new JSObject();
                                item.put("url", reqUrl);
                                item.put("kind", kind);
                                item.put("ext", ext);
                                String pathPart = Uri.parse(reqUrl).getLastPathSegment();
                                String label = (pathPart != null && !pathPart.isEmpty()) ? pathPart : ext + " Stream";
                                item.put("label", label);
                                item.put("referer", referer);
                                item.put("frameUrl", frameUrl);
                                item.put("sourceFrame", !request.isForMainFrame() ? "iframe" : "WebView");
                                captured.put(reqUrl, item);

                                final int count = captured.size();
                                final String badge = ext + " • " + label;
                                activity.runOnUiThread(() -> {
                                    statusText.setText(count + " akış yakalandı");
                                    statusText.setTextColor(Color.parseColor("#34D399"));
                                    bottomFeed.setText("Yakalandı: " + badge);
                                    bottomFeed.setTextColor(Color.parseColor("#E4E4EE"));
                                });
                            }
                        }
                    } catch (Exception ignored) {
                    }
                    return super.shouldInterceptRequest(view, request);
                }
            });

            backBtn.setOnClickListener(v -> {
                errorCard.setVisibility(View.GONE);
                if (webView.canGoBack()) webView.goBack();
            });
            reloadBtn.setOnClickListener(v -> {
                errorCard.setVisibility(View.GONE);
                webView.reload();
            });
            doneBtn.setOnClickListener(v -> finishCapture.run());
            closeBtn.setOnClickListener(v -> finishCapture.run());
            dialog.setOnCancelListener(d -> finishCapture.run());

            root.addView(bar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            root.addView(loadBar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(activity, 3)));
            root.addView(webContainer, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
            root.addView(bottomFeed, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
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
        if (activity == null) {
            call.reject("Activity unavailable");
            return;
        }
        try {
            android.content.Intent dlIntent = new android.content.Intent(android.app.DownloadManager.ACTION_VIEW_DOWNLOADS);
            dlIntent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
            activity.startActivity(dlIntent);
            JSObject res = new JSObject();
            res.put("opened", true);
            call.resolve(res);
        } catch (Exception primaryErr) {
            try {
                File pubDl = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                File morphDir = new File(pubDl, "Morph");
                File target = morphDir.exists() ? morphDir : pubDl;
                android.content.Intent fallback = new android.content.Intent(android.content.Intent.ACTION_VIEW);
                fallback.setDataAndType(Uri.parse(target.getAbsolutePath()), "resource/folder");
                fallback.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
                activity.startActivity(fallback);
                JSObject res = new JSObject();
                res.put("opened", true);
                call.resolve(res);
            } catch (Exception e) {
                call.reject("Klasör açılamadı: " + e.getMessage(), e);
            }
        }
    }

    private static void applyCommonHttpHeaders(
        HttpURLConnection conn,
        String urlStr,
        String referer,
        String ua,
        String explicitOrigin
    ) {
        conn.setRequestProperty("User-Agent", (ua != null && !ua.isEmpty()) ? ua : USER_AGENT);
        conn.setRequestProperty("Accept", "*/*");
        if (referer != null && !referer.isEmpty()) {
            conn.setRequestProperty("Referer", referer);
        }
        if (explicitOrigin != null && !explicitOrigin.trim().isEmpty()) {
            conn.setRequestProperty("Origin", explicitOrigin.trim());
        }
        try {
            String cookies = CookieManager.getInstance().getCookie(urlStr);
            if (cookies != null && !cookies.isEmpty()) {
                conn.setRequestProperty("Cookie", cookies);
            }
        } catch (Exception ignored) {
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
        for (int hop = 0; hop < 7; hop++) {
            URL url = new URL(cur);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(20000);
            conn.setReadTimeout(readTimeoutMs);
            conn.setRequestMethod(method != null ? method : "GET");
            String explicitOrigin = extraHeaders != null ? extraHeaders.get("Origin") : null;
            applyCommonHttpHeaders(conn, cur, referer, ua, explicitOrigin);
            if (extraHeaders != null) {
                for (Map.Entry<String, String> e : extraHeaders.entrySet()) {
                    if (!"Origin".equalsIgnoreCase(e.getKey()) && e.getValue() != null) {
                        conn.setRequestProperty(e.getKey(), e.getValue());
                    }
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
                conn.disconnect();
                throw new IOException("HTTP " + code);
            }
            return new RedirectResult(conn, cur);
        }
        throw new IOException("Too many redirects");
    }

    private HttpURLConnection openFollowingRedirects(String urlStr, String referer, String ua, int readTimeoutMs) throws IOException {
        return openFollowingRedirectsEx("GET", urlStr, referer, ua, null, readTimeoutMs).conn;
    }

    private RedirectResult fetchTextHttpWithFinalUrl(String urlStr, String referer, String ua) throws IOException {
        RedirectResult rr = openFollowingRedirectsEx("GET", urlStr, referer, ua, null, 30000);
        try (InputStream in = rr.conn.getInputStream(); ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[16 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) bos.write(buf, 0, n);
            rr.conn.disconnect();
            String body = new String(bos.toByteArray(), StandardCharsets.UTF_8);
            RedirectResult holder = new RedirectResult(null, rr.finalUrl);
            // Return finalUrl via ThreadLocal-free custom wrapper? Store in simple 2-element array helper instead
            return new RedirectResult(null, body + "\u0000__MORPH_FINAL_URL__" + rr.finalUrl);
        } catch (IOException e) {
            rr.conn.disconnect();
            throw e;
        }
    }

    private static String[] splitBodyAndFinalUrl(String packed, String fallbackUrl) {
        int idx = packed.lastIndexOf("\u0000__MORPH_FINAL_URL__");
        if (idx >= 0) {
            return new String[]{packed.substring(0, idx), packed.substring(idx + "\u0000__MORPH_FINAL_URL__".length())};
        }
        return new String[]{packed, fallbackUrl};
    }

    private byte[] fetchBytesHttp(String urlStr, String referer, String ua) throws IOException {
        HttpURLConnection conn = null;
        try {
            conn = openFollowingRedirects(urlStr, referer, ua, 30000);
            try (InputStream in = conn.getInputStream(); ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                byte[] buf = new byte[16 * 1024];
                int n;
                while ((n = in.read(buf)) > 0) bos.write(buf, 0, n);
                return bos.toByteArray();
            }
        } finally {
            if (conn != null) conn.disconnect();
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
        byte[] aesKey,
        byte[] aesIv,
        String rangeHeader,
        AtomicBoolean cancelFlag
    ) throws IOException, InterruptedException {
        IOException lastErr = null;
        for (int attempt = 0; attempt < 5; attempt++) {
            if (cancelFlag.get()) throw new InterruptedException("Cancelled");
            HttpURLConnection conn = null;
            try {
                Map<String, String> extraHdr = null;
                if (rangeHeader != null && !rangeHeader.isEmpty()) {
                    extraHdr = new HashMap<>();
                    extraHdr.put("Range", rangeHeader);
                }
                conn = openFollowingRedirectsEx("GET", urlStr, referer, ua, extraHdr, 45000).conn;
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
                    return written;
                }
            } catch (IOException e) {
                lastErr = e;
                if (attempt < 4) Thread.sleep(600L * (attempt + 1));
            } finally {
                if (conn != null) conn.disconnect();
            }
        }
        throw lastErr != null ? lastErr : new IOException("Segment download failed");
    }

    private void remuxTsToMp4(File tsFile, File mp4File, AtomicBoolean cancelFlag) throws IOException, InterruptedException {
        MediaExtractor extractor = new MediaExtractor();
        MediaMuxer muxer = null;
        try {
            extractor.setDataSource(tsFile.getAbsolutePath());
            int vIdx = selectTrackByPrefix(extractor, "video/");
            int aIdx = selectTrackByPrefix(extractor, "audio/");
            if (vIdx < 0 && aIdx < 0) {
                throw new IOException("No video/audio tracks in stream");
            }
            muxer = new MediaMuxer(mp4File.getAbsolutePath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            int dstV = -1;
            int dstA = -1;
            if (vIdx >= 0) {
                extractor.selectTrack(vIdx);
                dstV = muxer.addTrack(extractor.getTrackFormat(vIdx));
            }
            if (aIdx >= 0) {
                extractor.selectTrack(aIdx);
                dstA = muxer.addTrack(extractor.getTrackFormat(aIdx));
            }
            muxer.start();

            ByteBuffer buffer = ByteBuffer.allocate(2 * 1024 * 1024);
            MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
            long lastV = -1L;
            long lastA = -1L;
            long basePtsUs = Long.MIN_VALUE;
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
                if (basePtsUs == Long.MIN_VALUE) {
                    basePtsUs = rawPts > 1_000_000L ? rawPts : 0L;
                }
                long pts = Math.max(0L, rawPts - basePtsUs);
                int dstTrack;
                if (trackIdx == vIdx) {
                    if (pts <= lastV) pts = lastV + 1L;
                    lastV = pts;
                    dstTrack = dstV;
                } else if (trackIdx == aIdx) {
                    if (pts <= lastA) pts = lastA + 1L;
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
            muxer.stop();
        } finally {
            if (muxer != null) {
                try { muxer.release(); } catch (Exception ignored) {}
            }
            try { extractor.release(); } catch (Exception ignored) {}
        }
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

    private HlsParsedPlaylist parseHlsMediaPlaylist(String playlistUrl, String manifest, String ref, String ua) throws IOException {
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
                    int uIdx = l.indexOf("URI=\"");
                    if (uIdx >= 0) {
                        int endQ = l.indexOf('"', uIdx + 5);
                        if (endQ > uIdx + 5) {
                            String keyUrl = resolveRelativeUrl(playlistUrl, l.substring(uIdx + 5, endQ));
                            currentKey = fetchBytesHttp(keyUrl, ref, ua);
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
        ExecutorService segPool,
        AtomicBoolean cancelFlag,
        String processId,
        float pctOffset,
        float pctSpan,
        AtomicLong totalBytes
    ) throws Exception {
        int totalSegs = pl.segUrls.size();
        AtomicInteger doneSegs = new AtomicInteger(0);
        List<File> segFiles = new ArrayList<>(totalSegs + 1);
        List<Future<?>> futures = new ArrayList<>(totalSegs);

        if (pl.mapInitUrl != null) {
            File initFile = new File(stageDir, prefix + "_init.mp4");
            downloadBinaryToFileWithRetry(pl.mapInitUrl, initFile, ref, ua, null, null, pl.mapInitRange, cancelFlag);
            segFiles.add(initFile);
        }

        for (int i = 0; i < totalSegs; i++) {
            final String segUrl = pl.segUrls.get(i);
            final byte[] sKey = pl.segKeys.get(i);
            final byte[] sIv = pl.segIvs.get(i);
            final String sRange = pl.segRanges.get(i);
            final File segFile = new File(stageDir, String.format(Locale.ROOT, "%s_%05d.seg", prefix, i));
            segFiles.add(segFile);
            futures.add(segPool.submit(() -> {
                long b = downloadBinaryToFileWithRetry(segUrl, segFile, ref, ua, sKey, sIv, sRange, cancelFlag);
                long curBytes = totalBytes.addAndGet(b);
                int done = doneSegs.incrementAndGet();
                float pct = pctOffset + (done * pctSpan) / Math.max(1, totalSegs);
                JSObject ev = new JSObject();
                ev.put("processId", processId);
                ev.put("progress", pct);
                ev.put("line", "HLS " + done + "/" + totalSegs + " (" + (curBytes / (1024 * 1024)) + " MB)");
                notifyListeners("newpipeProgress", ev);
                return null;
            }));
        }

        for (Future<?> f : futures) {
            f.get();
        }

        try (FileOutputStream fos = new FileOutputStream(outCombined)) {
            byte[] buf = new byte[64 * 1024];
            for (File sf : segFiles) {
                try (FileInputStream fis = new FileInputStream(sf)) {
                    int n;
                    while ((n = fis.read(buf)) > 0) fos.write(buf, 0, n);
                }
                //noinspection ResultOfMethodCallIgnored
                sf.delete();
            }
        }
    }

    @PluginMethod
    public void downloadHlsToMp4(PluginCall call) {
        final String url = call.getString("url", "");
        final String referer = call.getString("referer", "");
        final String customUa = call.getString("userAgent", "");
        final String titleHint = call.getString("title", "morph-hls");
        final Integer fragsObj = call.getInt("concurrentFragments", 4);
        final int threads = fragsObj != null ? Math.max(1, Math.min(8, fragsObj)) : 4;
        final String processId = call.getString("processId", "hls-" + System.currentTimeMillis());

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

        executor.execute(() -> {
            PowerManager.WakeLock wakeLock = acquireWakeLockSafe(appCtx, "hls");
            startDownloadServiceSafe(appCtx, titleHint != null ? titleHint : "HLS Video");
            File stageDir = new File(appCtx.getCacheDir(), "hls-" + processId.replaceAll("[^a-zA-Z0-9_-]", ""));
            if (!stageDir.exists()) stageDir.mkdirs();
            ExecutorService segPool = Executors.newFixedThreadPool(threads);
            try {
                String activeUrl = url.trim();
                String ua = (customUa != null && !customUa.trim().isEmpty()) ? customUa.trim() : USER_AGENT;
                String ref = (referer != null) ? referer.trim() : "";

                String[] rootResp = splitBodyAndFinalUrl(fetchTextHttpWithFinalUrl(activeUrl, ref, ua).finalUrl, activeUrl);
                String manifest = rootResp[0];
                activeUrl = rootResp[1];

                String audioPlaylistUrl = "";

                // Follow Master Playlist to highest bandwidth variant + optional separate audio track
                if (manifest.toUpperCase(Locale.ROOT).contains("#EXT-X-STREAM-INF")) {
                    String[] lines = manifest.split("\\r?\\n");
                    String bestAudio = "";
                    boolean foundDefaultAudio = false;
                    for (String rawL : lines) {
                        String l = rawL.trim();
                        String upperL = l.toUpperCase(Locale.ROOT);
                        if (upperL.startsWith("#EXT-X-MEDIA:") && upperL.contains("TYPE=AUDIO") && l.contains("URI=\"")) {
                            int uIdx = l.indexOf("URI=\"");
                            int endQ = l.indexOf('"', uIdx + 5);
                            if (endQ > uIdx + 5) {
                                String cand = resolveRelativeUrl(activeUrl, l.substring(uIdx + 5, endQ));
                                if (upperL.contains("DEFAULT=YES")) {
                                    bestAudio = cand;
                                    foundDefaultAudio = true;
                                } else if (!foundDefaultAudio && (bestAudio.isEmpty() || upperL.contains("AUTOSELECT=YES"))) {
                                    bestAudio = cand;
                                }
                            }
                        }
                    }
                    audioPlaylistUrl = bestAudio;

                    long bestBw = -1;
                    String bestRel = "";
                    for (int i = 0; i < lines.length; i++) {
                        String l = lines[i].trim();
                        if (!l.startsWith("#EXT-X-STREAM-INF")) continue;
                        long bw = 0;
                        int bwPos = l.toUpperCase(Locale.ROOT).indexOf("BANDWIDTH=");
                        if (bwPos >= 0) {
                            String sub = l.substring(bwPos + 10).split("[,\\s]")[0];
                            try { bw = Long.parseLong(sub); } catch (Exception ignored) {}
                        }
                        String nextLine = (i + 1 < lines.length) ? lines[i + 1].trim() : "";
                        if (!nextLine.isEmpty() && !nextLine.startsWith("#") && bw >= bestBw) {
                            bestBw = bw;
                            bestRel = nextLine;
                        }
                    }
                    if (!bestRel.isEmpty()) {
                        activeUrl = resolveRelativeUrl(activeUrl, bestRel);
                        String[] vResp = splitBodyAndFinalUrl(fetchTextHttpWithFinalUrl(activeUrl, ref, ua).finalUrl, activeUrl);
                        manifest = vResp[0];
                        activeUrl = vResp[1];
                    }
                }

                HlsParsedPlaylist videoPl = parseHlsMediaPlaylist(activeUrl, manifest, ref, ua);
                if (videoPl.segUrls.isEmpty()) {
                    throw new IOException("HLS listesinde indirilebilir segment bulunamadı.");
                }

                HlsParsedPlaylist audioPl = null;
                if (!audioPlaylistUrl.isEmpty()) {
                    try {
                        String[] aResp = splitBodyAndFinalUrl(fetchTextHttpWithFinalUrl(audioPlaylistUrl, ref, ua).finalUrl, audioPlaylistUrl);
                        HlsParsedPlaylist parsedAudio = parseHlsMediaPlaylist(aResp[1], aResp[0], ref, ua);
                        if (!parsedAudio.segUrls.isEmpty()) {
                            audioPl = parsedAudio;
                        }
                    } catch (Exception ignored) {
                    }
                }

                final AtomicLong totalBytes = new AtomicLong(0);
                File combinedVideo = new File(stageDir, videoPl.hasFmp4 ? "combined_v.mp4" : "combined_v.ts");
                float vSpan = audioPl != null ? 65f : 90f;
                downloadHlsTrackFile(videoPl, stageDir, "vseg", combinedVideo, ref, ua, segPool, cancelFlag, processId, 0f, vSpan, totalBytes);

                File combinedAudio = null;
                if (audioPl != null) {
                    combinedAudio = new File(stageDir, audioPl.hasFmp4 ? "combined_a.mp4" : "combined_a.ts");
                    downloadHlsTrackFile(audioPl, stageDir, "aseg", combinedAudio, ref, ua, segPool, cancelFlag, processId, 65f, 25f, totalBytes);
                }

                JSObject muxEv = new JSObject();
                muxEv.put("processId", processId);
                muxEv.put("progress", 94f);
                muxEv.put("line", "MP4 birleştiriliyor…");
                notifyListeners("newpipeProgress", muxEv);

                File docsMorph = getPublicMorphDir(appCtx);
                String baseClean = sanitizeFileName(titleHint.replaceAll("\\.[a-zA-Z0-9]{2,5}$", ""));
                File outFile = uniqueDestinationFile(docsMorph, baseClean + ".mp4");
                try {
                    if (combinedAudio != null) {
                        muxMp4VideoAndAudio(combinedVideo, combinedAudio, outFile, cancelFlag);
                    } else {
                        remuxTsToMp4(combinedVideo, outFile, cancelFlag);
                    }
                } catch (Exception muxErr) {
                    if (combinedAudio == null && videoPl.hasFmp4 && videoPl.mapInitUrl != null && combinedVideo.length() > 0) {
                        moveOrCopyFile(combinedVideo, outFile);
                    } else {
                        if (outFile.exists()) {
                            //noinspection ResultOfMethodCallIgnored
                            outFile.delete();
                        }
                        throw new IOException("MP4 birleştirme başarısız: " + muxErr.getMessage(), muxErr);
                    }
                }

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

                JSObject ret = new JSObject();
                ret.put("filePath", outFile.getAbsolutePath());
                ret.put("fileName", outFile.getName());
                ret.put("mimeType", outMime);
                ret.put("size", outFile.length());
                ret.put("uri", Uri.fromFile(outFile).toString());
                call.resolve(ret);
            } catch (InterruptedException ie) {
                call.reject("Cancelled", ie);
            } catch (Exception e) {
                call.reject("HLS indirme hatası: " + e.getMessage(), e);
            } finally {
                segPool.shutdownNow();
                newPipeJobs.remove(processId);
                deleteDirRecursive(stageDir);
                releaseWakeLockSafe(wakeLock);
                stopDownloadServiceSafe(appCtx);
            }
        });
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
            synchronized (activeWebViews) {
                for (WeakReference<WebView> ref : activeWebViews) {
                    WebView wv = ref.get();
                    if (wv != null) {
                        try {
                            wv.stopLoading();
                            wv.destroy();
                        } catch (Exception ignored) {
                        }
                    }
                }
                activeWebViews.clear();
            }
            synchronized (activeDialogs) {
                for (WeakReference<Dialog> ref : activeDialogs) {
                    Dialog d = ref.get();
                    if (d != null && d.isShowing()) {
                        try {
                            d.dismiss();
                        } catch (Exception ignored) {
                        }
                    }
                }
                activeDialogs.clear();
            }
            executor.shutdownNow();
        } catch (Exception ignored) {
        }
        super.handleOnDestroy();
    }
}
