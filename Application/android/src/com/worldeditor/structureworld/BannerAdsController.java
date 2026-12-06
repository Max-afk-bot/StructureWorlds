package com.worldeditor.structureworld;

import android.app.Activity;
import android.os.Handler;
import android.os.Build;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.WebView;
import android.widget.FrameLayout;
import com.google.android.gms.ads.AdListener;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.AdSize;
import com.google.android.gms.ads.AdView;
import com.google.android.gms.ads.LoadAdError;
import org.json.JSONObject;

/** Native SDK banners occupy measured, reserved page containers, never arbitrary app content. */
final class BannerAdsController {
    private final Activity activity;
    private final WebView appView;
    private final FrameLayout root;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Placement menu, export;
    private final AdConsentManager consent;
    private final ExportAdSession session = new ExportAdSession();
    private BannerBounds menuBounds, exportBounds;
    private String menuKind = "footer";
    private double viewportWidth, viewportHeight;
    private boolean foreground, closed, rewardAdShowing;
    private WindowInsets lastInsets;
    private final Runnable retry = () -> update();

    BannerAdsController(Activity activity, FrameLayout root, WebView appView) {
        this.activity = activity; this.appView = appView; this.root = root;
        menu = new Placement(root, BuildConfig.MENU_BANNER_ID, true);
        export = new Placement(root, BuildConfig.EXPORT_BANNER_ID, false);
        consent = new AdConsentManager(activity, () -> {
            if (!consentReady()) { menu.destroy(); export.destroy(); }
            update();
            notifyPage("window.dispatchEvent(new Event('adprivacystatuschanged'));");
        });
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (!insets.equals(lastInsets)) {
                lastInsets = insets; menu.hide(); export.hide();
                notifyPage("window.dispatchEvent(new Event('resize'));");
            }
            return insets;
        });
    }

    AdConsentManager consent() { return consent; }
    private boolean consentReady() { return consent != null && consent.ready(); }
    void setRewardAdShowing(boolean value) { rewardAdShowing = value; update(); }

    void setPlacements(String json) throws Exception {
        if (closed) return;
        if (json.length() > 4096) throw new IllegalArgumentException("Invalid banner layout.");
        JSONObject data = new JSONObject(json);
        String kind = data.optString("menuKind", "footer");
        if (!kind.equals("footer") && !kind.equals("drawer") && !kind.equals("pause")) {
            throw new IllegalArgumentException("Invalid menu banner location.");
        }
        menuKind = kind;
        viewportWidth = data.getDouble("width"); viewportHeight = data.getDouble("height");
        menuBounds = bounds(data.optJSONObject("menu"));
        exportBounds = bounds(data.optJSONObject("export"));
        update();
    }

    private BannerBounds bounds(JSONObject value) throws Exception {
        if (value == null) return null;
        BannerBounds result = new BannerBounds(value.getDouble("x"), value.getDouble("y"),
            value.getDouble("width"), value.getDouble("height"));
        return result.fits(viewportWidth, viewportHeight) ? result : null;
    }

    void begin(String token) {
        export.destroy(); session.begin(token); update();
    }
    void succeed(String token) { session.succeed(token); update(); }
    void cancel(String token) { if (session.matches(token)) { session.clear(); export.destroy(); update(); } }

    void cancelAll() {
        session.clear(); menuBounds = null; exportBounds = null;
        menu.destroy(); export.destroy();
    }

    private void update() {
        if (closed) return;
        boolean enabled = foreground && consentReady() && !rewardAdShowing;
        boolean menuEnabled = enabled && consent.allowsPlacement(menuKind);
        if (menuEnabled && menuBounds != null && !menuKind.equals("footer")) {
            menu.ensure(AdSize.MEDIUM_RECTANGLE);
        } else if (menuEnabled && menuBounds != null && appView.getWidth() > 0) {
            int width = (int)Math.floor(menuBounds.width * appView.getWidth() / viewportWidth
                / activity.getResources().getDisplayMetrics().density);
            if (width > 0) {
                menu.ensure(AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(activity, width));
            }
        }
        if (enabled && session.token() != null) export.ensure(AdSize.MEDIUM_RECTANGLE);
        menu.position(menuBounds, menuEnabled && session.token() == null);
        export.position(exportBounds, enabled && session.canDisplay(session.token(), foreground));
    }

    private void notifyPage(String script) {
        if (!closed && NativeMessageBridge.APP_URL.equals(appView.getUrl())) appView.evaluateJavascript(script, null);
    }

    void setForeground(boolean value) {
        foreground = value;
        if (!value) {
            menuBounds = null; exportBounds = null; session.clear(); export.destroy(); menu.hide();
        }
        consent.setForeground(value); update();
    }

    void onConfigurationChanged() {
        menuBounds = null; exportBounds = null; menu.destroy(); export.hide();
    }

    void close() {
        closed = true; handler.removeCallbacksAndMessages(null);
        cancelAll(); consent.close();
    }

    private final class Placement {
        final FrameLayout host;
        final String unit;
        final boolean retryOnFailure;
        AdView banner;
        AdSize size;
        boolean loaded, failed, visible;
        long retryAfter;

        Placement(FrameLayout root, String unit, boolean retryOnFailure) {
            this.unit = unit; this.retryOnFailure = retryOnFailure;
            host = new FrameLayout(activity);
            host.setClipChildren(true); host.setClipToPadding(true);
            host.setVisibility(View.GONE);
            root.addView(host, new FrameLayout.LayoutParams(1, 1));
        }

        void ensure(AdSize requestedSize) {
            if (banner != null && requestedSize.equals(size)
                    && (!failed || SystemClock.elapsedRealtime() < retryAfter)) return;
            destroy(); size = requestedSize;
            final AdView requested = new AdView(activity);
            banner = requested;
            requested.setAdSize(size); requested.setAdUnitId(unit);
            host.addView(requested, new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER));
            requested.setAdListener(new AdListener() {
                @Override public void onAdLoaded() {
                    if (closed || banner != requested) return;
                    loaded = true; failed = false; update();
                }
                @Override public void onAdFailedToLoad(LoadAdError error) {
                    if (closed || banner != requested) return;
                    loaded = false; failed = true;
                    retryAfter = retryOnFailure ? SystemClock.elapsedRealtime() + 60000 : Long.MAX_VALUE;
                    hide();
                    if (retryOnFailure) {
                        handler.removeCallbacks(retry); handler.postDelayed(retry, 60000);
                    }
                    Log.d("StructureWorldAds", "Banner unavailable: " + error.getCode());
                }
            });
            if (retryOnFailure && menuKind.equals("footer") && viewportWidth > 0 && appView.getWidth() > 0) {
                double cssHeight = Math.ceil(size.getHeightInPixels(activity) * viewportWidth / appView.getWidth());
                notifyPage("window.dispatchEvent(new CustomEvent('nativebannersize',{detail:{height:"
                    + cssHeight + "}}));");
            }
            try { requested.loadAd(new AdRequest.Builder().build()); }
            catch (RuntimeException error) {
                Log.w("StructureWorldAds", "Optional banner request unavailable", error);
                loaded = false; failed = true; retryAfter = SystemClock.elapsedRealtime() + 60000;
                hide();
            }
        }

        void position(BannerBounds bounds, boolean allowed) {
            if (!allowed || !loaded || banner == null || bounds == null
                    || !bounds.fits(viewportWidth, viewportHeight) || appView.getWidth() <= 0 || appView.getHeight() <= 0) {
                hide(); return;
            }
            double scaleX = appView.getWidth() / viewportWidth, scaleY = appView.getHeight() / viewportHeight;
            int width = (int)Math.floor(bounds.width * scaleX), height = (int)Math.floor(bounds.height * scaleY);
            if (width < size.getWidthInPixels(activity) || height < size.getHeightInPixels(activity)) {
                hide(); return;
            }
            FrameLayout.LayoutParams layout = new FrameLayout.LayoutParams(width, height);
            layout.leftMargin = appView.getLeft() + (int)Math.ceil(bounds.x * scaleX);
            layout.topMargin = appView.getTop() + (int)Math.ceil(bounds.y * scaleY);
            WindowInsets insets = root.getRootWindowInsets();
            if (insets != null) {
                int left = insets.getSystemWindowInsetLeft(), top = insets.getSystemWindowInsetTop();
                int right = insets.getSystemWindowInsetRight(), bottom = insets.getSystemWindowInsetBottom();
                if (Build.VERSION.SDK_INT >= 28 && insets.getDisplayCutout() != null) {
                    left = Math.max(left, insets.getDisplayCutout().getSafeInsetLeft());
                    top = Math.max(top, insets.getDisplayCutout().getSafeInsetTop());
                    right = Math.max(right, insets.getDisplayCutout().getSafeInsetRight());
                    bottom = Math.max(bottom, insets.getDisplayCutout().getSafeInsetBottom());
                }
                if (layout.leftMargin < left || layout.topMargin < top
                        || layout.leftMargin + width > root.getWidth() - right
                        || layout.topMargin + height > root.getHeight() - bottom) { hide(); return; }
            }
            host.setLayoutParams(layout); host.setVisibility(View.VISIBLE);
            if (!visible) {
                try { banner.resume(); visible = true; }
                catch (RuntimeException error) {
                    host.setVisibility(View.GONE);
                    Log.w("StructureWorldAds", "Banner resume unavailable", error);
                }
            }
        }

        void hide() {
            host.setVisibility(View.GONE);
            if (banner != null && visible) {
                try { banner.pause(); }
                catch (RuntimeException error) { Log.w("StructureWorldAds", "Banner pause unavailable", error); }
                visible = false;
            }
        }

        void destroy() {
            hide(); AdView old = banner;
            banner = null; loaded = false; failed = false; retryAfter = 0;
            host.removeAllViews();
            if (old != null) {
                try { old.destroy(); }
                catch (RuntimeException error) { Log.w("StructureWorldAds", "Banner cleanup unavailable", error); }
            }
        }
    }
}
