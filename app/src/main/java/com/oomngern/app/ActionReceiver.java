package com.oomngern.app;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.widget.Toast;

/** Handles the "ออมแล้ว" button inside the notification. */
public class ActionReceiver extends BroadcastReceiver {
    public static final String ACTION_SAVED = "com.oomngern.app.ACTION_SAVED";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!ACTION_SAVED.equals(intent.getAction())) return;
        Store.markTodaySaved(context);
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(Reminders.NOTIF_ID);
        Toast.makeText(context, "บันทึกการออมวันนี้แล้ว 🎉", Toast.LENGTH_SHORT).show();
    }
}
