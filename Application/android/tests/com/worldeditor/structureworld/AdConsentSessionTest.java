package com.worldeditor.structureworld;

public final class AdConsentSessionTest {
    private static void check(boolean value) { if (!value) throw new AssertionError(); }

    public static void main(String[] args) {
        AdConsentSession session = new AdConsentSession(AdAgeGroup.TEEN, AdAgeGroup.UNKNOWN);
        int teen = session.version();
        check(!session.canRequestAds(teen, true));
        check(session.markFresh(teen));
        check(session.canRequestAds(teen, true));
        check(!session.canRequestAds(teen, false));

        // A failed adult refresh must not reuse the teen SDK's cached NOT_REQUIRED grant.
        session.select(AdAgeGroup.ADULT);
        int adult = session.version();
        check(!session.canRequestAds(adult, true));
        check(!session.markFresh(teen));
        check(!session.canRequestAds(adult, true));
        check(!session.canRequestAds(teen, true));
        check(session.markFresh(adult));
        check(session.canRequestAds(adult, true));

        // Same-group restart/network failure may reuse UMP's existing valid permission.
        AdConsentSession restored = new AdConsentSession(AdAgeGroup.ADULT, AdAgeGroup.ADULT);
        check(restored.canRequestAds(restored.version(), true));
        check(!restored.canRequestAds(restored.version(), false));
        AdConsentSession mismatched = new AdConsentSession(AdAgeGroup.ADULT, AdAgeGroup.TEEN);
        check(!mismatched.canRequestAds(mismatched.version(), true));

        // Switching away and back still requires a new age-specific refresh.
        session.select(AdAgeGroup.TEEN);
        session.select(AdAgeGroup.ADULT);
        check(!session.canRequestAds(session.version(), true));
        check(!session.markFresh(adult));

        // A stored child profile cannot request ads in the 13+ app.
        session.select(AdAgeGroup.UNDER_13);
        int child = session.version();
        check(!session.canRequestAds(child, true));
        check(!session.markFresh(child));
        check(!session.canRequestAds(child, true));
        check(!session.canRequestAds(child, false));
        AdConsentSession childRestored = new AdConsentSession(AdAgeGroup.UNDER_13, AdAgeGroup.UNDER_13);
        check(!childRestored.canRequestAds(childRestored.version(), true));
        session.select(AdAgeGroup.ADULT);
        check(!session.markFresh(child));
        check(!session.canRequestAds(session.version(), true));
        check(session.markFresh(session.version()));
        check(session.canRequestAds(session.version(), true));

        // Skip and unknown remain off even if UMP reports cached permission.
        for (AdAgeGroup group : new AdAgeGroup[]{AdAgeGroup.OFF, AdAgeGroup.UNKNOWN}) {
            session.select(group);
            check(!session.markFresh(session.version()));
            check(!session.canRequestAds(session.version(), true));
        }
        session.select(AdAgeGroup.ADULT);
        int current = session.version();
        check(session.markFresh(current));
        session.invalidateRequest();
        check(!session.canRequestAds(current, true));
        check(session.canRequestAds(session.version(), true));
        session.close();
        check(!session.markFresh(session.version()));
        check(!session.canRequestAds(session.version(), true));
        System.out.println("Consent sessions: cross-age cache blocked, same-age fallback retained, stale callbacks and closed/disabled profiles rejected.");
    }
}
