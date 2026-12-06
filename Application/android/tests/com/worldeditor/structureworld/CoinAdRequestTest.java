package com.worldeditor.structureworld;

public final class CoinAdRequestTest {
    private static void check(boolean ok) { if (!ok) throw new AssertionError(); }
    public static void main(String[] args) {
        CoinAdRequest request = new CoinAdRequest();
        check(!request.pending(0));
        check(request.begin("click-1",100));
        check(!request.begin("click-1",101)); check(!request.begin("double-tap",101));
        check(request.pending(200)); check(request.consume(200));
        check(!request.consume(201)); check(!request.begin("click-1",202));
        check(request.begin("close-menu",300)); request.cancel();
        check(!request.pending(301) && !request.consume(301));
        check(request.begin("background",400)); request.cancel();
        check(!request.consume(500));
        check(request.begin("timeout",1000));
        check(request.pending(30999)); check(!request.expire(30999));
        check(!request.pending(31000)); check(request.expire(31000));
        check(!request.expire(31001) && !request.consume(31001));
        check(request.begin("fresh-click",32000)); check(request.consume(32001));
        for(String id : new String[]{null,"","bad token!"}) {
            try { request.begin(id,40000); throw new AssertionError("Accepted invalid token"); }
            catch(IllegalArgumentException expected) {}
        }
        System.out.println("Ad requests: one show per explicit click, repeated/stale tokens rejected, timeout and close/background cancellation prevent late shows.");
    }
}
