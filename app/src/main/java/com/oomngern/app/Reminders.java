package com.oomngern.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;

/** Schedules the 3 daily alarms and builds the reminder notifications. */
public final class Reminders {
    public static final String CHANNEL = "saving_reminders";
    public static final String EXTRA_SLOT = "slot";
    public static final int NOTIF_ID = 1001;
    private static final String[] DEFAULT_TIMES = {"07:30", "12:30", "20:00"};

    private Reminders() {}

    private static int flags() {
        return PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
    }

    private static PendingIntent alarmIntent(Context c, int slot) {
        Intent i = new Intent(c, ReminderReceiver.class);
        i.setAction("com.oomngern.app.REMIND_" + slot);
        i.putExtra(EXTRA_SLOT, slot);
        return PendingIntent.getBroadcast(c, 100 + slot, i, flags());
    }

    /** Re-schedules (or cancels) all three reminders from the saved settings. */
    public static void scheduleAll(Context c) {
        for (int i = 0; i < 3; i++) scheduleSlot(c, i);
    }

    public static void scheduleSlot(Context c, int slot) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = alarmIntent(c, slot);
        JSONObject st = Store.state(c);
        JSONArray times = st.optJSONArray("times");
        JSONArray enabled = st.optJSONArray("enabled");
        boolean on = enabled == null || enabled.optBoolean(slot, true);
        if (!on || st.optJSONObject("goal") == null) {
            am.cancel(pi);
            return;
        }
        String t = times != null ? times.optString(slot, DEFAULT_TIMES[slot]) : DEFAULT_TIMES[slot];
        int h, m;
        try {
            String[] p = t.split(":");
            h = Integer.parseInt(p[0]);
            m = Integer.parseInt(p[1]);
        } catch (Exception e) {
            String[] p = DEFAULT_TIMES[slot].split(":");
            h = Integer.parseInt(p[0]);
            m = Integer.parseInt(p[1]);
        }
        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.HOUR_OF_DAY, h);
        cal.set(Calendar.MINUTE, m);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        if (cal.getTimeInMillis() <= System.currentTimeMillis() + 1000) cal.add(Calendar.DAY_OF_YEAR, 1);
        long when = cal.getTimeInMillis();

        if (canExact(c)) {
            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pi);
        } else {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pi);
        }
    }

    public static boolean canExact(Context c) {
        if (Build.VERSION.SDK_INT < 31) return true;
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        return am != null && am.canScheduleExactAlarms();
    }

    public static void ensureChannel(Context c) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null && nm.getNotificationChannel(CHANNEL) == null) {
                NotificationChannel ch = new NotificationChannel(CHANNEL, "เตือนออมเงิน", NotificationManager.IMPORTANCE_HIGH);
                ch.setDescription("แจ้งเตือนให้ออมเงินวันละ 3 ครั้ง");
                ch.enableVibration(true);
                nm.createNotificationChannel(ch);
            }
        }
    }

    /** Shows the reminder. force=true is used by the test button. */
    public static void show(Context c, int slot, boolean force) {
        JSONObject st = Store.state(c);
        Store.Progress p = Store.progress(st);
        if (p == null) return;
        if (!force) {
            if (p.remain <= 0) return;
            if (st.optBoolean("skipIfSaved", true) && p.savedToday) return;
        }
        ensureChannel(c);

        String[] titles = {
                "☀️ อรุณสวัสดิ์! อย่าลืมออมเงินวันนี้",
                "🐷 ออมเงินวันนี้หรือยัง?",
                "🌙 ก่อนนอน อย่าลืมออมเงินนะ"
        };
        String title = (slot >= 0 && slot < 3) ? titles[slot] : "🐷 ถึงเวลาออมเงินแล้ว";
        if (p.remain <= 0) title = "🎉 คุณออมครบเป้าหมายแล้ว!";
        if (p.savedToday && p.remain > 0) title = "✅ วันนี้ออมแล้ว เก่งมาก!";

        String body = "ออมวันละ " + Store.baht(p.daily) + " เพื่อ \"" + p.name + "\"\n"
                + "เหลืออีก " + p.pctText() + "% (" + Store.baht(p.remain) + ") • อีก " + p.daysLeft + " วันถึงเป้าหมาย";
        String shortBody = "เหลืออีก " + p.pctText() + "% • อีก " + p.daysLeft + " วันถึงเป้า";

        Intent open = new Intent(c, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent openPi = PendingIntent.getActivity(c, 0, open, flags());

        Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(c, CHANNEL)
                : new Notification.Builder(c);
        b.setSmallIcon(R.drawable.ic_stat_piggy)
                .setContentTitle(title)
                .setContentText(shortBody)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setColor(0xFF12B886)
                .setAutoCancel(true)
                .setContentIntent(openPi);
        if (Build.VERSION.SDK_INT < 26) {
            b.setPriority(Notification.PRIORITY_HIGH);
            b.setDefaults(Notification.DEFAULT_ALL);
        }
        if (!p.savedToday && p.remain > 0) {
            Intent done = new Intent(c, ActionReceiver.class);
            done.setAction(ActionReceiver.ACTION_SAVED);
            PendingIntent donePi = PendingIntent.getBroadcast(c, 200, done, flags());
            b.addAction(new Notification.Action.Builder((android.graphics.drawable.Icon) null, "✓ ออมแล้ว " + Store.baht(p.daily), donePi).build());
        }
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            try {
                nm.notify(NOTIF_ID, b.build());
            } catch (SecurityException ignored) {
                // notification permission not granted
            }
        }
    }
}
