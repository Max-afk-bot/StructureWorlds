package com.worldeditor.structureworld;

import android.app.Activity;
import android.app.Dialog;
import android.content.SharedPreferences;
import android.util.Log;
import com.google.android.gms.ads.AgeRestrictedTreatment;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.RequestConfiguration;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.UserMessagingPlatform;
import org.json.JSONObject;

/** Consent flow follows Google's official UMP example; no birth date is collected. */
final class AdConsentManager {
    private final Activity activity;
    private final SharedPreferences preferences;
    private final ConsentInformation consent;
    private final Runnable changed;
    private Runnable rewardListener;
    private final AdConsentSession session;
    private volatile boolean ready, privacyOptions, agePromptOpen, initializing, gathering, formPending;
    private boolean initialized, foreground, closed;
    private volatile String failure = "";
    private boolean documentReady;
    private Dialog ageDialog;

    AdConsentManager(Activity activity, Runnable changed) {
        this.activity = activity;
        this.changed = changed;
        preferences = activity.getSharedPreferences("advertising_privacy", Activity.MODE_PRIVATE);
        session = new AdConsentSession(
            AdAgeGroup.fromStored(preferences.getString("age_group", "unknown")),
            AdAgeGroup.fromStored(preferences.getString("consent_age_group", "unknown")));
        consent = UserMessagingPlatform.getConsentInformation(activity);
    }

    void setRewardListener(Runnable listener) { rewardListener = listener; }
    private void notifyChanged() {
        changed.run();
        if (rewardListener != null) rewardListener.run();
    }
    boolean ageEligible() { return session.group() == AdAgeGroup.TEEN || session.group() == AdAgeGroup.ADULT; }
    boolean eligible() { return session.group().allowsAds; }
    boolean allowsPlacement(String placement) { return session.group().allowsPlacement(placement); }
    boolean ready() { return !closed && !agePromptOpen && ready && eligible(); }
    int version() { return session.version(); }
    boolean preparing() { return gathering || initializing || formPending || agePromptOpen; }
    String unavailableReason() {
        return !failure.isEmpty() ? failure : preparing() ? "Preparing ads and privacy settings…"
            : "Ads are unavailable with the current privacy settings.";
    }
    void prepareForReward() { gatherConsent(); }

    String status() throws Exception {
        JSONObject result = new JSONObject();
        result.put("ageGroup", session.group().storedValue);
        result.put("ageEligible", ageEligible());
        result.put("privacyOptionsRequired", privacyOptions);
        result.put("adsReady", ready());
        result.put("ageEntryOpen", agePromptOpen);
        return result.toString();
    }

    void onMainDocumentReady() {
        documentReady = true;
        if (session.group().needsAgeEntry()) chooseAgeGroup();
        else gatherConsent();
    }

    void chooseAgeGroup() {
        if (closed || !foreground || agePromptOpen || gathering) return;
        agePromptOpen = true;
        ready = false;
        notifyChanged();
        ageDialog = AgeEntryDialog.show(activity, this::selectAge, () -> {
            agePromptOpen = false; ageDialog = null;
            if (!closed) { notifyChanged(); gatherConsent(); }
        });
    }

    private void selectAge(AdAgeGroup value) {
        if (closed) return;
        session.select(value);
        preferences.edit().putString("age_group", value.storedValue)
            .remove("consent_age_group").apply();
        ready = false; privacyOptions = false; gathering = false; formPending = false; failure = "";
        // Gate all requests until UMP refreshes for the new group; retain existing user choices.
        notifyChanged();
        // Android delivers OnDismiss later; resume consent only after that clears agePromptOpen.
    }

