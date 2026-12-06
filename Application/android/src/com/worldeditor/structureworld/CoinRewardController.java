package com.worldeditor.structureworld;

import android.app.Activity;
import android.content.Context;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.function.Consumer;
import org.json.JSONObject;

/** Only an SDK-earned callback grants the ad bonus; base claims are a separate fixed credit. */
final class CoinRewardController {
    private final Activity activity;
    private final CoinWallet wallet;
    private final CoinRewardRecovery recovery;
    private final AdConsentManager consent;
    private final Runnable changed;
    private final Consumer<Boolean> exclusive;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final ExecutorService writes = Executors.newSingleThreadExecutor();
    private RewardedAd cached;
    private long loadedAt;
    private int request, consentVersion;
    private boolean consentAttempted;
    private boolean storeOpen, foreground, showing, closed, writing, recoveryFailed;
    private CoinRewardTicket pending;
    private CoinRewardTicket presented;
    private final CoinAdRequest showRequest = new CoinAdRequest();
    private final Runnable showTimeout = () -> {
        if (showRequest.expire(SystemClock.elapsedRealtime())) unavailable("The ad took too long. Your first 10 coins stay saved. Try again later.");
    };
    private volatile String adState = "idle", message = "";
    private final Runnable expiry = () -> { invalidate(); refresh(); };

    CoinRewardController(Activity activity, CoinWallet wallet, AdConsentManager consent,
            Runnable changed, Consumer<Boolean> exclusive) {
        this.activity = activity; this.wallet = wallet; this.consent = consent;
        this.changed = changed; this.exclusive = exclusive;
        consentVersion = consent.version();
        recovery = wallet == null ? null : new CoinRewardRecovery(wallet, new CoinRewardJournal(activity));
        consent.setRewardListener(this::privacyChanged);
        if (recovery != null) recoverSavedReward();
    }
    private boolean allowed() { return wallet != null && consent.ready() && consent.allowsPlacement("rewarded"); }
    private boolean online() {
        try {
            ConnectivityManager manager = (ConnectivityManager) activity.getSystemService(Context.CONNECTIVITY_SERVICE);
            NetworkCapabilities caps = manager == null ? null : manager.getNetworkCapabilities(manager.getActiveNetwork());
            return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
        } catch (RuntimeException error) { return false; }
    }

