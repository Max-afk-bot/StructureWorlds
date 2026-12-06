package com.worldeditor.structureworld;

/** Bind cached UMP permission to the age group and ignore callbacks from older choices. */
final class AdConsentSession {
    private volatile AdAgeGroup group;
    private AdAgeGroup verifiedGroup;
    private int version;
    private boolean closed;

    AdConsentSession(AdAgeGroup group, AdAgeGroup verifiedGroup) {
        this.group = group;
        this.verifiedGroup = verifiedGroup;
    }

    AdAgeGroup group() { return group; }
    int version() { return version; }
    boolean isCurrent(int request) { return !closed && request == version; }

    void select(AdAgeGroup value) {
        version++;
        verifiedGroup = AdAgeGroup.UNKNOWN;
        group = value;
    }

    boolean markFresh(int request) {
        if (!isCurrent(request) || !group.allowsAds) return false;
        verifiedGroup = group;
        return true;
    }

    boolean hasConsentForGroup(int request) {
        return isCurrent(request) && group.allowsAds && verifiedGroup == group;
    }

    boolean canRequestAds(int request, boolean umpAllowsAds) {
        return umpAllowsAds && hasConsentForGroup(request);
    }

    void invalidateRequest() { version++; }
    void close() { closed = true; version++; }
}
