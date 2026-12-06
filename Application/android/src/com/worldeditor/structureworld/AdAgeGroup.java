package com.worldeditor.structureworld;

/** Persist only a coarse choice; unknown values fail closed for advertising. */
enum AdAgeGroup {
    UNKNOWN("unknown", false), OFF("off", false), UNDER_13("under13", false),
    TEEN("teen", true), ADULT("adult", true);

    final String storedValue;
    final boolean allowsAds;
    AdAgeGroup(String storedValue, boolean allowsAds) {
        this.storedValue = storedValue; this.allowsAds = allowsAds;
    }
    boolean needsAgeEntry() { return this == UNKNOWN; }
    boolean allowsPlacement(String placement) {
        if (!allowsAds) return false;
        if ("footer".equals(placement) || "export".equals(placement)) return true;
        return (this == TEEN || this == ADULT)
            && ("drawer".equals(placement) || "pause".equals(placement) || "rewarded".equals(placement));
    }
    static AdAgeGroup fromStored(String value) {
        for (AdAgeGroup group : values()) if (group.storedValue.equals(value)) return group;
        return UNKNOWN;
    }
    static AdAgeGroup fromAge(String value) {
        if (value == null || !value.trim().matches("[0-9]{1,3}")) {
            throw new IllegalArgumentException("Invalid age.");
        }
        int age = Integer.parseInt(value.trim());
        if (age > 120) throw new IllegalArgumentException("Invalid age.");
        return age < 13 ? UNDER_13 : age < 18 ? TEEN : ADULT;
    }
}
