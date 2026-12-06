package com.worldeditor.structureworld;

final class WorldPaths {
    static final String MODERN_ROOT = "/storage/emulated/0/Android/data/com.mojang.minecraftpe/files/games/com.mojang/minecraftWorlds/";
    static final String LEGACY_ROOT = "/sdcard/games/com.mojang/minecraftWorlds/";

    private WorldPaths() {}

    static boolean validFolderName(String name) {
        return name != null && name.matches("[A-Za-z0-9_+=-]+");
    }

    static boolean allowedWorldPath(String path) {
        if (path == null) return false;
        String folder = path.startsWith(MODERN_ROOT) ? path.substring(MODERN_ROOT.length()) :
                path.startsWith(LEGACY_ROOT) ? path.substring(LEGACY_ROOT.length()) : "";
        return validFolderName(folder);
    }
}
