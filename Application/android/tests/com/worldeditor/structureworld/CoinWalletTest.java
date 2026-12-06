package com.worldeditor.structureworld;

public final class CoinWalletTest {
    static final class Memory implements CoinWallet.Storage {
        CoinWallet.State value;
        boolean fail;
        int writes;
        @Override public Object lock() { return this; }
        @Override public CoinWallet.State read() { return value; }
        @Override public boolean write(CoinWallet.State next) { if (fail) return false; value = next; writes++; return true; }
    }
    private static void check(boolean value) { if (!value) throw new AssertionError(); }
    private static void fails(Work work) throws Exception {
        boolean failed = false;
        try { work.run(); } catch (IllegalArgumentException | IllegalStateException error) { failed = true; }
        check(failed);
    }
    interface Work { void run() throws Exception; }
    public static void main(String[] args) throws Exception {
        Memory storage = new Memory(); CoinWallet wallet = new CoinWallet(storage);
        check(wallet.state().balance == 10 && storage.writes == 1);
        wallet = new CoinWallet(storage); check(wallet.state().balance == 10 && storage.writes == 1);
        wallet.beginExport("first"); wallet.beginExport("first"); check(wallet.state().balance == 5);
        wallet.finishExport("first", true); wallet.finishExport("first", true); check(wallet.state().balance == 5);
        wallet.beginExport("second"); wallet.finishExport("second", true); check(wallet.state().balance == 0);
        final CoinWallet current = wallet;
        fails(() -> current.beginExport("no-money"));
        check(wallet.creditReward("sdk-reward")); check(!wallet.creditReward("sdk-reward")); check(wallet.state().balance == 10);
        wallet.beginExport("failed"); wallet.finishExport("failed", false); wallet.finishExport("failed", false); check(wallet.state().balance == 10);
        wallet.beginExport("partial"); wallet.markSaved("partial"); wallet.finishExport("partial", false); check(wallet.state().balance == 5);
        wallet.beginExport("interrupted"); wallet = new CoinWallet(storage);
        check(wallet.state().balance == 0 && wallet.state().pending.equals("interrupted"));
        wallet.finishExport("interrupted", false); check(wallet.state().balance == 5);
        final CoinWallet recovered = wallet;
        fails(() -> recovered.beginExport("interrupted"));
        storage.fail = true;
        fails(() -> recovered.creditReward("write-error")); check(wallet.state().balance == 5);
        storage.fail = false;
        check(wallet.creditReward("write-error")); check(wallet.state().balance == 15);
        wallet.beginExport("in-flight");
        fails(() -> recovered.beginExport("parallel"));
        fails(() -> recovered.finishExport("other", false));
        fails(() -> recovered.creditReward("bad token!"));
        CoinRewardTicket ticket = new CoinRewardTicket();
        check(!ticket.earn()); check(ticket.show()); check(!ticket.show()); check(ticket.earn()); check(!ticket.earn());
        Memory corrupt = new Memory(); corrupt.value = new CoinWallet.State(-1,"","","",false);
        fails(() -> new CoinWallet(corrupt));
        Memory full = new Memory(); full.value = new CoinWallet.State(CoinWallet.MAX_BALANCE-5,"","held","",false);
        CoinWallet capped = new CoinWallet(full); fails(() -> capped.creditReward("too-many"));
        capped.finishExport("held",false); check(capped.state().balance == CoinWallet.MAX_BALANCE);
        Memory shared = new Memory(); CoinWallet first = new CoinWallet(shared), second = new CoinWallet(shared);
        first.creditReward("old-activity"); second.beginExport("new-activity");
        check(first.state().balance == 15 && second.state().balance == 15);
        first.claimFreeCoins(); second.claimFreeCoins();
        check(first.state().balance == 35 && first.state().reward.equals("old-activity"));
        check(first.state().pending.equals("new-activity"));
        second.finishExport("new-activity", false); check(first.state().balance == 40);
        shared.fail = true; fails(first::claimFreeCoins); check(second.state().balance == 40);
        fails(capped::claimFreeCoins);
        System.out.println("Coins: one starter grant, successful-export charges, idempotent receipts, no-money denial, failed/partial/crashed saves, storage retries and SDK reward tickets passed.");
    }
}
