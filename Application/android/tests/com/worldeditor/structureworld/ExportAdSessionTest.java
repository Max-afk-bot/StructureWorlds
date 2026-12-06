package com.worldeditor.structureworld;

public final class ExportAdSessionTest {
    private static void check(boolean value) { if (!value) throw new AssertionError(); }
    public static void main(String[] args) {
        ExportAdSession session = new ExportAdSession();
        check(!session.canDisplay("one", true));
        session.begin("one");check(!session.canDisplay("one", true));
        session.succeed("wrong");check(!session.canDisplay("one", true));
        session.succeed("one");check(session.canDisplay("one", true));
        check(!session.canDisplay("one", false));
        session.begin("two");session.succeed("one");session.cancel("one");
        check(session.matches("two"));check(!session.canDisplay("two", true));
        session.succeed("two");check(session.canDisplay("two", true));
        session.cancel("two");session.succeed("two");check(!session.canDisplay("two", true));
        for (String value : new String[]{"", "bad token", "../one"}) {
            try { session.begin(value); throw new AssertionError("Invalid token accepted"); }
            catch (IllegalArgumentException expected) {}
        }
        System.out.println("Export ad sessions: preload, success-only visibility, stale callbacks, foreground, cancellation and token checks passed.");
    }
}
