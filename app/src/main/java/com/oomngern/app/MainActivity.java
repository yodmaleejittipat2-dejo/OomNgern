package com.oomngern.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.File;

public class MainActivity extends Activity {
    private WebView web;
    private boolean waitingInstallPermission = false;

    /** Sends update events to the web UI. */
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
            // Android 8+: user must allow this app to install updates (asked only once)
            waitingInstallPermission = true;
            js("window.onUpdateStage", "'permission'");
            try {
                startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getPackageName())));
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

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Window w = getWindow();
        w.setStatusBarColor(Color.parseColor("#F3F5FA"));
        w.setNavigationBarColor(Color.WHITE);
        int flags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if (Build.VERSION.SDK_INT >= 26) flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        w.getDecorView().setSystemUiVisibility(flags);

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#F3F5FA"));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setTextZoom(100);
        web.setWebViewClient(new WebViewClient());
        web.addJavascriptInterface(new Bridge(), "Android");
        web.loadUrl("file:///android_asset/index.html");
        setContentView(web);

        Reminders.ensureChannel(this);
        Reminders.scheduleAll(this);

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
        if (web != null) web.evaluateJavascript("window.onNativeResume && window.onNativeResume()", null);
        if (waitingInstallPermission) {
            waitingInstallPermission = false;
            if (Updater.canInstall(this)) startInstall();
            else js("window.onUpdateStage", "'denied'");
        }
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
        web.evaluateJavascript("window.onNativeResume && window.onNativeResume()", null);
    }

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
                    Intent i = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + getPackageName()));
                    try {
                        startActivity(i);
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

        // ---------- in-app update ----------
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
}
