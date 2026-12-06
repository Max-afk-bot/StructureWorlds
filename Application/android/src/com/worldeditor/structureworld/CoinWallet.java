package com.worldeditor.structureworld;

/** Persist each balance/receipt/export reservation together, before exposing the change. */
final class CoinWallet {
    static final int STARTING = 10, FREE_CLAIM = 10, EXPORT_COST = 5, REWARD = 10, MAX_BALANCE = 1000000000;
    static final class State {
        final int balance;
        final String reward, pending, finished;
        final boolean saved;
        State(int balance, String reward, String pending, String finished, boolean saved) {
            this.balance = balance; this.reward = reward; this.pending = pending;
            this.finished = finished; this.saved = saved;
        }
    }
    interface Storage {
        Object lock();
        State read() throws Exception;
        boolean write(State value) throws Exception;
    }
    private final Storage storage;

    CoinWallet(Storage storage) throws Exception {
        this.storage = storage;
        synchronized (storage.lock()) {
            State loaded = storage.read();
            if (loaded == null) save(new State(STARTING, "", "", "", false));
            else validate(loaded);
        }
    }
    State state() throws Exception {
        synchronized (storage.lock()) {
            State value = storage.read();
            if (value == null) throw new IllegalStateException("Coin storage is unavailable.");
            validate(value);
            return value;
        }
    }
    private static void token(String value) {
        if (value == null || !value.matches("[A-Za-z0-9_-]{1,64}")) throw new IllegalArgumentException("Invalid coin transaction.");
    }
    private static void validate(State value) {
        if (value.balance < 0 || value.balance > MAX_BALANCE || value.reward == null
                || value.pending == null || value.finished == null || (value.saved && value.pending.isEmpty())) {
            throw new IllegalArgumentException("Coin storage needs recovery.");
        }
        for (String id : new String[]{value.reward, value.pending, value.finished}) if (!id.isEmpty()) token(id);
    }
    private void save(State next) throws Exception {
        validate(next);
        if (!storage.write(next)) throw new IllegalStateException("Could not save coins. Try again.");
    }
    boolean creditReward(String receipt) throws Exception {
        return creditReward(receipt, REWARD);
    }
    boolean creditReward(String receipt, int amount) throws Exception {
        synchronized (storage.lock()) {
            State state = state();
            token(receipt);
            // Old saved receipts promised 20; new ad bonuses promise 10.
            if (amount != 10 && amount != 20) throw new IllegalArgumentException("Invalid saved reward amount.");
            if (receipt.equals(state.reward)) return false;
            if (state.balance > MAX_BALANCE - amount - (state.pending.isEmpty() ? 0 : EXPORT_COST)) throw new IllegalStateException("Coin balance limit reached.");
            save(new State(state.balance + amount, receipt, state.pending, state.finished, state.saved));
            return true;
        }
    }
    void claimFreeCoins() throws Exception {
        synchronized (storage.lock()) {
            State state = state();
            if (state.balance > MAX_BALANCE - FREE_CLAIM - (state.pending.isEmpty() ? 0 : EXPORT_COST))
                throw new IllegalStateException("Coin balance limit reached.");
            save(new State(state.balance + FREE_CLAIM, state.reward, state.pending, state.finished, state.saved));
        }
    }
    void beginExport(String id) throws Exception {
        synchronized (storage.lock()) {
            State state = state();
            token(id);
            if (id.equals(state.pending)) return;
            if (id.equals(state.finished)) throw new IllegalStateException("This export transaction is already finished.");
            if (!state.pending.isEmpty()) throw new IllegalStateException("Recover the previous export before starting another.");
            if (state.balance < EXPORT_COST) throw new IllegalStateException("You need 5 coins to export. Claim 10 free coins to continue.");
            save(new State(state.balance - EXPORT_COST, state.reward, id, state.finished, false));
        }
    }
    void markSaved(String id) throws Exception {
        synchronized (storage.lock()) {
            State state = state();
            token(id);
            if (!id.equals(state.pending)) throw new IllegalStateException("Export coin reservation is missing.");
            if (!state.saved) save(new State(state.balance, state.reward, id, state.finished, true));
        }
    }
    void finishExport(String id, boolean saved) throws Exception {
        synchronized (storage.lock()) {
            State state = state();
            token(id);
            if (id.equals(state.finished)) return;
            if (!id.equals(state.pending)) throw new IllegalStateException("Export coin reservation is missing.");
            int balance = state.balance + (saved || state.saved ? 0 : EXPORT_COST);
            save(new State(balance, state.reward, "", id, false));
        }
    }
}