    String status() throws Exception {
        JSONObject data = new JSONObject();
        CoinWallet.State state = wallet == null ? null : wallet.state();
        data.put("balance", state == null ? 0 : state.balance);
        data.put("pendingExport", state == null ? "" : state.pending);
        data.put("pendingSaved", state != null && state.saved);
        data.put("walletAvailable", wallet != null);
        data.put("reward", CoinWallet.REWARD); data.put("exportCost", CoinWallet.EXPORT_COST);
        data.put("freeClaim", CoinWallet.FREE_CLAIM);
        data.put("adRequested", showRequest.pending(SystemClock.elapsedRealtime()));
        data.put("adState", allowed() ? (online() ? adState : "offline") : consent.preparing() ? "preparing" : "blocked");
        data.put("message", wallet == null ? "Coin storage is unavailable. Reopen the app to retry."
            : !consent.ageEligible() ? "StructureWorld requires age 13 or above."
            : !consent.ready() ? consent.unavailableReason()
            : !online() ? "Offline. The 10 free coins do not require an ad." : message);
        return data.toString();
    }
    void setStoreOpen(boolean value) {
        storeOpen = value;
        if (!value) { cancelShowRequest(); invalidate(); }
        else if (pending != null) persistReward();
        else if (recoveryFailed) recoverSavedReward();
        else if (adState.equals("error") && !showing && !writing) invalidate();
        refresh();
    }
    void setForeground(boolean value) {
        foreground = value;
        if (!value) cancelShowRequest();
        if (!value && !showing) invalidate();
        refresh();
    }
    void privacyChanged() {
        boolean newChoice = consentVersion != consent.version();
        consentVersion = consent.version();
        if (newChoice) cancelShowRequest();
        if (!showing && (newChoice || !consent.ready())) invalidate();
        refresh();
    }
    private void invalidate() {
        request++; cached = null; handler.removeCallbacks(expiry);
        if (!showing && !writing && pending == null) adState = "idle";
    }
    private void publish() { if (!closed) changed.run(); }
    private void refresh() {
        if (closed) return;
        if (showRequest.expire(SystemClock.elapsedRealtime())) {
            unavailable("The ad took too long. Your first 10 coins stay saved. Try again later."); return;
        }
        if (showRequest.pending(SystemClock.elapsedRealtime())) { tryShowRequested(); return; }
        if (!showing && !writing && !recoveryFailed && pending == null && storeOpen && foreground && allowed() && online()
                && cached == null && !adState.equals("loading") && !adState.equals("error")) load();
        publish();
    }
    private void load() {
        adState = "loading"; message = "Loading an ad…";
        final int version = ++request;
        writes.execute(() -> {
            Exception failure = null;
            try { recovery.checkWritable(); } catch (Exception error) { failure = error; }
            final boolean success = failure == null;
            handler.post(() -> {
                if (closed || version != request || !storeOpen || !foreground || !allowed()) return;
                if (!success) {
                    recoveryFailed = true;
                    unavailable("Coin storage is unavailable. Free some space and reopen this menu. No ad was shown.");
                    return;
                }
                loadSdk(version);
            });
        });
    }
    private void loadSdk(final int version) {
        try {
            RewardedAd.load(activity, BuildConfig.COIN_REWARDED_ID, new AdRequest.Builder().build(),
                new RewardedAdLoadCallback() {
                    @Override public void onAdLoaded(RewardedAd ad) {
                        if (closed || version != request || !storeOpen || !foreground || !allowed()) return;
                        cached = ad; loadedAt = SystemClock.elapsedRealtime(); adState = "ready";
                        message = "Optional: watch an ad to earn 10 bonus coins.";
                        handler.postDelayed(expiry, 60 * 60 * 1000L);
                        if (showRequest.pending(SystemClock.elapsedRealtime())) tryShowRequested();
                        else publish();
                    }
                    @Override public void onAdFailedToLoad(LoadAdError error) {
                        if (closed || version != request) return;
                        unavailable("No ad was returned (code " + error.getCode() + "). Try again later.");
                    }
                });
        } catch (RuntimeException error) { unavailable("The ad could not load. Try again."); }
    }
    private void unavailable(String text) { cancelShowRequest(); cached = null; adState = "error"; message = text; publish(); }
    private void cancelShowRequest() { showRequest.cancel(); handler.removeCallbacks(showTimeout); }

