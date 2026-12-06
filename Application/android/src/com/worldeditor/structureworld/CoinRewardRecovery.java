package com.worldeditor.structureworld;

/** Keep one earned receipt until both its balance update and journal cleanup succeed. */
final class CoinRewardRecovery {
    interface Journal {
        Object lock();
        String read() throws Exception;
        void write(String receipt) throws Exception;
        void clear() throws Exception;
    }
    private final CoinWallet wallet;
    private final Journal journal;
    CoinRewardRecovery(CoinWallet wallet, Journal journal) { this.wallet = wallet; this.journal = journal; }
    private static void token(String value) {
        if (value == null || !value.matches("[A-Za-z0-9_-]{1,64}"))
            throw new IllegalStateException("Invalid saved reward receipt.");
    }
    static final class Receipt {
        final String id;
        final int amount;
        Receipt(String id, int amount) { this.id = id; this.amount = amount; }
    }
    static Receipt decode(String value) {
        if (value != null && value.matches("[A-Za-z0-9_-]{1,64}")) return new Receipt(value, 20);
        String[] parts = value == null ? new String[0] : value.split(":", -1);
        if (parts.length != 3 || !parts[0].equals("v2") || !(parts[1].equals("10") || parts[1].equals("20")))
            throw new IllegalStateException("Invalid saved reward receipt.");
        token(parts[2]);
        return new Receipt(parts[2], Integer.parseInt(parts[1]));
    }
    void checkWritable() throws Exception {
        synchronized (journal.lock()) {
            if (!journal.read().isEmpty()) throw new IllegalStateException("An earned reward needs recovery.");
            CoinWallet.State state = wallet.state();
            if (state.balance > CoinWallet.MAX_BALANCE - CoinWallet.REWARD - (state.pending.isEmpty() ? 0 : CoinWallet.EXPORT_COST))
                throw new IllegalStateException("Coin balance limit reached.");
            journal.clear();
        }
    }
    boolean recover() throws Exception {
        synchronized (journal.lock()) {
            String receipt = journal.read();
            if (receipt.isEmpty()) return false;
            Receipt saved = decode(receipt);
            wallet.creditReward(saved.id, saved.amount);
            journal.clear();
            return true;
        }
    }
    void earned(String receipt) throws Exception {
        token(receipt);
        synchronized (journal.lock()) {
            String previous = journal.read();
            Receipt saved = previous.isEmpty() ? new Receipt(receipt, CoinWallet.REWARD) : decode(previous);
            if (!saved.id.equals(receipt))
                throw new IllegalStateException("Recover the previous earned reward first.");
            try { journal.write("v2:" + saved.amount + ":" + saved.id); }
            catch (Exception error) {
                // If the journal cannot write, still attempt the actual credit before reporting failure.
                wallet.creditReward(saved.id, saved.amount);
                return;
            }
            wallet.creditReward(saved.id, saved.amount);
            journal.clear();
        }
    }
}
