package com.worldeditor.structureworld;

public final class AdAgeGroupTest {
    private static void check(boolean value) { if (!value) throw new AssertionError(); }
    public static void main(String[] args) {
        for (String value : new String[]{null,"","unknown","off","unexpected"}) {
            check(!AdAgeGroup.fromStored(value).allowsAds);
        }
        check(AdAgeGroup.fromStored("teen") == AdAgeGroup.TEEN);
        check(AdAgeGroup.TEEN.allowsAds);
        check(AdAgeGroup.fromStored("adult") == AdAgeGroup.ADULT);
        check(AdAgeGroup.ADULT.allowsAds);
        check(AdAgeGroup.fromStored("under13") == AdAgeGroup.UNDER_13);
        check(!AdAgeGroup.UNDER_13.allowsAds);
        for (String age : new String[]{"0", "12"}) check(AdAgeGroup.fromAge(age) == AdAgeGroup.UNDER_13);
        for (String age : new String[]{"13", "17"}) check(AdAgeGroup.fromAge(age) == AdAgeGroup.TEEN);
        for (String age : new String[]{"18", "120", " 26 "}) check(AdAgeGroup.fromAge(age) == AdAgeGroup.ADULT);
        for (String age : new String[]{null, "", " ", "-1", "121", "9999", "13.5", "1e2", "adult"}) {
            try { AdAgeGroup.fromAge(age); throw new AssertionError("Accepted invalid age: " + age); }
            catch (IllegalArgumentException expected) {}
        }
        for (AdAgeGroup group : AdAgeGroup.values()) check(AdAgeGroup.fromStored(group.storedValue) == group);
        for (AdAgeGroup group : AdAgeGroup.values()) {
            check(group.needsAgeEntry() == (group == AdAgeGroup.UNKNOWN));
            for (String placement : new String[]{"footer", "export"}) {
                check(group.allowsPlacement(placement) == group.allowsAds);
            }
            for (String placement : new String[]{"drawer", "pause", "rewarded"}) {
                check(group.allowsPlacement(placement) == (group == AdAgeGroup.TEEN || group == AdAgeGroup.ADULT));
            }
            check(!group.allowsPlacement("unexpected")); check(!group.allowsPlacement(null));
        }
        System.out.println("Ad age groups: numeric boundaries and placement matrix passed; under-13 users denied; teen/adult get all banner/rewarded placements; skipped/unknown stay off.");
    }
}
