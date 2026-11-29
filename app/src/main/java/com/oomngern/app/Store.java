package com.oomngern.app;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Iterator;
import java.util.Locale;

/** Stores the app state (JSON written by the web UI) and computes progress. */
public final class Store {
    private static final String PREFS = "oomngern";
    private static final String KEY = "state";

    private Store() {}

    public static String read(Context c) {
        return prefs(c).getString(KEY, "");
    }

    public static void write(Context c, String json) {
        prefs(c).edit().putString(KEY, json).apply();
    }

    private static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static JSONObject state(Context c) {
        try {
            String s = read(c);
            return s.isEmpty() ? new JSONObject() : new JSONObject(s);
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    public static String todayKey() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Calendar.getInstance().getTime());
    }

    /** Progress numbers used by notifications. Returns null when no goal is set. */
    public static Progress progress(JSONObject st) {
        JSONObject goal = st.optJSONObject("goal");
        if (goal == null) return null;
        double target = goal.optDouble("target", 0);
        double daily = goal.optDouble("daily", 0);
        if (target <= 0 || daily <= 0) return null;
        double saved = 0;
        JSONObject log = st.optJSONObject("log");
        boolean savedToday = false;
        if (log != null) {
            Iterator<String> it = log.keys();
            while (it.hasNext()) saved += log.optDouble(it.next(), 0);
            savedToday = log.optDouble(todayKey(), 0) > 0;
        }
        Progress p = new Progress();
        p.name = goal.optString("name", "เป้าหมายของฉัน");
        p.daily = daily;
        p.target = target;
        p.saved = saved;
        p.remain = Math.max(0, target - saved);
        p.pctLeft = Math.max(0, 100 - Math.min(100, saved / target * 100));
        p.daysLeft = (int) Math.ceil(p.remain / daily);
        p.savedToday = savedToday;
        return p;
    }

    public static final class Progress {
        public String name;
        public double daily, target, saved, remain, pctLeft;
        public int daysLeft;
        public boolean savedToday;

        public String pctText() {
            double r = Math.round(pctLeft * 10) / 10.0;
            return (r % 1 == 0) ? String.format(Locale.US, "%.0f", r) : String.format(Locale.US, "%.1f", r);
        }
    }

    public static String baht(double v) {
        return "฿" + String.format(Locale.US, "%,d", Math.round(v));
    }

    /** Marks today as saved with the daily amount (used by the notification button). */
    public static void markTodaySaved(Context c) {
        try {
            JSONObject st = state(c);
            JSONObject goal = st.optJSONObject("goal");
            if (goal == null) return;
            JSONObject log = st.optJSONObject("log");
            if (log == null) {
                log = new JSONObject();
                st.put("log", log);
            }
            String k = todayKey();
            if (log.optDouble(k, 0) <= 0) log.put(k, Math.round(goal.optDouble("daily", 0)));
            write(c, st.toString());
        } catch (Exception ignored) {
        }
    }
}
