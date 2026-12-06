package com.worldeditor.structureworld;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONObject;

final class CoinPreferences implements CoinWallet.Storage {
    private static final Object LOCK = new Object();
    private final SharedPreferences preferences;
    @Override public Object lock() { return LOCK; }
    CoinPreferences(Context context) { preferences = context.getSharedPreferences("coin_wallet", Context.MODE_PRIVATE); }
    @Override public CoinWallet.State read() throws Exception {
        String raw = preferences.getString("state", null);
        if (raw == null) return null;
        JSONObject data = new JSONObject(raw);
        if (data.getInt("version") != 1) throw new IllegalStateException("Unsupported coin wallet version.");
        return new CoinWallet.State(data.getInt("balance"), data.getString("reward"),
            data.getString("pending"), data.getString("finished"), data.getBoolean("saved"));
    }
    @Override public boolean write(CoinWallet.State state) throws Exception {
        JSONObject data = new JSONObject();
        data.put("version", 1); data.put("balance", state.balance); data.put("reward", state.reward);
        data.put("pending", state.pending); data.put("finished", state.finished); data.put("saved", state.saved);
        String previous = preferences.getString("state", null);
        if (preferences.edit().putString("state", data.toString()).commit()) return true;
        // A failed commit can still update SharedPreferences' memory cache; restore it before retry.
        SharedPreferences.Editor rollback = preferences.edit();
        if (previous == null) rollback.remove("state"); else rollback.putString("state", previous);
        rollback.commit();
        return false;
    }
}
