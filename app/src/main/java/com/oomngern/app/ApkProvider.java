package com.oomngern.app;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;

/** Shares the downloaded update APK with the system installer (read-only, single file). */
public class ApkProvider extends ContentProvider {
    public static final String AUTHORITY = "com.oomngern.app.updates";
    public static final String FILE_NAME = "OomNgern-update.apk";
    public static final String MIME = "application/vnd.android.package-archive";
    public static final String SHARE_NAME = "oomngern-progress.png";

    /** The share picture lives in cache/share, the update APK in cache/update. */
    public static File shareFile(android.content.Context c) {
        File dir = new File(c.getCacheDir(), "share");
        //noinspection ResultOfMethodCallIgnored
        dir.mkdirs();
        return new File(dir, SHARE_NAME);
    }

    private boolean isShare(Uri uri) {
        return SHARE_NAME.equals(uri.getLastPathSegment());
    }

    private File file(Uri uri) {
        return isShare(uri) ? shareFile(getContext()) : Updater.apkFile(getContext());
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public String getType(Uri uri) {
        return isShare(uri) ? "image/png" : MIME;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        File f = file(uri);
        if (!f.exists()) throw new FileNotFoundException();
        return ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        File f = file(uri);
        MatrixCursor c = new MatrixCursor(new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE});
        c.addRow(new Object[]{isShare(uri) ? SHARE_NAME : FILE_NAME, f.length()});
        return c;
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        return null;
    }

    @Override
    public int delete(Uri uri, String selection, String[] selectionArgs) {
        return 0;
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) {
        return 0;
    }
}
