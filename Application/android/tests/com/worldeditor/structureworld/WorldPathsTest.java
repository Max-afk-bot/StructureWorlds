package com.worldeditor.structureworld;

public final class WorldPathsTest {
    public static void main(String[] args) {
        for (String name : new String[]{"World", "aB_12+=-", "123"}) {
            if (!WorldPaths.validFolderName(name) || !WorldPaths.allowedWorldPath(WorldPaths.MODERN_ROOT + name) ||
                    !WorldPaths.allowedWorldPath(WorldPaths.LEGACY_ROOT + name)) throw new AssertionError(name);
        }
        for (String name : new String[]{"", ".", "..", "a/b", "$(printf injected)", "a`id`", "a\"b", "a\nb", "a b"}) {
            if (WorldPaths.validFolderName(name) || WorldPaths.allowedWorldPath(WorldPaths.MODERN_ROOT + name))
                throw new AssertionError("Unsafe folder accepted: " + name);
        }
        if (WorldPaths.allowedWorldPath("/tmp/world") || WorldPaths.allowedWorldPath(null)) throw new AssertionError();
        System.out.println("World paths: supported folders accepted; shell metacharacters and outside roots rejected.");
    }
}
