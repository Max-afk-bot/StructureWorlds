package com.worldeditor.structureworld;

import android.content.Context;
import android.util.AtomicFile;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

/** AtomicFile retains the previous receipt if a replacement is interrupted. */
final class CoinRewardJournal implements CoinRewardRecovery.Journal {
    private static final Object LOCK = new Object();
    private final AtomicFile file;
    CoinRewardJournal(Context context) {
        file = new AtomicFile(new File(context.getNoBackupFilesDir(), "coin-earned-reward"));
    }
    @Override public Object lock() { return LOCK; }
    @Override public String read() throws Exception {
        try (java.io.FileInputStream input = file.openRead()) {
            byte[] bytes = new byte[80];
            int length = 0, next;
            while ((next = input.read()) != -1) {
                if (length == bytes.length) throw new IOException("Invalid reward journal.");
                bytes[length++] = (byte) next;
            }
            String receipt = new String(bytes, 0, length, StandardCharsets.US_ASCII);
            if (!receipt.isEmpty()) CoinRewardRecovery.decode(receipt);
            return receipt;
        } catch (FileNotFoundException error) {
            if (file.getBaseFile().exists()) throw error;
            return "";
        }
    }
    @Override public void write(String receipt) throws Exception {
        FileOutputStream output = null;
        try {
            output = file.startWrite();
            output.write(receipt.getBytes(StandardCharsets.US_ASCII));
            output.flush(); output.getFD().sync();
            file.finishWrite(output); output = null;
            if (!receipt.equals(read())) throw new IOException("Could not verify the reward journal.");
        } catch (Exception error) {
            if (output != null) file.failWrite(output);
            throw error;
        }
    }
    @Override public void clear() throws Exception { write(""); }
}