    private void gatherConsent() {
        if (closed || !foreground || agePromptOpen || !eligible() || gathering || initializing || ready) return;
        gathering = true; failure = "";
        final int request = session.version();
        final AdAgeGroup ageGroup = session.group();
        final boolean child = ageGroup == AdAgeGroup.UNDER_13;
        final boolean minor = child || ageGroup == AdAgeGroup.TEEN;
        RequestConfiguration.Builder config = new RequestConfiguration.Builder()
            .setMaxAdContentRating(child ? RequestConfiguration.MAX_AD_CONTENT_RATING_G
                : RequestConfiguration.MAX_AD_CONTENT_RATING_PG)
            .setAgeRestrictedTreatment(child ? AgeRestrictedTreatment.CHILD : ageGroup == AdAgeGroup.TEEN
                ? AgeRestrictedTreatment.TEEN : AgeRestrictedTreatment.UNSPECIFIED);
        if (minor) {
            config.setPublisherPrivacyPersonalizationState(
                RequestConfiguration.PublisherPrivacyPersonalizationState.DISABLED);
        }
        MobileAds.setRequestConfiguration(config.build());
        ConsentRequestParameters parameters = new ConsentRequestParameters.Builder()
            .setTagForUnderAgeOfConsent(minor).build();
        consent.requestConsentInfoUpdate(activity, parameters, () -> {
            if (!session.markFresh(request)) return;
            preferences.edit().putString("consent_age_group", session.group().storedValue).apply();
            formPending = true;
            finishConsentWhenForeground(request);
        }, error -> {
            if (!session.isCurrent(request)) return;
            Log.w("StructureWorldAds", "Consent information unavailable: " + error.getErrorCode());
            failure = "Ad privacy setup could not finish (code " + error.getErrorCode() + "). Try again later.";
            gathering = false;
            finishConsent(request);
        });
    }

    private void finishConsentWhenForeground(int request) {
        if (!foreground || !formPending || !session.isCurrent(request)) return;
        formPending = false;
        UserMessagingPlatform.loadAndShowConsentFormIfRequired(activity, error -> {
            if (!session.isCurrent(request)) return;
            if (error != null) failure = "The privacy form could not finish (code " + error.getErrorCode() + "). Try again later.";
            gathering = false;
            finishConsent(request);
        });
    }

    private void finishConsent(int request) {
        if (!session.isCurrent(request)) return;
        if (!session.hasConsentForGroup(request)) {
            ready = false; privacyOptions = false; notifyChanged();
            return;
        }
        privacyOptions = consent.getPrivacyOptionsRequirementStatus()
            == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED;
        if (!foreground || !session.canRequestAds(request, consent.canRequestAds())) { notifyChanged(); return; }
        if (initialized) { ready = true; notifyChanged(); return; }
        if (initializing) return;
        initializing = true; notifyChanged();
        new Thread(() -> {
            try {
                MobileAds.initialize(activity.getApplicationContext(), status ->
                    activity.runOnUiThread(() -> {
                        initializing = false; initialized = true;
                        if (session.canRequestAds(request, consent.canRequestAds())) {
                            ready = true; notifyChanged();
                        } else if (!closed) { gatherConsent(); }
                    }));
            } catch (RuntimeException error) {
                Log.w("StructureWorldAds", "Ad initialization unavailable", error);
                activity.runOnUiThread(() -> {
                    initializing = false;
                    if (!closed) { ready = false; failure = "Ad initialization failed. Try again later."; notifyChanged(); }
                });
            }
        }, "StructureWorld-ad-init").start();
    }

    void showPrivacyOptions() {
        if (closed || !foreground || !privacyOptions || gathering) return;
        gathering = true; ready = false; session.invalidateRequest();
        final int request = session.version();
        notifyChanged();
        UserMessagingPlatform.showPrivacyOptionsForm(activity, error -> {
            if (!session.isCurrent(request)) return;
            gathering = false; finishConsent(request);
        });
    }

    void setForeground(boolean value) {
        foreground = value;
        if (value && formPending) finishConsentWhenForeground(session.version());
        else if (value && documentReady && session.group().needsAgeEntry()) chooseAgeGroup();
        else if (value && documentReady) gatherConsent();
    }

    void close() {
        closed = true; ready = false; session.close();
        if (ageDialog != null) ageDialog.dismiss();
    }
}
