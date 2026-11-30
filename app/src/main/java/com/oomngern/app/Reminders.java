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
        if (!on || Store.goals(st).length() == 0) {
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

    private static final String[] TIPS = {
            "อีกแค่ {days} วันก็ถึงเป้า \"{name}\" แล้ว {emoji}",
            "วันละ {daily} เล็ก ๆ แต่รวมกันได้ {target} นะ 💪",
            "ออมไปแล้ว {pct}% สู้ต่ออีกนิด! 🚀",
            "เงินที่ออมวันนี้ คือของขวัญให้ตัวเองในอนาคต 🎁",
            "ทุกบาทที่ออม พาคุณใกล้ \"{name}\" ขึ้นอีกก้าว ✨",
            "ทีละนิด ทีละหน่อย เดี๋ยวก็ถึง 🐢",
            "ไม่ต้องออมเยอะ แค่ออมทุกวันก็พอ 🐷",
            "หยอดกระปุกวันนี้ อีก {days} วันได้ใช้ของที่อยากได้ 🎯"
    };

    private static String tip(Store.Progress p) {
        java.util.List<String> pool = new java.util.ArrayList<>(java.util.Arrays.asList(TIPS));
        if (p.streak >= 2) pool.add("อย่าให้สถิติออมต่อเนื่อง " + p.streak + " วันขาดนะ 🔥");
        String t = pool.get(new java.util.Random().nextInt(pool.size()));
        return t.replace("{days}", String.valueOf(p.daysLeft)).replace("{name}", p.name).replace("{emoji}", p.emoji)
                .replace("{daily}", Store.baht(p.daily)).replace("{target}", Store.baht(p.target)).replace("{pct}", p.pctSavedText());
    }

    /** Shows the reminder. force=true is used by the test button. */
    public static void show(Context c, int slot, boolean force) {
        JSONObject st = Store.state(c);
        java.util.List<Store.Progress> open = Store.openGoals(st);
        if (open.isEmpty() && !force) return;
        if (open.isEmpty()) {
            Store.Progress any = Store.progress(Store.activeGoal(st));
            if (any == null) return;
            open.add(any);
        }
        java.util.List<Store.Progress> todo = new java.util.ArrayList<>();
        int maxMissed = 0;
        Store.Progress worst = null;
        for (Store.Progress p : open) {
            if (!p.savedToday) {
                todo.add(p);
                if (p.missed > maxMissed) {
                    maxMissed = p.missed;
                    worst = p;
                }
            }
        }
        if (!force && st.optBoolean("skipIfSaved", true) && todo.isEmpty()) return;
        ensureChannel(c);

        // main goal for the message: the active one if it still needs saving
        Store.Progress main = todo.isEmpty() ? open.get(0) : todo.get(0);
        JSONObject act = Store.activeGoal(st);
        if (act != null) for (Store.Progress p : todo) if (p.id.equals(act.optString("id"))) main = p;

        String[] titles = {
                "☀️ อรุณสวัสดิ์! อย่าลืมออมเงินวันนี้",
                "🐷 ออมเงินวันนี้หรือยัง?",
                "🌙 ก่อนนอน อย่าลืมออมเงินนะ"
        };
        String title = (slot >= 0 && slot < 3) ? titles[slot] : "🐷 ถึงเวลาออมเงินแล้ว";
        String text = tip(main);
        if (todo.isEmpty()) title = "✅ วันนี้ออมครบแล้ว เก่งมาก!";
        else if (maxMissed >= 3) {
            title = "😢 ไม่ได้ออมมา " + maxMissed + " วันแล้ว";
            text = "\"" + worst.name + "\" รออยู่นะ บันทึกย้อนหลังได้ในแอป";
        }

        Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(c, CHANNEL)
                : new Notification.Builder(c);
        if (open.size() == 1) {
            Store.Progress p = open.get(0);
            String body = text + "\n" + p.emoji + " เหลืออีก " + p.pctLeftText() + "% (" + Store.baht(p.remain) + ") • อีก "
                    + p.daysLeft + " วันถึงเป้าหมาย";
            b.setContentText("เหลืออีก " + p.pctLeftText() + "% • อีก " + p.daysLeft + " วันถึงเป้า");
            b.setStyle(new Notification.BigTextStyle().bigText(body));
        } else {
            Notification.InboxStyle box = new Notification.InboxStyle();
            box.addLine(text);
            for (Store.Progress p : open) {
                box.addLine(p.emoji + " " + p.name + ": เหลือ " + p.pctLeftText() + "% · อีก " + p.daysLeft + " วัน" + (p.savedToday ? " ✓" : ""));
            }
            box.setSummaryText(open.size() + " เป้าหมาย");
            b.setContentText(text);
            b.setStyle(box);
        }

        Intent open1 = new Intent(c, MainActivity.class);
        open1.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent openPi = PendingIntent.getActivity(c, 0, open1, flags());

        b.setSmallIcon(R.drawable.ic_stat_piggy)
                .setContentTitle(title)
                .setColor(Store.themeColor(st))
                .setAutoCancel(true)
                .setContentIntent(openPi);
        if (Build.VERSION.SDK_INT < 26) {
            b.setPriority(Notification.PRIORITY_HIGH);
            b.setDefaults(Notification.DEFAULT_ALL);
        }
        if (!todo.isEmpty()) {
            double sum = 0;
            for (Store.Progress p : todo) sum += p.daily;
            Intent done = new Intent(c, ActionReceiver.class);
            done.setAction(ActionReceiver.ACTION_SAVED);
            PendingIntent donePi = PendingIntent.getBroadcast(c, 200, done, flags());
            String label = todo.size() == 1 ? "✓ ออมแล้ว " + Store.baht(sum) : "✓ ออมครบ " + todo.size() + " เป้า (" + Store.baht(sum) + ")";
            b.addAction(new Notification.Action.Builder((android.graphics.drawable.Icon) null, label, donePi).build());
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
