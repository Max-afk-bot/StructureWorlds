package com.worldeditor.structureworld;

public final class CoinRewardRecoveryTest {
    static final class Journal implements CoinRewardRecovery.Journal {
        String value = "";
        boolean failWrite, failClear;
        public Object lock() { return this; }
        public String read() { return value; }
        public void write(String receipt) throws Exception {
            if (failWrite) throw new Exception("Journal write failed");
            value = receipt;
        }
        public void clear() throws Exception {
            if (failClear) throw new Exception("Journal clear failed");
            value = "";
        }
    }
    interface Work { void run() throws Exception; }
    private static void check(boolean ok) { if (!ok) throw new AssertionError(); }
    private static void fails(Work work) throws Exception {
        boolean failed = false;
        try { work.run(); } catch (Exception error) { failed = true; }
        check(failed);
    }
    public static void main(String[] args) throws Exception {
        CoinWalletTest.Memory storage = new CoinWalletTest.Memory();
        CoinWallet wallet = new CoinWallet(storage);
        Journal journal = new Journal();
        CoinRewardRecovery recovery = new CoinRewardRecovery(wallet, journal);
        recovery.checkWritable(); check(!recovery.recover()); check(wallet.state().balance == 10);
        storage.fail = true;
        fails(() -> recovery.earned("earned-before-crash"));
        check(journal.value.equals("v2:10:earned-before-crash") && wallet.state().balance == 10);
        storage.fail = false;
        CoinRewardRecovery reopened = new CoinRewardRecovery(new CoinWallet(storage), journal);
        check(reopened.recover()); check(wallet.state().balance == 20 && journal.value.isEmpty());
        check(!reopened.recover());
        reopened.earned("earned-before-crash"); check(wallet.state().balance == 20);

        journal.failClear = true;
        fails(() -> reopened.earned("credited-before-cleanup"));
        check(wallet.state().balance == 30 && journal.value.equals("v2:10:credited-before-cleanup"));
        wallet.claimFreeCoins(); check(wallet.state().balance == 40);
        fails(reopened::checkWritable);
        fails(() -> reopened.earned("must-not-overwrite-pending"));
        journal.failClear = false;
        check(new CoinRewardRecovery(new CoinWallet(storage), journal).recover());
        check(wallet.state().balance == 40);

        journal.failWrite = true;
        reopened.earned("fallback-credit"); check(wallet.state().balance == 50);
        storage.fail = true;
        fails(() -> reopened.earned("both-storage-writes-fail"));
        check(journal.value.isEmpty() && wallet.state().balance == 50);
        storage.fail = false; journal.failWrite = false;
        reopened.earned("both-storage-writes-fail"); check(wallet.state().balance == 60);
        journal.value = "legacy-pending-20";
        check(new CoinRewardRecovery(new CoinWallet(storage), journal).recover());
        check(wallet.state().balance == 80);
        wallet.creditReward("legacy-already-paid",20); journal.value = "legacy-already-paid";
        check(reopened.recover());check(wallet.state().balance == 100);
        reopened.earned("new-bonus");check(wallet.state().balance == 110);
        for(String invalid : new String[]{"v2:999:bad","v2:0:bad","v3:10:bad","v2:10:bad token!"}) {
            journal.value = invalid;fails(reopened::recover);check(wallet.state().balance == 110);
        }
        journal.value = "bad token!";
        fails(reopened::recover);
        check(wallet.state().balance == 110);
        System.out.println("Reward recovery: persisted earned receipts survive wallet failure/reopen, cleanup retries never double-credit, free claims preserve receipts, legacy 20-coin receipts stay worth 20, new receipts earn 10, unwritable/corrupt journals fail closed.");
    }
}
