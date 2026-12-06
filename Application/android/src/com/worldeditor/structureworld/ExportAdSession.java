package com.worldeditor.structureworld;

/** Export identity and visibility rules, independent of Android or network callbacks. */
final class ExportAdSession {
    private String token;
    private boolean succeeded;

    void begin(String value) {
        if (value == null || !value.matches("[A-Za-z0-9_-]{1,64}")) {
            throw new IllegalArgumentException("Invalid export ad session.");
        }
        token = value;
        succeeded = false;
    }

    boolean matches(String value) { return token != null && token.equals(value); }
    void succeed(String value) { if (matches(value)) succeeded = true; }
    void cancel(String value) { if (matches(value)) clear(); }
    boolean canDisplay(String value, boolean foreground) {
        return foreground && succeeded && matches(value);
    }
    String token() { return token; }
    void clear() { token = null; succeeded = false; }
}
