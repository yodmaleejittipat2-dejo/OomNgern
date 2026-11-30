package com.oomngern.app;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Checks GitHub Releases for a newer version, downloads the APK and opens the system installer.
 * The repository name is filled in automatically by the GitHub build (BuildConfig.UPDATE_REPO).
 */
public final class Updater {
    public interface Listener {
        void onResult(JSONObject info);      // update check finished
        void onProgress(int percent);         // download progress 0..100
        void onDownloaded();                  // file ready to install
        void onError(String message);
    }

    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static volatile boolean downloading = false;

    private Updater() {}

    public static boolean enabled() {
        return BuildConfig.UPDATE_REPO != null && BuildConfig.UPDATE_REPO.contains("/");
    }

    public static File apkFile(Context c) {
        File dir = new File(c.getCacheDir(), "update");
        //noinspection ResultOfMethodCallIgnored
        dir.mkdirs();
        return new File(dir, ApkProvider.FILE_NAME);
    }

    private static HttpURLConnection open(String url) throws Exception {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        con.setConnectTimeout(15000);
        con.setReadTimeout(30000);
        con.setInstanceFollowRedirects(true);
        con.setRequestProperty("User-Agent", "OomNgern-App");
        con.setRequestProperty("Accept", "application/vnd.github+json");
        return con;
    }

    /** Asks GitHub for the latest release. Result JSON: {status: available|latest|error, ...}. */
    public static void check(final Listener l) {
        new Thread(() -> {
            JSONObject out = new JSONObject();
            try {
                if (!enabled()) {
                    out.put("status", "disabled");
                } else {
                    HttpURLConnection con = open("https://api.github.com/repos/" + BuildConfig.UPDATE_REPO + "/releases/latest");
                    int code = con.getResponseCode();
                    if (code == 404) {
                        out.put("status", "latest"); // no release yet
                    } else if (code != 200) {
                        out.put("status", "error");
                        out.put("message", "เชื่อมต่อ GitHub ไม่ได้ (" + code + ")");
                    } else {
                        JSONObject rel = new JSONObject(readAll(con.getInputStream()));
                        int latest = parseCode(rel.optString("tag_name", "0"));
                        String apkUrl = "";
                        long size = 0;
                        JSONArray assets = rel.optJSONArray("assets");
                        if (assets != null) {
                            for (int i = 0; i < assets.length(); i++) {
                                JSONObject a = assets.optJSONObject(i);
                                if (a != null && a.optString("name", "").endsWith(".apk")) {
                                    apkUrl = a.optString("browser_download_url", "");
                                    size = a.optLong("size", 0);
                                    break;
                                }
                            }
                        }
                        if (latest > BuildConfig.VERSION_CODE && !apkUrl.isEmpty()) {
                            out.put("status", "available");
                            out.put("code", latest);
                            out.put("version", rel.optString("name", "เวอร์ชันใหม่"));
                            out.put("notes", rel.optString("body", ""));
                            out.put("url", apkUrl);
                            out.put("page", rel.optString("html_url", ""));
                            out.put("size", size);
                        } else {
                            out.put("status", "latest");
                        }
                    }
                }
            } catch (Exception e) {
                try {
                    out.put("status", "error");
                    out.put("message", "ไม่มีอินเทอร์เน็ต หรือเชื่อมต่อไม่ได้");
                } catch (Exception ignored) {
                }
            }
            MAIN.post(() -> l.onResult(out));
        }).start();
    }

    /** Downloads the APK into the app cache. */
    public static void download(final Context c, final String url, final Listener l) {
        if (downloading) return;
        downloading = true;
        new Thread(() -> {
            File tmp = new File(apkFile(c).getPath() + ".part");
            try {
                HttpURLConnection con = open(url);
                con.setRequestProperty("Accept", "application/octet-stream");
                int code = con.getResponseCode();
                if (code != 200) throw new Exception("HTTP " + code);
                long total = con.getContentLength();
                try (InputStream in = con.getInputStream(); OutputStream os = new FileOutputStream(tmp)) {
                    byte[] buf = new byte[32 * 1024];
                    long done = 0;
                    int n, last = -1;
                    while ((n = in.read(buf)) != -1) {
                        os.write(buf, 0, n);
                        done += n;
                        if (total > 0) {
                            final int pct = (int) (done * 100 / total);
                            if (pct != last) {
                                last = pct;
                                MAIN.post(() -> l.onProgress(pct));
                            }
                        }
                    }
                }
                File f = apkFile(c);
                //noinspection ResultOfMethodCallIgnored
                f.delete();
                if (!tmp.renameTo(f)) throw new Exception("save failed");
                MAIN.post(l::onDownloaded);
            } catch (Exception e) {
                //noinspection ResultOfMethodCallIgnored
                tmp.delete();
                MAIN.post(() -> l.onError("ดาวน์โหลดไม่สำเร็จ ลองใหม่อีกครั้ง"));
            } finally {
                downloading = false;
            }
        }).start();
    }

    /** True when Android allows this app to open the installer (Android 8+ asks the user once). */
    public static boolean canInstall(Context c) {
        return Build.VERSION.SDK_INT < 26 || c.getPackageManager().canRequestPackageInstalls();
    }

    public static boolean hasDownloadedApk(Context c) {
        return apkFile(c).exists();
    }

    /** Opens the system "install update" screen for the downloaded APK. */
    public static void install(Context c) {
        Uri uri = Uri.parse("content://" + ApkProvider.AUTHORITY + "/" + ApkProvider.FILE_NAME);
        Intent i = new Intent(Intent.ACTION_VIEW);
        i.setDataAndType(uri, ApkProvider.MIME);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        c.startActivity(i);
    }

    private static int parseCode(String tag) {
        String digits = tag.replaceAll("[^0-9]", "");
        try {
            return digits.isEmpty() ? 0 : Integer.parseInt(digits);
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    private static String readAll(InputStream in) throws Exception {
        try (InputStream is = in) {
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] b = new byte[8192];
            int n;
            while ((n = is.read(b)) != -1) bo.write(b, 0, n);
            return bo.toString("UTF-8");
        }
    }
}
