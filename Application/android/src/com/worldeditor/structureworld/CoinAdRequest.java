package com.worldeditor.structureworld;

/** One explicit button press can show one ad before its request expires. */
final class CoinAdRequest {
    static final long TIMEOUT_MS = 30000;
    private String last = "";
    private long deadline;
    private boolean waiting;
    synchronized boolean begin(String id, long now) {
        if (id == null || !id.matches("[A-Za-z0-9_-]{1,64}")) throw new IllegalArgumentException("Invalid ad request.");
        if (id.equals(last) || pending(now)) return false;
        last = id; deadline = now + TIMEOUT_MS; waiting = true;
        return true;
    }
    synchronized boolean pending(long now) { return waiting && now < deadline; }
    synchronized boolean consume(long now) {
        boolean ready = pending(now); waiting = false; return ready;
    }
    synchronized boolean expire(long now) {
        if (!waiting || now < deadline) return false;
        waiting = false; return true;
    }
    synchronized void cancel() { waiting = false; }
}
