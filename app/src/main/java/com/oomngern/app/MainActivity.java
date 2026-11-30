package com.oomngern.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.ClipData;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.nio.charset.StandardCharsets;

public class MainActivity extends Activity {
    private static final int REQ_FILE = 11, REQ_EXPORT = 12, REQ_IMPORT = 13;
    private static WeakReference<MainActivity> current = new WeakReference<>(null);

    private WebView web;
    private boolean waitingInstallPermission = false;
    private ValueCallback<Uri[]> fileCallback;
    private String pendingExport;

    /** Called by the widget / notification receivers so an open app shows the new numbers. */
    public static void refreshIfOpen() {
        MainActivity a = current.get();
        if (a != null) a.runOnUiThread(() -> a.js("window.onNativeResume", ""));
    }

    // ------------------------------------------------------------------ in-app update
    private final Updater.Listener updateListener = new Updater.Listener() {
        @Override
        public void onResult(JSONObject info) {
            js("window.onUpdateInfo", info.toString());
        }

        @Override
        public void onProgress(int percent) {
            js("window.onUpdateProgress", String.valueOf(percent));
        }

        @Override
        public void onDownloaded() {
            startInstall();
        }

        @Override
        public void onError(String message) {
            js("window.onUpdateError", JSONObject.quote(message));
        }
    };

    private void js(String fn, String arg) {
        if (web != null) web.evaluateJavascript(fn + " && " + fn + "(" + arg + ")", null);
    }

    private void startInstall() {
        if (!Updater.hasDownloadedApk(this)) return;
        if (!Updater.canInstall(this)) {
            // Android 8+: the user must allow this app to install updates (asked only once)
            waitingInstallPermission = true;
            js("window.onUpdateStage", "'permission'");
            try {
                startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
            } catch (Exception e) {
                waitingInstallPermission = false;
                js("window.onUpdateError", JSONObject.quote("เปิดหน้าตั้งค่าไม่ได้"));
            }
            return;
        }
        js("window.onUpdateStage", "'installing'");
        try {
            Updater.install(this);
        } catch (Exception e) {
            js("window.onUpdateError", JSONObject.quote("เปิดตัวติดตั้งไม่ได้"));
        }
    }

    // ------------------------------------------------------------------ lifecycle
    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        current = new WeakReference<>(this);
        boolean dark = isSystemDarkMode();

