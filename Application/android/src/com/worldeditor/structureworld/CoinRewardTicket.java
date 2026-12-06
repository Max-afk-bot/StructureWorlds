package com.worldeditor.structureworld;

import java.util.UUID;

/** A receipt belongs to one SDK ad, and only its earned-reward callback can claim it. */
final class CoinRewardTicket {
    final String id = UUID.randomUUID().toString();
    private boolean shown, earned;
    boolean show() { if (shown) return false; shown = true; return true; }
    boolean earn() { if (!shown || earned) return false; earned = true; return true; }
}
