package com.worldeditor.structureworld;

import android.os.Handler;
import android.os.HandlerThread;
import android.net.Uri;
import android.webkit.ValueCallback;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebView;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;

/** A private capability handed only to the verified bundled main document. */
final class NativeMessageBridge {
    interface Commands { Object invoke(String method, JSONArray args) throws Exception; }
    static final String APP_URL = "file:///android_asset/www/index.html";
    private final WebView view;
    private final Commands commands;
    private final HandlerThread thread = new HandlerThread("StructureWorld-channel");
    private final Handler worker;
    private final HandlerThread fileThread = new HandlerThread("StructureWorld-files");
    private final Handler files;
    private volatile WebMessagePort port;
    private volatile long generation;

    NativeMessageBridge(WebView view, Commands commands) {
        this.view = view; this.commands = commands;
        thread.start(); worker = new Handler(thread.getLooper());
        fileThread.start(); files = new Handler(fileThread.getLooper());
    }

    void connect() {
        if (port != null || !APP_URL.equals(view.getUrl())) return;
        final WebMessagePort[] pair = view.createWebMessageChannel();
        port = pair[0]; final long current = generation;
        final String token = UUID.randomUUID().toString();
        pair[0].setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override public void onMessage(WebMessagePort sender, WebMessage message) {
                if (port != sender || generation != current) return;
                long id = -1;
                try {
                    String data = message.getData();
                    if (data == null || data.length() > 32 * 1024 * 1024) throw new IllegalArgumentException("Android request too large.");
                    JSONObject request = new JSONObject(data); id = request.getLong("id");
                    if (id < 1 || id > 9007199254740991L) throw new IllegalArgumentException("Invalid request identifier.");
                    final long requestId = id;
                    final String method = request.getString("method");
                    final JSONArray args = request.getJSONArray("args");
                    Runnable action = new Runnable() {
                        @Override public void run() { execute(sender, current, requestId, method, args); }
                    };
                    // Long file copies must not delay hardware Back or orientation updates.
                    if (method.equals("setOrientation") || method.equals("setBackPressIntercepted") ||
                            method.equals("getTutorialPlayerBaseUrl") || method.equals("openUrl") ||
                            method.equals("openFolderPicker") || method.equals("openShizukuApp") ||
                            method.equals("requestShizukuPermission") || method.equals("beginExportBanner") ||
                            method.equals("showExportBanner") || method.equals("cancelExportBanner") ||
                            method.equals("getAdPrivacyStatus") || method.equals("chooseAdAgeGroup") ||
                            method.equals("showAdPrivacyOptions") || method.equals("setBannerPlacements") ||
                            method.equals("getCoinStatus") || method.equals("setCoinStoreOpen") ||
                            method.equals("showCoinReward") || method.equals("claimFreeCoins") || method.equals("beginCoinExport") ||
                            method.equals("finishCoinExport")) action.run();
                    else files.post(action);
                } catch (Exception error) {
                    try {
                        JSONObject reply = new JSONObject(); reply.put("id", id);
                        reply.put("error", error.getMessage() == null ? "Android operation failed." : error.getMessage());
                        respond(sender, current, reply);
                    } catch (Exception ignored) {}
                }
            }
        }, worker);
        view.evaluateJavascript("window.__structureWorldNativeBootstrap && window.__structureWorldNativeBootstrap(" +
                JSONObject.quote(token) + ")", new ValueCallback<String>() {
            @Override public void onReceiveValue(String result) {
                if (port != pair[0] || generation != current || !APP_URL.equals(view.getUrl())) { pair[1].close(); return; }
                if (!"true".equals(result)) { pair[1].close(); disconnect(); return; }
                // file:// has an opaque origin. Navigation is locked to APP_URL; the one-time
                // token and null Window source bind this main-frame-only handoff to that document.
                view.postWebMessage(new WebMessage(token, new WebMessagePort[]{pair[1]}), Uri.parse("*"));
            }
        });
    }

    private void execute(WebMessagePort sender, long current, long id, String method, JSONArray args) {
        if (port != sender || generation != current) return;
        try {
            Object result = commands.invoke(method, args);
            if (result instanceof String && ((String) result).length() > 65536) {
                String text = (String) result;
                for (int at = 0; at < text.length(); at += 65536) {
                    JSONObject reply = new JSONObject(); reply.put("id", id);
                    reply.put("chunk", text.substring(at, Math.min(at + 65536, text.length())));
                    reply.put("done", at + 65536 >= text.length());
                    if (!respond(sender, current, reply)) break;
                }
            } else {
                JSONObject reply = new JSONObject(); reply.put("id", id);
                reply.put("result", result == null ? JSONObject.NULL : result);
                respond(sender, current, reply);
            }
        } catch (Exception error) {
            try {
                JSONObject reply = new JSONObject(); reply.put("id", id);
                reply.put("error", error.getMessage() == null ? "Android operation failed." : error.getMessage());
                respond(sender, current, reply);
            } catch (Exception ignored) {}
        }
    }

    private boolean respond(final WebMessagePort target, final long current, JSONObject reply) throws InterruptedException {
        if (port != target || generation != current) return false;
        final String data = reply.toString(); final CountDownLatch sent = new CountDownLatch(1);
        view.post(new Runnable() {
            @Override public void run() {
                try { if (port == target && generation == current && APP_URL.equals(view.getUrl())) target.postMessage(new WebMessage(data)); }
                finally { sent.countDown(); }
            }
        });
        // Backpressure prevents a large response from queuing a second full copy on the UI thread.
        return sent.await(10, TimeUnit.SECONDS) && port == target && generation == current;
    }

    void disconnect() {
        generation++;
        WebMessagePort old = port; port = null;
        if (old != null) old.close();
        worker.removeCallbacksAndMessages(null);
        files.removeCallbacksAndMessages(null);
    }

    void close() { disconnect(); thread.quitSafely(); fileThread.quitSafely(); }
}