        web = new WebView(this);
        applyBars(dark ? "#0E131B" : "#F3F5FA", dark);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setTextZoom(100);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                try {
                    startActivityForResult(params.createIntent(), REQ_FILE);
                } catch (Exception e) {
                    fileCallback = null;
                    return false;
                }
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(), "Android");
        web.loadUrl("file:///android_asset/index.html");
        setContentView(web);

        Reminders.ensureChannel(this);
        Reminders.scheduleAll(this);
        WidgetProvider.updateAll(this);

        // remove an old downloaded update file (already installed)
        File old = Updater.apkFile(this);
        if (old.exists() && System.currentTimeMillis() - old.lastModified() > 6L * 3600 * 1000) {
            //noinspection ResultOfMethodCallIgnored
            old.delete();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        current = new WeakReference<>(this);
        js("window.onNativeResume", "");
        if (waitingInstallPermission) {
            waitingInstallPermission = false;
            if (Updater.canInstall(this)) startInstall();
            else js("window.onUpdateStage", "'denied'");
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        js("window.onNativePause", "");
        WidgetProvider.updateAll(this);
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        js("window.onNativeResume", ""); // dark mode may have changed
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.onNativeBack ? window.onNativeBack() : false", value -> {
            if (!"true".equals(value)) MainActivity.super.onBackPressed();
        });
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        Reminders.scheduleAll(this);
        js("window.onNativeResume", "");
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == REQ_FILE) {
            if (fileCallback != null) fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data));
            fileCallback = null;
        } else if (req == REQ_EXPORT) {
            boolean ok = false;
            if (res == RESULT_OK && data != null && data.getData() != null && pendingExport != null) {
                try (OutputStream os = getContentResolver().openOutputStream(data.getData(), "w")) {
                    if (os != null) {
                        os.write(pendingExport.getBytes(StandardCharsets.UTF_8));
                        ok = true;
                    }
                } catch (Exception ignored) {
                }
            }
            pendingExport = null;
            js("window.onExportDone", ok ? "true" : "false");
        } else if (req == REQ_IMPORT) {
            if (res == RESULT_OK && data != null && data.getData() != null) {
                try (InputStream in = getContentResolver().openInputStream(data.getData())) {
                    if (in == null) throw new Exception("no stream");
                    ByteArrayOutputStream bo = new ByteArrayOutputStream();
                    byte[] b = new byte[8192];
                    int n;
                    while ((n = in.read(b)) != -1) bo.write(b, 0, n);
                    js("window.onImportData", JSONObject.quote(bo.toString("UTF-8")));
                } catch (Exception e) {
                    js("window.onImportData", "''");
                }
            }
        }
    }

    // ------------------------------------------------------------------ helpers
    private boolean isSystemDarkMode() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    private void applyBars(String color, boolean dark) {
        Window w = getWindow();
        int c = Color.parseColor(color);
        w.setStatusBarColor(c);
        w.setNavigationBarColor(dark ? Color.parseColor("#18202B") : Color.WHITE);
        int flags = 0;
        if (!dark) {
            flags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= 26) flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        w.getDecorView().setSystemUiVisibility(flags);
        if (web != null) web.setBackgroundColor(c);
    }

    private boolean notificationsAllowed() {
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        return nm == null || nm.areNotificationsEnabled();
    }

    private void askNotificationPermission() {
        if (notificationsAllowed()) return;
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            SharedPreferences p = getSharedPreferences("perm", MODE_PRIVATE);
            boolean askedBefore = p.getBoolean("asked", false);
            if (askedBefore && !shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)) {
                // user chose "don't ask again": the system dialog won't show, so open settings
                openAppNotificationSettings();
            } else {
                p.edit().putBoolean("asked", true).apply();
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 7);
            }
        } else {
            openAppNotificationSettings();
        }
    }

    private void openAppNotificationSettings() {
        Intent i;
        if (Build.VERSION.SDK_INT >= 26) {
            i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
            i.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
        } else {
            i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()));
        }
        try {
            startActivity(i);
        } catch (Exception ignored) {
        }
    }

    private boolean biometricAvailable() {
        if (Build.VERSION.SDK_INT < 29) return false;
        BiometricManager bm = getSystemService(BiometricManager.class);
        if (bm == null) return false;
        if (Build.VERSION.SDK_INT >= 30) {
            return bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK) == BiometricManager.BIOMETRIC_SUCCESS;
        }
        //noinspection deprecation
        return bm.canAuthenticate() == BiometricManager.BIOMETRIC_SUCCESS;
    }

    private void showBiometric() {
        if (Build.VERSION.SDK_INT < 29 || !biometricAvailable()) return;
        BiometricPrompt prompt = new BiometricPrompt.Builder(this)
                .setTitle("ปลดล็อกแอปออมเงิน")
                .setSubtitle("ใช้ลายนิ้วมือหรือใบหน้า")
                .setNegativeButton("ใช้รหัส PIN", getMainExecutor(), (d, which) -> { })
                .build();
        prompt.authenticate(new CancellationSignal(), getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
            @Override
            public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                js("window.onBioResult", "true");
            }
        });
    }

    // ------------------------------------------------------------------ JavaScript bridge
    /** Methods callable from JavaScript as window.Android.xxx() */
    private class Bridge {
        @JavascriptInterface
        public String getState() {
            return Store.read(MainActivity.this);
        }

        @JavascriptInterface
        public void saveState(String json) {
            Store.write(MainActivity.this, json);
            Reminders.scheduleAll(MainActivity.this);
            WidgetProvider.updateAll(MainActivity.this);
        }

        @JavascriptInterface
        public boolean hasNotificationPermission() {
            return notificationsAllowed();
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            runOnUiThread(MainActivity.this::askNotificationPermission);
        }

        @JavascriptInterface
        public boolean canExactAlarm() {
            return Reminders.canExact(MainActivity.this);
        }

        @JavascriptInterface
        public void openExactAlarmSettings() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 31) {
                    try {
                        startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + getPackageName())));
                    } catch (Exception e) {
                        openAppNotificationSettings();
                    }
                }
            });
        }

        @JavascriptInterface
        public void testNotification() {
            if (!hasNotificationPermission()) {
                requestNotificationPermission();
                return;
            }
            Reminders.show(MainActivity.this, 1, true);
        }

        // ---------- look & feel
        @JavascriptInterface
        public boolean isSystemDark() {
            return isSystemDarkMode();
        }

        @JavascriptInterface
        public void setBars(String color, boolean dark) {
            runOnUiThread(() -> {
                try {
                    applyBars(color, dark);
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public void vibrate(int ms) {
            Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE);
            if (v == null || !v.hasVibrator()) return;
            if (Build.VERSION.SDK_INT >= 26) {
                v.vibrate(VibrationEffect.createOneShot(Math.max(1, ms), VibrationEffect.DEFAULT_AMPLITUDE));
            } else {
                //noinspection deprecation
                v.vibrate(ms);
            }
        }

        // ---------- app lock
        @JavascriptInterface
        public boolean canBiometric() {
            return biometricAvailable();
        }

        @JavascriptInterface
        public void authBiometric() {
            runOnUiThread(() -> {
                try {
                    showBiometric();
                } catch (Exception ignored) {
                }
            });
        }

        // ---------- backup
        @JavascriptInterface
        public void exportBackup(String json, String fileName) {
            runOnUiThread(() -> {
                pendingExport = json;
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("application/json");
                i.putExtra(Intent.EXTRA_TITLE, fileName);
                try {
                    startActivityForResult(i, REQ_EXPORT);
                } catch (Exception e) {
                    pendingExport = null;
                    js("window.onExportDone", "false");
                }
            });
        }

        @JavascriptInterface
        public void importBackup() {
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                try {
                    startActivityForResult(i, REQ_IMPORT);
                } catch (Exception ignored) {
                }
            });
        }

        // ---------- share picture
        @JavascriptInterface
        public void shareImage(String base64Png, String text) {
            try {
                byte[] bytes = Base64.decode(base64Png, Base64.DEFAULT);
                File f = ApkProvider.shareFile(MainActivity.this);
                try (FileOutputStream os = new FileOutputStream(f)) {
                    os.write(bytes);
                }
                Uri uri = Uri.parse("content://" + ApkProvider.AUTHORITY + "/" + ApkProvider.SHARE_NAME);
                Intent i = new Intent(Intent.ACTION_SEND);
                i.setType("image/png");
                i.putExtra(Intent.EXTRA_STREAM, uri);
                i.putExtra(Intent.EXTRA_TEXT, text);
                i.setClipData(ClipData.newRawUri("", uri));
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                runOnUiThread(() -> startActivity(Intent.createChooser(i, "แชร์ความคืบหน้า")));
            } catch (Exception ignored) {
            }
        }

        // ---------- in-app update
        @JavascriptInterface
        public String appVersion() {
            return BuildConfig.VERSION_NAME;
        }

        @JavascriptInterface
        public int appVersionCode() {
            return BuildConfig.VERSION_CODE;
        }

        @JavascriptInterface
        public boolean updateEnabled() {
            return Updater.enabled();
        }

        @JavascriptInterface
        public void checkUpdate() {
            Updater.check(updateListener);
        }

        @JavascriptInterface
        public void startUpdate(String url) {
            Updater.download(MainActivity.this, url, updateListener);
        }

        @JavascriptInterface
        public void installUpdate() {
            runOnUiThread(MainActivity.this::startInstall);
        }

        @JavascriptInterface
        public void openUrl(String url) {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                } catch (Exception ignored) {
                }
            });
        }
    }
}
