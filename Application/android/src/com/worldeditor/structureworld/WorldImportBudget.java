package com.worldeditor.structureworld;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/** Matches the web import limits; checks size before allocating file buffers. */
final class WorldImportBudget {
    static final long MAX_BYTES = 100L * 1024 * 1024;
    static final int MAX_FILES = 10000;
    private long bytes;
    private int files;

    static final class LimitExceededException extends IOException {
        private static final long serialVersionUID = 1L;
        LimitExceededException(String message) { super(message); }
    }

    void addFile(long size) throws LimitExceededException {
        if (files >= MAX_FILES) throw new LimitExceededException("World has too many files: the import limit is 10,000 files.");
        addBytes(size);
        files++;
    }

    private void addBytes(long count) throws LimitExceededException {
        if (count < 0 || count > MAX_BYTES - bytes) {
            throw new LimitExceededException("World too large: the import limit is 100 MB. Choose a smaller world backup.");
        }
        bytes += count;
    }

    void copy(InputStream input, OutputStream output) throws IOException {
        if (input == null) throw new IOException("The selected file could not be opened.");
        addFile(0);
        byte[] buffer = new byte[8192];
        int count;
        while ((count = input.read(buffer)) != -1) {
            addBytes(count);
            output.write(buffer, 0, count);
        }
    }
}
