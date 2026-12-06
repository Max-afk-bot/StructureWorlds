package com.worldeditor.structureworld;

import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

/** Gives only the bundled video wrapper an HTTPS app identity, preserving world storage. */
final class TutorialPlayer {
    private TutorialPlayer() {}

    static WebResourceResponse intercept(AssetManager assets, String appId, WebResourceRequest request) {
        Uri url = request.getUrl();
        if (!"https".equals(url.getScheme()) || !appId.equals(url.getHost())) return null;

        Map<String, String> headers = new HashMap<>();
        headers.put("Referrer-Policy", "strict-origin-when-cross-origin");
        headers.put("Cache-Control", "no-store");
        headers.put("X-Content-Type-Options", "nosniff");
        // Never fall through to a network lookup for unrecognised paths on the app identity.
        if (url.getPort() == -1 && url.getUserInfo() == null &&
                "/tutorial-player.html".equals(url.getPath()) && "GET".equals(request.getMethod())) {
            try {
                return new WebResourceResponse("text/html", "UTF-8", 200, "OK", headers,
                        assets.open("www/tutorial-player.html"));
            } catch (IOException ignored) {
                // A missing packaged wrapper must fail closed, not become a network request.
            }
        }
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", headers,
                new ByteArrayInputStream(new byte[0]));
    }
}
