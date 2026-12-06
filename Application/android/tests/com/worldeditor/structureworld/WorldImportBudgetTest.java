package com.worldeditor.structureworld;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.util.Arrays;

public final class WorldImportBudgetTest {
    interface Operation { void run() throws Exception; }
    static void limited(Operation operation) throws Exception {
        try { operation.run(); } catch (WorldImportBudget.LimitExceededException expected) { return; }
        throw new AssertionError("Import exceeded its budget without being rejected");
    }
    public static void main(String[] args) throws Exception {
        final WorldImportBudget bytes = new WorldImportBudget();
        bytes.addFile(WorldImportBudget.MAX_BYTES);
        limited(new Operation() { public void run() throws Exception { bytes.addFile(1); } });
        final WorldImportBudget count = new WorldImportBudget();
        for (int i=0;i<WorldImportBudget.MAX_FILES;i++) count.addFile(0);
        limited(new Operation() { public void run() throws Exception { count.addFile(0); } });
        limited(new Operation() { public void run() throws Exception { new WorldImportBudget().addFile(-1); } });
        byte[] input = {1,2,3,4};
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        new WorldImportBudget().copy(new ByteArrayInputStream(input),output);
        if (!Arrays.equals(input,output.toByteArray())) throw new AssertionError("Copied bytes changed");
        final WorldImportBudget almostFull = new WorldImportBudget();
        almostFull.addFile(WorldImportBudget.MAX_BYTES-2);
        final ByteArrayOutputStream blocked = new ByteArrayOutputStream();
        limited(new Operation() { public void run() throws Exception { almostFull.copy(new ByteArrayInputStream(new byte[3]),blocked); } });
        if (blocked.size()!=0) throw new AssertionError("Oversized input was written before checking its budget");
        System.out.println("Native import budget: exact limits, file counts and bounded copying passed.");
    }
}