    // Called on the private channel worker so status immediately acknowledges the request.
    void requestShow(String id) {
        if (!showRequest.begin(id, SystemClock.elapsedRealtime())) return;
        handler.post(() -> {
            if (closed || !showRequest.pending(SystemClock.elapsedRealtime())) { cancelShowRequest(); return; }
            consentAttempted = false;
            handler.removeCallbacks(showTimeout);
            handler.postDelayed(showTimeout, CoinAdRequest.TIMEOUT_MS);
            tryShowRequested();
        });
    }
    private void tryShowRequested() {
        if (!showRequest.pending(SystemClock.elapsedRealtime())) { showTimeout.run(); return; }
        if (closed || showing || !storeOpen || !foreground || wallet == null || !consent.ageEligible()) { cancelShowRequest(); publish(); return; }
        if (pending != null) { cancelShowRequest(); persistReward(); return; }
        if (recoveryFailed) { cancelShowRequest(); recoverSavedReward(); return; }
        if (writing) { publish(); return; }
        if (!online()) { unavailable("Offline. No ad bonus was added."); return; }
        if (!consent.ready()) {
            if (!consentAttempted) { consentAttempted = true; consent.prepareForReward(); }
            if (!showRequest.pending(SystemClock.elapsedRealtime())) return;
            if (!consent.ready()) {
                if (!consent.preparing()) { unavailable(consent.unavailableReason()); return; }
                adState = "preparing"; message = "Preparing ads and privacy settings…"; publish(); return;
            }
        }
        if (!consent.allowsPlacement("rewarded")) { cancelShowRequest(); publish(); return; }
        if (cached == null || SystemClock.elapsedRealtime() - loadedAt >= 60 * 60 * 1000L) {
            if (!adState.equals("loading")) { invalidate(); load(); }
            publish(); return;
        }
        if (!showRequest.consume(SystemClock.elapsedRealtime())) return;
        handler.removeCallbacks(showTimeout);
        final RewardedAd ad = cached;
        final CoinRewardTicket ticket = new CoinRewardTicket();
        cached = null; request++; handler.removeCallbacks(expiry);
        presented = ticket; showing = true; adState = "showing"; message = "Ad in progress…";
        exclusive.accept(true); publish();
        ad.setFullScreenContentCallback(new FullScreenContentCallback() {
            @Override public void onAdShowedFullScreenContent() { ticket.show(); }
            @Override public void onAdDismissedFullScreenContent() { dismissed(ticket); }
            @Override public void onAdFailedToShowFullScreenContent(AdError error) {
                if (presented != ticket) return;
                presented = null; showing = false; exclusive.accept(false);
                unavailable("The ad could not be shown. Your free coins stay saved; no ad bonus was added.");
            }
        });
        try {
            ad.show(activity, reward -> {
                if (!ticket.earn()) return;
                pending = ticket; invalidate(); persistReward();
            });
        } catch (RuntimeException error) {
            presented = null; showing = false; exclusive.accept(false);
            unavailable("The ad could not be shown. Try again.");
        }
    }
    private void dismissed(CoinRewardTicket ticket) {
        if (presented != ticket) return;
        presented = null;
        showing = false; exclusive.accept(false);
        if (pending == null) { adState = "idle"; message = ""; }
        refresh();
    }
    private void persistReward() {
        if (pending == null || writing || wallet == null) return;
        final CoinRewardTicket receipt = pending;
        writing = true; adState = "crediting"; message = "Saving your 10 bonus coins…"; publish();
        Runnable save = () -> {
            Exception failure = null;
            try { recovery.earned(receipt.id); } catch (Exception error) { failure = error; }
            final boolean success = failure == null;
            handler.post(() -> {
                writing = false;
                if (success && pending == receipt) pending = null;
                if (closed) return;
                adState = success ? (showing ? "showing" : "idle") : "error";
                message = success ? "10 bonus coins added." : "Your reward could not be saved. Reopen the coin menu to retry.";
                refresh();
            });
        };
        try { writes.execute(save); }
        catch (RejectedExecutionException error) { save.run(); }
    }
    private void recoverSavedReward() {
        if (writing || recovery == null) return;
        writing = true; adState = "crediting"; message = "Checking saved rewards…"; publish();
        writes.execute(() -> {
            Exception failure = null;
            boolean recovered = false;
            try { recovered = recovery.recover(); } catch (Exception error) { failure = error; }
            final boolean success = failure == null, credited = recovered;
            handler.post(() -> {
                writing = false; recoveryFailed = !success;
                if (!success) cancelShowRequest();
                if (closed) return;
                adState = success ? "idle" : "error";
                message = success ? (credited ? "Saved reward recovered." : "")
                    : "A saved reward needs recovery. Free some space and reopen the coin menu.";
                refresh();
            });
        });
    }
    void close() {
        cancelShowRequest();
        closed = true; storeOpen = false; invalidate();
        consent.setRewardListener(null); writes.shutdown(); exclusive.accept(false);
    }
}
