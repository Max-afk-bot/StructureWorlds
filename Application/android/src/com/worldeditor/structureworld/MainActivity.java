/*
 * =========================================================================================
 * StructureWorld - 3D Minecraft Bedrock World & Structure Exporter
 * 
 * Developer: Manish aka Max
 * Copyright (c) 2026 Manish aka Max. All Rights Reserved.
 * 
 * PROPRIETARY SOURCE CODE NOTICE:
 * This software and its underlying source code, algorithms, logic, architecture, and
 * assets are the exclusive intellectual property of Developer Manish aka Max.
 * 
 * NO CHANGE RIGHTS / NO REDISTRIBUTION / RESTRICTED ACCESS:
 * No individual, entity, or organization is granted permission or rights to copy, modify,
 * alter, reverse-engineer, decompile, redistribute, publish, sublicense, or reuse any part
 * of this codebase or application without explicit, prior written consent from Developer Manish aka Max.
 * Access to this code is private and protected.
 * 
 * If you have any issue, question, or inquiry related to this software, please contact me directly.
 * Developer: Manish aka Max
 * =========================================================================================
 */
package com.worldeditor.structureworld;


import android.app.Activity;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import android.content.ContentValues;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.widget.Toast;
import android.widget.FrameLayout;
import android.content.res.Configuration;

import android.Manifest;
import android.content.pm.PackageManager;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

import java.lang.reflect.Method;
import rikka.shizuku.Shizuku;

@SuppressWarnings("deprecation")
public class MainActivity extends Activity {
    private static final String TAG = "StructureWorld";
    private WebView mWebView;
    private NativeMessageBridge mNativeMessages;
    private BannerAdsController mBannerAds;
    private CoinWallet mCoinWallet;
    private CoinRewardController mCoinRewards;
    private static volatile String sCoinExportIO = "";

    private void notifyCoinStateChanged() {
        if (mWebView == null) return;
        mWebView.post(() -> {
            if (NativeMessageBridge.APP_URL.equals(mWebView.getUrl()))
                mWebView.evaluateJavascript("window.dispatchEvent(new Event('coinstoreupdated'));", null);
        });
    }
    private ValueCallback<Uri[]> mUploadMessage;
    private final static int FILECHOOSER_RESULTCODE = 1001;
    private final static int FOLDER_PICKER_RESULTCODE = 1002;
    private final static int SHIZUKU_PERMISSION_REQUEST_CODE = 2001;

    private volatile boolean mBackPressIntercepted = false;
    private final List<String> mTempWorldFiles = Collections.synchronizedList(new ArrayList<String>());

