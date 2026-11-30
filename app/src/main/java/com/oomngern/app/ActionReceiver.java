package com.oomngern.app;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.widget.Toast;

/** Handles the "ออมแล้ว" buttons in the notification and in the home-screen widget. */
public class ActionReceiver extends BroadcastReceiver {
    public static final String ACTION_SAVED = "com.oomngern.app.ACTION_SAVED";          // notification: all goals
    public static final String ACTION_SAVED_GOAL = "com.oomngern.app.ACTION_SAVED_GOAL"; // widget: one goal
    public static final String EXTRA_GOAL = "goal";

    @Override
    public void onReceive(Context context, Intent intent) {
        String a = intent.getAction();
        int n;
        if (ACTION_SAVED.equals(a)) {
            n = Store.markTodaySaved(context, null);
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.cancel(Reminders.NOTIF_ID);
        } else if (ACTION_SAVED_GOAL.equals(a)) {
            n = Store.markTodaySaved(context, intent.getStringExtra(EXTRA_GOAL));
        } else {
            return;
        }
        WidgetProvider.updateAll(context);
        MainActivity.refreshIfOpen();
        Toast.makeText(context, n > 0 ? "บันทึกการออมวันนี้แล้ว 🎉" : "วันนี้ออมไปแล้ว ✓", Toast.LENGTH_SHORT).show();
    }
}