    private final Shizuku.OnRequestPermissionResultListener mPermissionResultListener =
            new Shizuku.OnRequestPermissionResultListener() {
        @Override
        public void onRequestPermissionResult(int requestCode, int grantResult) {
            final boolean granted = (grantResult == PackageManager.PERMISSION_GRANTED);
            Log.d(TAG, "Shizuku permission result: " + granted);
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (mWebView != null) {
                        mWebView.evaluateJavascript("if (window.onShizukuPermissionResult) window.onShizukuPermissionResult(" + granted + ");", null);
                    }
                }
            });
        }
    };

    private final Shizuku.OnBinderReceivedListener mBinderReceivedListener =
            new Shizuku.OnBinderReceivedListener() {
        @Override
        public void onBinderReceived() {
            Log.d(TAG, "Shizuku binder received sticky event!");
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (mWebView != null) {
                        mWebView.evaluateJavascript("if (window.onShizukuStatusChanged) window.onShizukuStatusChanged();", null);
                    }
                }
            });
        }
    };

    private final Shizuku.OnBinderDeadListener mBinderDeadListener =
            new Shizuku.OnBinderDeadListener() {
        @Override
        public void onBinderDead() {
            Log.d(TAG, "Shizuku binder died event!");
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (mWebView != null) {
                        mWebView.evaluateJavascript("if (window.onShizukuStatusChanged) window.onShizukuStatusChanged();", null);
                    }
                }
            });
        }
    };

    public class AndroidBridge {
        public String getTutorialPlayerBaseUrl() {
            return "https://" + getPackageName() + "/tutorial-player.html";
        }

        public void setOrientation(final String mode) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    Log.d(TAG, "Native orientation requested: " + mode);
                    if ("landscape".equalsIgnoreCase(mode)) {
                        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                    } else if ("portrait".equalsIgnoreCase(mode)) {
                        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
                    } else {
                        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                    }
                    hideSystemUI();
                }
            });
        }

        public void openUrl(final String url) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (url == null || url.trim().isEmpty()) return;
                    try {
                        Log.d(TAG, "Launching external URL: " + url);
                        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                        startActivity(intent);
                    } catch (Exception e) {
                        Log.e(TAG, "Cannot launch external URL: " + url, e);
                    }
                }
            });
        }

        public void openFolderPicker() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        Log.d(TAG, "Launching native ACTION_OPEN_DOCUMENT_TREE directory picker");
                        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
                        startActivityForResult(intent, FOLDER_PICKER_RESULTCODE);
                    } catch (Exception e) {
                        Log.e(TAG, "Failed to launch ACTION_OPEN_DOCUMENT_TREE", e);
                        mWebView.evaluateJavascript("if (window.__onNativeFolderCancelled) window.__onNativeFolderCancelled();", null);
                    }
                }
            });
        }

        public String getTempWorldFileList() {
            synchronized (mTempWorldFiles) {
                JSONArray arr = new JSONArray();
                try {
                    WorldImportBudget budget = new WorldImportBudget();
                    File root = getTempWorldDir().getCanonicalFile();
                    for (String p : mTempWorldFiles) {
                        File file = new File(root, p).getCanonicalFile();
                        if (!file.getPath().startsWith(root.getPath() + File.separator) || !file.isFile()) continue;
                        budget.addFile(file.length());
                        arr.put(p);
                    }
                } catch (IOException e) {
                    JSONObject error = new JSONObject();
                    try { error.put("error", e.getMessage()); } catch (Exception ignored) {}
                    return error.toString();
                }
                return arr.toString();
            }
        }

        public String readTempWorldFileChunk(String relativePath, int offset) throws Exception {
            File root = getTempWorldDir().getCanonicalFile();
            File file = new File(root, relativePath).getCanonicalFile();
            if (!file.getPath().startsWith(root.getPath() + File.separator) || !file.isFile()) {
                throw new IOException("The selected world file is unavailable.");
            }
            long size = file.length();
            if (size > WorldImportBudget.MAX_BYTES || offset < 0 || offset > size) {
                throw new IOException("The selected world file exceeds its read limit.");
            }
            // A multiple of three keeps intermediate Base64 chunks free of padding.
            byte[] bytes = new byte[(int) Math.min(49152, size - offset)];
            try (RandomAccessFile input = new RandomAccessFile(file, "r")) {
                input.seek(offset); input.readFully(bytes);
                if (input.length() != size) throw new IOException("The selected world file changed while reading.");
            }
            JSONObject result = new JSONObject();
            result.put("data", Base64.encodeToString(bytes, Base64.NO_WRAP));
            result.put("size", size); result.put("nextOffset", offset + bytes.length);
            result.put("end", offset + bytes.length == size);
            return result.toString();
        }

        public void cleanupTempWorld() {
            try {
                File tempDir = getTempWorldDir();
                try {
                    if (Shizuku.pingBinder() && Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED) {
                        execShizukuProcess("rm -rf \"" + tempDir.getAbsolutePath() + "\"").waitFor();
                    }
                } catch (Throwable ignored) {}
                deleteRecursive(tempDir);
                synchronized (mTempWorldFiles) {
                    mTempWorldFiles.clear();
                }
                Log.d(TAG, "Cleaned up temp world directory");
            } catch (Exception e) {
                Log.w(TAG, "Cleanup temp world error", e);
            }
        }

        public boolean saveStructureFile(final String fileName, final String base64Data) {
            return saveStructureFile(fileName, base64Data, null);
        }
        public boolean saveStructureFile(final String fileName, final String base64Data, final String coinId) {
            try {
                if (!isStructureFileName(fileName) || base64Data == null || base64Data.trim().isEmpty() || base64Data.length()>24*1024*1024) {
                    return false;
                }
                final byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);

                // 1. Save in App Data directory (permanent internal storage under "structures/")
                File appDataDir = getAppDataStructuresDir();
                if (!appDataDir.exists()) {
                    appDataDir.mkdirs();
                }
                File appDataFile = new File(appDataDir, fileName);
                try (FileOutputStream fos = new FileOutputStream(appDataFile)) {
                    fos.write(bytes);
                    fos.flush();
                    fos.getFD().sync();
                }
                if (coinId != null) mCoinWallet.markSaved(coinId);
                Log.d(TAG, "Saved structure in App Data: " + appDataFile.getAbsolutePath());

                // 2. Save in Public Downloads directory so player can access it from file manager / Minecraft
                boolean downloadSuccess = false;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, "application/octet-stream");
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri != null) {
                        try (OutputStream os = getContentResolver().openOutputStream(uri)) {
                            if (os != null) {
                                os.write(bytes);
                                os.flush();
                                downloadSuccess = true;
                            }
                        }
                    }
                }
                if (!downloadSuccess) {
                    File downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    if (downloadsDir != null) {
                        if (!downloadsDir.exists()) downloadsDir.mkdirs();
                        File downloadFile = new File(downloadsDir, fileName);
                        try (FileOutputStream fos = new FileOutputStream(downloadFile)) {
                            fos.write(bytes);
                            fos.flush();
                            downloadSuccess = true;
                        }
                    }
                }

                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        Toast.makeText(MainActivity.this, "Saved " + fileName + " to Downloads!", Toast.LENGTH_LONG).show();
                    }
                });

                return downloadSuccess;
            } catch (Exception e) {
                Log.e(TAG, "Error saving structure file: " + fileName, e);
                return false;
            }
        }

        public String getExportedStructuresList() {
            try {
                File appDataDir = getAppDataStructuresDir();
                JSONArray arr = new JSONArray();
                if (appDataDir.exists() && appDataDir.isDirectory()) {
                    File[] files = appDataDir.listFiles();
                    if (files != null) {
                        for (File f : files) {
                            if (f.isFile() && f.getName().endsWith(".mcstructure")) {
                                JSONObject obj = new JSONObject();
                                obj.put("fileName", f.getName());
                                obj.put("sizeBytes", f.length());
                                obj.put("lastModified", f.lastModified());
                                arr.put(obj);
                            }
                        }
                    }
                }
                return arr.toString();
            } catch (Exception e) {
                Log.e(TAG, "Error listing exported structures", e);
                return "[]";
            }
        }

        public boolean reDownloadStructure(final String fileName) {
            if (!isStructureFileName(fileName)) return false;
            try {
                File appDataDir = getAppDataStructuresDir();
                File src = new File(appDataDir, fileName);
                if (!src.exists() || !src.isFile()) return false;

                byte[] bytes = new byte[(int) src.length()];
                try (FileInputStream fis = new FileInputStream(src)) {
                    int offset = 0;
                    while (offset < bytes.length) { int count=fis.read(bytes,offset,bytes.length-offset); if (count<0) throw new java.io.EOFException(); offset+=count; }
                }

                boolean success = false;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, "application/octet-stream");
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri != null) {
                        try (OutputStream os = getContentResolver().openOutputStream(uri)) {
                            if (os != null) {
                                os.write(bytes);
                                os.flush();
                                success = true;
                            }
                        }
                    }
                }
                if (!success) {
                    File downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    if (downloadsDir != null) {
                        if (!downloadsDir.exists()) downloadsDir.mkdirs();
                        File downloadFile = new File(downloadsDir, fileName);
                        try (FileOutputStream fos = new FileOutputStream(downloadFile)) {
                            fos.write(bytes);
                            fos.flush();
                            success = true;
                        }
                    }
                }

                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        Toast.makeText(MainActivity.this, "Downloaded " + fileName + " to Downloads folder!", Toast.LENGTH_LONG).show();
                    }
                });

                return success;
            } catch (Exception e) {
                Log.e(TAG, "Error re-downloading structure: " + fileName, e);
                return false;
            }
        }

        public String getStructureFileBase64(String fileName) {
            if (!isStructureFileName(fileName)) return null;
            try {
                File appDataDir = getAppDataStructuresDir();
                File file = new File(appDataDir, fileName);
                if (!file.exists() || !file.isFile()) return null;
                byte[] bytes = new byte[(int) file.length()];
                try (FileInputStream fis = new FileInputStream(file)) {
                    int offset = 0;
                    while (offset < bytes.length) { int count=fis.read(bytes,offset,bytes.length-offset); if (count<0) throw new java.io.EOFException(); offset+=count; }
                }
                return Base64.encodeToString(bytes, Base64.NO_WRAP);
            } catch (Exception e) {
                Log.e(TAG, "Error reading structure file base64: " + fileName, e);
                return null;
            }
        }

        public boolean deleteStructureFile(String fileName) {
            if (!isStructureFileName(fileName)) return false;
            try {
                File appDataDir = getAppDataStructuresDir();
                File file = new File(appDataDir, fileName);
                if (file.exists() && file.isFile()) {
                    return file.delete();
                }
                return false;
            } catch (Exception e) {
                Log.e(TAG, "Error deleting structure file: " + fileName, e);
                return false;
            }
        }

        public String getShizukuStatus() {
            JSONObject status = new JSONObject();
            try {
                boolean isInstalled = false;
                try {
                    getPackageManager().getPackageInfo("moe.shizuku.privileged.api", 0);
                    isInstalled = true;
                } catch (Exception ignored) {}

                boolean isRunning = false;
                boolean isAuthorized = false;

                try {
                    isRunning = Shizuku.pingBinder();
                    if (isRunning) {
                        isInstalled = true;
                        isAuthorized = (Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED);
                    }
                } catch (Throwable t) {
                    Log.w(TAG, "Shizuku ping check error: " + t.getMessage());
                }

                status.put("installed", isInstalled);
                status.put("running", isRunning);
                status.put("authorized", isAuthorized);
            } catch (Exception e) {
                Log.e(TAG, "Error in getShizukuStatus", e);
            }
            return status.toString();
        }

        public boolean isShizukuRunning() {
            try {
                return Shizuku.pingBinder();
            } catch (Throwable t) {
                return false;
            }
        }

        public boolean isShizukuAvailable() {
            return isShizukuRunning();
        }

        public boolean isShizukuAuthorized() {
            try {
                return Shizuku.pingBinder() && (Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED);
            } catch (Throwable t) {
                return false;
            }
        }

        public boolean requestShizukuPermission() {
            try {
                if (!Shizuku.pingBinder()) {
                    Intent intent = getPackageManager().getLaunchIntentForPackage("moe.shizuku.privileged.api");
                    if (intent != null) {
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(intent);
                    }
                    return false;
                }

                if (Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED) {
                    return true;
                }

                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        try {
                            Shizuku.requestPermission(SHIZUKU_PERMISSION_REQUEST_CODE);
                        } catch (Throwable t) {
                            Log.e(TAG, "Failed requesting Shizuku permission", t);
                        }
                    }
                });
                return true;
            } catch (Throwable e) {
                Log.e(TAG, "requestShizukuPermission error", e);
                return false;
            }
        }

        public void openShizukuApp() {
            try {
                Intent intent = getPackageManager().getLaunchIntentForPackage("moe.shizuku.privileged.api");
                if (intent != null) {
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                } else {
                    Intent playStoreIntent = new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=moe.shizuku.privileged.api"));
                    playStoreIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(playStoreIntent);
                }
            } catch (Exception e) {
                Log.e(TAG, "Cannot launch Shizuku app", e);
            }
        }

        public String syncDetectedWorldsWithShizuku() {
            return syncShizukuWorlds();
        }

        public String syncShizukuWorlds() {
            JSONObject response = new JSONObject();
            JSONArray arr = new JSONArray();
            try {
                if (!Shizuku.pingBinder()) {
                    response.put("success", false);
                    response.put("error", "SHIZUKU_NOT_RUNNING");
                    response.put("message", "Shizuku service is not running. Please start Shizuku first.");
                    response.put("worlds", arr);
                    return response.toString();
                }

                if (Shizuku.checkSelfPermission() != PackageManager.PERMISSION_GRANTED) {
                    response.put("success", false);
                    response.put("error", "NOT_AUTHORIZED");
                    response.put("message", "Shizuku access not granted. Please authorize StructureWorld in Shizuku.");
                    response.put("worlds", arr);
                    return response.toString();
                }

                String targetPath = "/storage/emulated/0/Android/data/com.mojang.minecraftpe/files/games/com.mojang/minecraftWorlds";
                List<String> folders = new ArrayList<>();

                try {
                    Process p = execShizukuProcess("ls -1 \"" + targetPath + "\" 2>/dev/null");
                    try (BufferedReader reader = new BufferedReader(new InputStreamReader(p.getInputStream()))) {
                        String line;
                        while ((line = reader.readLine()) != null) {
                            line = line.trim();
                            if (!line.isEmpty() && !line.equals(".") && !line.equals("..")) {
                                folders.add(line);
                            }
                        }
                    }
                    p.waitFor();
                } catch (Throwable e) {
                    Log.e(TAG, "Shizuku ls failed: " + e.getMessage());
                }

                if (folders.isEmpty()) {
                    String altPath = "/sdcard/games/com.mojang/minecraftWorlds";
                    try {
                        Process pAlt = execShizukuProcess("ls -1 \"" + altPath + "\" 2>/dev/null");
                        try (BufferedReader reader = new BufferedReader(new InputStreamReader(pAlt.getInputStream()))) {
                            String line;
                            while ((line = reader.readLine()) != null) {
                                line = line.trim();
                                if (!line.isEmpty() && !line.equals(".") && !line.equals("..")) {
                                    folders.add(line);
                                }
                            }
                        }
                        pAlt.waitFor();
                        if (!folders.isEmpty()) {
                            targetPath = altPath;
                        }
                    } catch (Throwable ignored) {}
                }

                for (String folder : folders) {
                    if (!WorldPaths.validFolderName(folder)) continue;
                    String fullPath = targetPath + "/" + folder;
                    String worldName = folder;

                    try {
                        Process pName = execShizukuProcess("cat \"" + fullPath + "/levelname.txt\" 2>/dev/null");
                        try (BufferedReader reader = new BufferedReader(new InputStreamReader(pName.getInputStream()))) {
                            String nameLine = reader.readLine();
                            if (nameLine != null && !nameLine.trim().isEmpty()) {
                                worldName = nameLine.trim();
                            }
                        }
                        pName.waitFor();
                    } catch (Exception ignored) {}

                    JSONObject obj = new JSONObject();
                    obj.put("id", "shizuku_" + folder);
                    obj.put("folderName", folder);
                    obj.put("name", worldName);
                    obj.put("worldName", worldName);
                    obj.put("path", fullPath);
                    obj.put("source", "shizuku");
                    obj.put("lastModified", System.currentTimeMillis());

                    // Read icon via base64 in Shizuku
                    try {
                        Process pIcon = execShizukuProcess("base64 \"" + fullPath + "/world_icon.jpeg\" 2>/dev/null");
                        StringBuilder sb = new StringBuilder();
                        try (BufferedReader reader = new BufferedReader(new InputStreamReader(pIcon.getInputStream()))) {
                            String l;
                            while ((l = reader.readLine()) != null) {
                                sb.append(l.trim());
                            }
                        }
                        pIcon.waitFor();
                        if (sb.length() > 0) {
                            obj.put("iconUrl", "data:image/jpeg;base64," + sb.toString());
                        }
                    } catch (Exception ignored) {}

                    arr.put(obj);
                }

                response.put("success", true);
                response.put("error", null);
                response.put("count", arr.length());
                response.put("worlds", arr);
                return response.toString();
            } catch (Throwable e) {
                Log.e(TAG, "Fatal error in syncShizukuWorlds: " + e.getMessage(), e);
                try {
                    response.put("success", false);
                    response.put("error", e.getMessage());
                    response.put("worlds", arr);
                } catch (Exception ignored) {}
                return response.toString();
            }
        }

        public boolean prepareShizukuWorld(String worldPath) {
            if (!WorldPaths.allowedWorldPath(worldPath)) return false;
            try {
                if (!Shizuku.pingBinder() || Shizuku.checkSelfPermission() != PackageManager.PERMISSION_GRANTED) {
                    return false;
                }
                File tempDir = getTempWorldDir();
                try {
                    execShizukuProcess("rm -rf \"" + tempDir.getAbsolutePath() + "\"").waitFor();
                } catch (Throwable ignored) {}
                deleteRecursive(tempDir);
                tempDir.mkdirs();

                String cmd = "cp -r \"" + worldPath + "/.\" \"" + tempDir.getAbsolutePath() + "/\" && chmod -R 777 \"" + tempDir.getAbsolutePath() + "\"";
                Process p = execShizukuProcess(cmd);
                if (p.waitFor()!=0) return false;

                synchronized (mTempWorldFiles) {
                    mTempWorldFiles.clear();
                    populateTempFiles(tempDir, "");
                    Log.d(TAG, "Prepared Shizuku world in temp: " + mTempWorldFiles.size() + " files");
                    return mTempWorldFiles.size() > 0;
                }
            } catch (Throwable e) {
                Log.e(TAG, "Error in prepareShizukuWorld", e);
                return false;
            }
        }

        private Process execShizukuProcess(String cmd) throws Exception {
            Method m = Shizuku.class.getDeclaredMethod("newProcess", String[].class, String[].class, String.class);
            m.setAccessible(true);
            return (Process) m.invoke(null, new String[]{"sh", "-c", cmd}, null, null);
        }

        public boolean saveStructureToDownloads(final String fileName, final String base64Data) {
            return saveStructureFile(fileName, base64Data);
        }

        public void setBackPressIntercepted(boolean intercepted) {
            mBackPressIntercepted = intercepted;
        }
    }

    private boolean isStructureFileName(String name) {
        return name != null && name.matches("[A-Za-z0-9_-]{1,128}\\.mcstructure");
    }

    private void populateTempFiles(File dir, String relPrefix) {
        if (dir == null || !dir.exists()) return;
        File[] files = dir.listFiles();
        if (files == null) return;
        for (File f : files) {
            String name = f.getName();
            String relPath = relPrefix.isEmpty() ? name : relPrefix + "/" + name;
            if (f.isDirectory()) {
                populateTempFiles(f, relPath);
            } else {
                mTempWorldFiles.add(relPath);
            }
        }
    }

    private File getAppDataStructuresDir() {
        File dir = getExternalFilesDir(null);
        if (dir == null) dir = getFilesDir();
        return new File(dir, "structures");
    }

    private File getTempWorldDir() {
        File extCache = getExternalCacheDir();
        if (extCache != null) {
            return new File(extCache, "imported_temp_world");
        }
        return new File(getCacheDir(), "imported_temp_world");
    }

    private void deleteRecursive(File f) {
        if (f == null || !f.exists()) return;
        if (f.isDirectory()) {
            File[] children = f.listFiles();
            if (children != null) {
                for (File c : children) deleteRecursive(c);
            }
        }
        f.delete();
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Register official Shizuku IPC listeners
        try {
            Shizuku.addRequestPermissionResultListener(mPermissionResultListener);
            Shizuku.addBinderReceivedListenerSticky(mBinderReceivedListener);
            Shizuku.addBinderDeadListener(mBinderDeadListener);
        } catch (Throwable t) {
            Log.w(TAG, "Shizuku listener registration warning: " + t.getMessage());
        }

        // Immersive Fullscreen Window Flags & Display Cutout Short Edges
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            getWindow().setDecorFitsSystemWindows(false);
        } else {
            int flagFullscreen = WindowManager.LayoutParams.FLAG_FULLSCREEN;
            getWindow().setFlags(flagFullscreen, flagFullscreen);
        }

        checkAndRequestPermissions();

        mWebView = new WebView(this);
        FrameLayout root = new FrameLayout(this);
        root.addView(mWebView, new FrameLayout.LayoutParams(-1, -1));
        mBannerAds = new BannerAdsController(this, root, mWebView);
        try { mCoinWallet = new CoinWallet(new CoinPreferences(this)); }
        catch (Exception error) { Log.w(TAG, "Coin storage unavailable", error); }
        mCoinRewards = new CoinRewardController(this, mCoinWallet, mBannerAds.consent(),
            this::notifyCoinStateChanged, active -> mBannerAds.setRewardAdShowing(active));
        setContentView(root);

        setupWebView();
        hideSystemUI();

        // Load offline embedded web engine
        mWebView.loadUrl(NativeMessageBridge.APP_URL);
    }

    private void checkAndRequestPermissions() {
        // Only Android 8/9 need a storage grant for saving to public Downloads.
        if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.P &&
                checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, 101);
        }
    }

    private void setupWebView() {
        WebSettings settings = mWebView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setAllowFileAccessFromFileURLs(true);
        settings.setAllowUniversalAccessFromFileURLs(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportZoom(false);

        mWebView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);

        settings.setUserAgentString(settings.getUserAgentString() + " StructureWorldNative/1");
        final AndroidBridge operations = new AndroidBridge();
        mNativeMessages = new NativeMessageBridge(mWebView, new NativeMessageBridge.Commands() {
            @Override public Object invoke(String method, JSONArray args) throws Exception {
                boolean accessCommand = method.equals("getAdPrivacyStatus") || method.equals("chooseAdAgeGroup")
                    || method.equals("showAdPrivacyOptions") || method.equals("setOrientation")
                    || method.equals("setBackPressIntercepted") || method.equals("openUrl")
                    || method.equals("getTutorialPlayerBaseUrl") || method.equals("getCoinStatus")
                    || method.equals("setCoinStoreOpen") || method.equals("setBannerPlacements");
                if (!accessCommand && !mBannerAds.consent().ageEligible())
                    throw new IllegalStateException("StructureWorld requires age 13 or above.");
                switch (method) {
                    case "getCoinStatus": {
                        JSONObject data = new JSONObject(mCoinRewards.status());
                        data.put("exportSaving", !sCoinExportIO.isEmpty());
                        return data.toString();
                    }
                    case "setCoinStoreOpen": {
                        final boolean open = args.getBoolean(0);
                        runOnUiThread(() -> mCoinRewards.setStoreOpen(open)); return null;
                    }
                    case "showCoinReward": mCoinRewards.requestShow(args.getString(0)); return null;
                    case "claimFreeCoins": {
                        if (mCoinWallet == null) throw new IllegalStateException("Coin storage is unavailable.");
                        mCoinWallet.claimFreeCoins(); notifyCoinStateChanged(); return null;
                    }
                    case "beginCoinExport": {
                        if (mCoinWallet == null) throw new IllegalStateException("Coin storage is unavailable.");
                        mCoinWallet.beginExport(args.getString(0)); notifyCoinStateChanged(); return null;
                    }
                    case "finishCoinExport": {
                        if (mCoinWallet == null) throw new IllegalStateException("Coin storage is unavailable.");
                        String id = args.getString(0);
                        if (id.equals(sCoinExportIO)) throw new IllegalStateException("The export save is still finishing.");
                        mCoinWallet.finishExport(id, args.getBoolean(1)); notifyCoinStateChanged(); return null;
                    }
                    case "beginExportBanner":
                    case "showExportBanner":
                    case "cancelExportBanner": {
                        final String operation = method;
                        final String token = args.getString(0);
                        if (!token.matches("[A-Za-z0-9_-]{1,64}")) throw new IllegalArgumentException("Invalid export session.");
                        runOnUiThread(() -> {
                            if (mBannerAds == null) return;
                            try {
                                if (operation.equals("beginExportBanner")) mBannerAds.begin(token);
                                else if (operation.equals("showExportBanner")) mBannerAds.succeed(token);
                                else mBannerAds.cancel(token);
                            } catch (RuntimeException error) {
                                Log.w(TAG, "Optional banner unavailable", error);
                                mBannerAds.cancelAll();
                            }
                        });
                        return null;
                    }
                    case "setBannerPlacements": {
                        final String layout = args.getString(0);
                        if (layout.length() > 4096) throw new IllegalArgumentException("Invalid banner layout.");
                        runOnUiThread(() -> {
                            try { mBannerAds.setPlacements(layout); }
                            catch (Exception error) { mBannerAds.cancelAll(); Log.w(TAG, "Invalid optional banner layout", error); }
                        });
                        return null;
                    }
                    case "getAdPrivacyStatus": return mBannerAds.consent().status();
                    case "chooseAdAgeGroup": runOnUiThread(() -> mBannerAds.consent().chooseAgeGroup()); return null;
                    case "showAdPrivacyOptions": runOnUiThread(() -> mBannerAds.consent().showPrivacyOptions()); return null;
                    case "getTutorialPlayerBaseUrl": return operations.getTutorialPlayerBaseUrl();
                    case "setOrientation": operations.setOrientation(args.getString(0)); return null;
                    case "openUrl": operations.openUrl(args.getString(0)); return null;
                    case "openFolderPicker": operations.openFolderPicker(); return null;
                    case "getTempWorldFileList": return operations.getTempWorldFileList();
                    case "readTempWorldFileChunk": return operations.readTempWorldFileChunk(args.getString(0), args.getInt(1));
                    case "cleanupTempWorld": operations.cleanupTempWorld(); return null;
                    case "saveStructureFile":
                    case "saveStructureToDownloads": {
                        String id = args.getString(2);
                        if (mCoinWallet == null || !id.equals(mCoinWallet.state().pending))
                            throw new IllegalStateException("A 5-coin export reservation is required.");
                        sCoinExportIO = id;
                        try { return operations.saveStructureFile(args.getString(0), args.getString(1), id); }
                        finally { sCoinExportIO = ""; notifyCoinStateChanged(); }
                    }
                    case "getExportedStructuresList": return operations.getExportedStructuresList();
                    case "reDownloadStructure": return operations.reDownloadStructure(args.getString(0));
                    case "getStructureFileBase64": return operations.getStructureFileBase64(args.getString(0));
                    case "deleteStructureFile": return operations.deleteStructureFile(args.getString(0));
                    case "getShizukuStatus": return operations.getShizukuStatus();
                    case "isShizukuRunning":
                    case "isShizukuAvailable": return operations.isShizukuRunning();
                    case "isShizukuAuthorized": return operations.isShizukuAuthorized();
                    case "requestShizukuPermission": return operations.requestShizukuPermission();
                    case "openShizukuApp": operations.openShizukuApp(); return null;
                    case "syncDetectedWorldsWithShizuku":
                    case "syncShizukuWorlds": return operations.syncShizukuWorlds();
                    case "prepareShizukuWorld": return operations.prepareShizukuWorld(args.getString(0));
                    case "setBackPressIntercepted": operations.setBackPressIntercepted(args.getBoolean(0)); return null;
                    default: throw new IllegalArgumentException("Unsupported Android operation.");
                }
            }
        });

        mWebView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                mNativeMessages.disconnect();
                if (mBannerAds != null) mBannerAds.cancelAll();
                if (mCoinRewards != null) mCoinRewards.setStoreOpen(false);
                if (!NativeMessageBridge.APP_URL.equals(url)) {
                    view.stopLoading(); view.loadUrl(NativeMessageBridge.APP_URL);
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (NativeMessageBridge.APP_URL.equals(url) && NativeMessageBridge.APP_URL.equals(view.getUrl())) {
                    mNativeMessages.connect();
                    mBannerAds.consent().onMainDocumentReady();
                }
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                boolean denied = request.isForMainFrame() && !NativeMessageBridge.APP_URL.equals(url);
                // No child frame may load the privileged local app document.
                denied |= !request.isForMainFrame() && "file".equals(request.getUrl().getScheme()) &&
                        request.getUrl().getPath() != null && request.getUrl().getPath().endsWith(".html");
                if (denied) return new WebResourceResponse("text/plain", "UTF-8", new java.io.ByteArrayInputStream(new byte[0]));
                return TutorialPlayer.intercept(getAssets(), getPackageName(), request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!request.isForMainFrame()) return "file".equals(uri.getScheme()) || "content".equals(uri.getScheme());
                if (NativeMessageBridge.APP_URL.equals(uri.toString())) return false;
                if ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
                    catch (Exception e) { Log.e(TAG, "Cannot launch external URL", e); }
                }
                return true;
            }
        });

        mWebView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage cm) {
                Log.d(TAG, "[" + cm.messageLevel() + "] " + cm.message() + " -- From line "
                        + cm.lineNumber() + " of " + cm.sourceId());
                return true;
            }

            @Override
            public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> filePathCallback,
                                             FileChooserParams fileChooserParams) {
                if (mUploadMessage != null) {
                    mUploadMessage.onReceiveValue(null);
                    mUploadMessage = null;
                }
                mUploadMessage = filePathCallback;

                Intent intent = null;
                try {
                    intent = fileChooserParams.createIntent();
                } catch (Exception e) {
                    Log.w(TAG, "createIntent failed, falling back to standard intent", e);
                }
                if (intent == null) {
                    intent = new Intent(Intent.ACTION_GET_CONTENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("*/*");
                }
                if (fileChooserParams != null && fileChooserParams.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) {
                    intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                }
                try {
                    startActivityForResult(intent, FILECHOOSER_RESULTCODE);
                } catch (Exception e) {
                    Log.e(TAG, "Unable to open file chooser", e);
                    if (mUploadMessage != null) {
                        mUploadMessage.onReceiveValue(null);
                        mUploadMessage = null;
                    }
                    return false;
                }
                return true;
            }
        });
    }

    private void processSelectedFolder(final Uri treeUri) {
        try {
            Log.d(TAG, "Processing selected folder tree: " + treeUri);
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    mWebView.evaluateJavascript("if (window.__onNativeFolderLoading) window.__onNativeFolderLoading('Scanning world directory...');", null);
                }
            });

            File tempDir = getTempWorldDir();
            deleteRecursive(tempDir);
            tempDir.mkdirs();

            String rootDocId = DocumentsContract.getTreeDocumentId(treeUri);
            String folderName = "Imported World";

            // Query root display name
            Uri rootDocUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, rootDocId);
            Cursor docCursor = null;
            try {
                docCursor = getContentResolver().query(rootDocUri, new String[]{ DocumentsContract.Document.COLUMN_DISPLAY_NAME }, null, null, null);
                if (docCursor != null && docCursor.moveToFirst()) {
                    int nameIdx = docCursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
                    if (nameIdx >= 0) {
                        String name = docCursor.getString(nameIdx);
                        if (name != null && !name.trim().isEmpty()) {
                            folderName = name.trim();
                        }
                    }
                }
            } catch (Exception e) {
                Log.w(TAG, "Could not resolve root folder name, using default", e);
            } finally {
                if (docCursor != null) docCursor.close();
            }

            final List<String> copiedPaths = new ArrayList<>();
            copyTreeRecursive(treeUri, rootDocId, tempDir, copiedPaths, "", new WorldImportBudget());

            synchronized (mTempWorldFiles) {
                mTempWorldFiles.clear();
                mTempWorldFiles.addAll(copiedPaths);
            }

            Log.d(TAG, "Folder copied successfully: " + folderName + " (" + copiedPaths.size() + " files)");

            final String safeFolderName = JSONObject.quote(folderName);
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    mWebView.evaluateJavascript("if (window.__onNativeWorldFolderReady) window.__onNativeWorldFolderReady(" + safeFolderName + ");", null);
                }
            });

        } catch (final Exception e) {
            Log.e(TAG, "Error processing selected folder tree", e);
            deleteRecursive(getTempWorldDir());
            synchronized (mTempWorldFiles) { mTempWorldFiles.clear(); }
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    String msg = JSONObject.quote(e.getMessage() != null ? e.getMessage() : "Unknown error");
                    mWebView.evaluateJavascript("if (window.__onNativeFolderError) window.__onNativeFolderError(" + msg + ");", null);
                }
            });
        }
    }

    private void copyTreeRecursive(Uri treeUri, String parentDocId, File targetDir, List<String> copiedRelativePaths, String currentPath, WorldImportBudget budget) throws WorldImportBudget.LimitExceededException {
        Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentDocId);
        String[] projection = new String[] {
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE
        };
        Cursor cursor = null;
        try {
            cursor = getContentResolver().query(childrenUri, projection, null, null, null);
            if (cursor != null) {
                int idCol = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID);
                int nameCol = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
                int mimeCol = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE);
                while (cursor.moveToNext()) {
                    String docId = cursor.getString(idCol);
                    String name = cursor.getString(nameCol);
                    String mime = cursor.getString(mimeCol);
                    if (name == null || name.isEmpty() || name.equals(".") || name.equals("..") || name.contains("/") || name.contains("\\")) continue;
                    String relPath = currentPath.isEmpty() ? name : currentPath + "/" + name;

                    if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                        File subDir = new File(targetDir, name);
                        if (!subDir.exists()) subDir.mkdirs();
                        copyTreeRecursive(treeUri, docId, subDir, copiedRelativePaths, relPath, budget);
                    } else {
                        File destFile = new File(targetDir, name);
                        File parentFile = destFile.getParentFile();
                        if (parentFile != null && !parentFile.exists()) {
                            parentFile.mkdirs();
                        }
                        Uri fileDocUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId);
                        try (InputStream in = getContentResolver().openInputStream(fileDocUri);
                             OutputStream out = new FileOutputStream(destFile)) {
                            budget.copy(in, out);
                            copiedRelativePaths.add(relPath);
                        } catch (WorldImportBudget.LimitExceededException e) {
                            throw e;
                        } catch (Exception e) {
                            destFile.delete();
                            Log.e(TAG, "Failed to copy file: " + relPath, e);
                        }
                    }
                }
            }
        } catch (WorldImportBudget.LimitExceededException e) {
            throw e;
        } catch (Exception e) {
            Log.e(TAG, "Failed querying tree children: " + parentDocId, e);
        } finally {
            if (cursor != null) cursor.close();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILECHOOSER_RESULTCODE) {
            if (mUploadMessage == null) return;
            Uri[] results = null;
            if (resultCode == Activity.RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int count = data.getClipData().getItemCount();
                    results = new Uri[count];
                    for (int i = 0; i < count; i++) {
                        results[i] = data.getClipData().getItemAt(i).getUri();
                    }
                } else if (data.getData() != null) {
                    results = new Uri[]{ data.getData() };
                }
            }
            mUploadMessage.onReceiveValue(results);
            mUploadMessage = null;
        } else if (requestCode == FOLDER_PICKER_RESULTCODE) {
            if (resultCode == Activity.RESULT_OK && data != null && data.getData() != null) {
                final Uri treeUri = data.getData();
                new Thread(new Runnable() {
                    @Override
                    public void run() {
                        processSelectedFolder(treeUri);
                    }
                }).start();
            } else {
                Log.d(TAG, "Directory picker cancelled by user");
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        mWebView.evaluateJavascript("if (window.__onNativeFolderCancelled) window.__onNativeFolderCancelled();", null);
                    }
                });
            }
        } else {
            super.onActivityResult(requestCode, resultCode, data);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            hideSystemUI();
        }
    }

    private void hideSystemUI() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            android.view.WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.hide(android.view.WindowInsets.Type.statusBars() | android.view.WindowInsets.Type.navigationBars());
                controller.setSystemBarsBehavior(android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            View decorView = getWindow().getDecorView();
            decorView.setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_FULLSCREEN);
        }
    }

    @Override
    public void onBackPressed() {
        if (mBackPressIntercepted && mWebView != null) {
            mWebView.evaluateJavascript("if (window.handleAndroidBackPress) { window.handleAndroidBackPress(); }", null);
            return;
        }
        if (mWebView != null && mWebView.canGoBack()) {
            mWebView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (mBannerAds != null) mBannerAds.setForeground(true);
        if (mCoinRewards != null) mCoinRewards.setForeground(true);
    }

    @Override
    protected void onPause() {
        if (mCoinRewards != null) mCoinRewards.setForeground(false);
        if (mBannerAds != null) mBannerAds.setForeground(false);
        super.onPause();
    }

    @Override
    public void onConfigurationChanged(Configuration configuration) {
        super.onConfigurationChanged(configuration);
        if (mBannerAds != null) mBannerAds.onConfigurationChanged();
    }

    @Override
    protected void onDestroy() {
        if (mCoinRewards != null) mCoinRewards.close();
        if (mBannerAds != null) mBannerAds.close();
        if (mNativeMessages != null) mNativeMessages.close();
        try {
            Shizuku.removeRequestPermissionResultListener(mPermissionResultListener);
            Shizuku.removeBinderReceivedListener(mBinderReceivedListener);
            Shizuku.removeBinderDeadListener(mBinderDeadListener);
        } catch (Throwable ignored) {}
        super.onDestroy();
    }
}

