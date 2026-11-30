package com.oomngern.app;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.GregorianCalendar;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;

/**
 * Stores the app state (JSON written by the web UI) and computes progress for
 * notifications and the home-screen widget. Understands both the old single-goal
 * format (version 1) and the multi-goal format (version 2).
 */
public final class Store {
    private static final String PREFS = "oomngern";
    private static final String KEY = "state";

    private Store() {}

    // ------------------------------------------------------------------ raw storage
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

    // ------------------------------------------------------------------ dates
    public static String todayKey() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Calendar.getInstance().getTime());
    }

    /** Days since 1970 for a "yyyy-MM-dd" key (timezone-safe). */
    static long epochDay(String k) {
        try {
            String[] p = k.split("-");
            GregorianCalendar g = new GregorianCalendar(TimeZone.getTimeZone("UTC"));
            g.clear();
            g.set(Integer.parseInt(p[0]), Integer.parseInt(p[1]) - 1, Integer.parseInt(p[2]));
            return g.getTimeInMillis() / 86400000L;
        } catch (Exception e) {
            return 0;
        }
    }

    // ------------------------------------------------------------------ goals
    /** Returns the goals array; converts the old single-goal format on the fly. */
    public static JSONArray goals(JSONObject st) {
        JSONArray arr = st.optJSONArray("goals");
        if (arr != null) return arr;
        JSONArray out = new JSONArray();
        JSONObject g = st.optJSONObject("goal");
        if (g == null) return out;
        try {
            JSONObject ng = new JSONObject();
            ng.put("id", "g1");
            ng.put("name", g.optString("name", "เป้าหมายของฉัน"));
            ng.put("emoji", g.optString("emoji", "🎯"));
            ng.put("target", g.optDouble("target", 0));
            ng.put("daily", g.optDouble("daily", 0));
            JSONArray entries = new JSONArray();
            JSONObject log = st.optJSONObject("log");
            String first = null;
            if (log != null) {
                Iterator<String> it = log.keys();
                while (it.hasNext()) {
                    String d = it.next();
                    JSONObject e = new JSONObject();
                    e.put("d", d);
                    e.put("a", log.optDouble(d, 0));
                    e.put("t", 0);
                    entries.put(e);
                    if (first == null || d.compareTo(first) < 0) first = d;
                }
            }
            ng.put("start", g.optString("start", first != null ? first : todayKey()));
            ng.put("entries", entries);
            out.put(ng);
        } catch (Exception ignored) {
        }
        return out;
    }

    /** Makes sure the stored state uses the multi-goal format before native code edits it. */
    private static JSONObject upgraded(JSONObject st) throws Exception {
        if (st.optJSONArray("goals") == null) {
            JSONArray g = goals(st);
            st.put("goals", g);
            st.put("v", 2);
            if (g.length() > 0) st.put("active", g.getJSONObject(0).optString("id"));
            st.remove("goal");
            st.remove("log");
        }
        return st;
    }

    public static JSONObject activeGoal(JSONObject st) {
        JSONArray gs = goals(st);
        String id = st.optString("active", "");
        JSONObject first = null;
        for (int i = 0; i < gs.length(); i++) {
            JSONObject g = gs.optJSONObject(i);
            if (g == null) continue;
            if (first == null) first = g;
            if (id.equals(g.optString("id"))) return g;
        }
        return first;
    }

    /** All goals that are not finished yet. */
    public static List<Progress> openGoals(JSONObject st) {
        List<Progress> out = new ArrayList<>();
        JSONArray gs = goals(st);
        for (int i = 0; i < gs.length(); i++) {
            Progress p = progress(gs.optJSONObject(i));
            if (p != null && p.remain > 0) out.add(p);
        }
        return out;
    }

    /** Progress of a single goal. Returns null when the goal is invalid. */
    public static Progress progress(JSONObject goal) {
        if (goal == null) return null;
        double target = goal.optDouble("target", 0);
        double daily = goal.optDouble("daily", 0);
        if (target <= 0 || daily <= 0) return null;
        String today = todayKey();
        double saved = 0;
        Set<String> depDays = new HashSet<>();
        String last = null;
        JSONArray es = goal.optJSONArray("entries");
        if (es != null) {
            for (int i = 0; i < es.length(); i++) {
                JSONObject e = es.optJSONObject(i);
                if (e == null) continue;
                double a = e.optDouble("a", 0);
                saved += a;
                if (a > 0) {
                    String d = e.optString("d", "");
                    depDays.add(d);
                    if (last == null || d.compareTo(last) > 0) last = d;
                }
            }
        }
        Progress p = new Progress();
        p.id = goal.optString("id", "");
        p.name = goal.optString("name", "เป้าหมายของฉัน");
        p.emoji = goal.optString("emoji", "🎯");
        p.daily = daily;
        p.target = target;
        p.saved = saved;
        p.remain = Math.max(0, target - saved);
        p.pctSaved = Math.max(0, Math.min(100, saved / target * 100));
        p.pctLeft = 100 - p.pctSaved;
        p.daysLeft = (int) Math.ceil(p.remain / daily);
        p.savedToday = depDays.contains(today);
        // consecutive days
        long day = epochDay(today) - (p.savedToday ? 0 : 1);
        int streak = 0;
        Set<Long> dset = new HashSet<>();
        for (String d : depDays) dset.add(epochDay(d));
        while (dset.contains(day)) {
            streak++;
            day--;
        }
        p.streak = streak;
        // days missed before today
        String ref = last != null ? last : null;
        long refDay = ref != null ? epochDay(ref) : epochDay(goal.optString("start", today)) - 1;
        p.missed = p.savedToday ? 0 : (int) Math.max(0, epochDay(today) - refDay - 1);
        return p;
    }

    public static final class Progress {
        public String id, name, emoji;
        public double daily, target, saved, remain, pctSaved, pctLeft;
        public int daysLeft, streak, missed;
        public boolean savedToday;

        public String pctLeftText() {
            return pct(pctLeft);
        }

        public String pctSavedText() {
            return pct(pctSaved);
        }

        private static String pct(double v) {
            double r = Math.round(v * 10) / 10.0;
            return (r % 1 == 0) ? String.format(Locale.US, "%.0f", r) : String.format(Locale.US, "%.1f", r);
        }
    }

    public static String baht(double v) {
        return "฿" + String.format(Locale.US, "%,d", Math.round(v));
    }

    // ------------------------------------------------------------------ edits from notification / widget
    /**
     * Records today's daily amount. goalId == null means every unfinished goal that has not been saved today.
     * Returns how many goals were updated.
     */
    public static int markTodaySaved(Context c, String goalId) {
        try {
            JSONObject st = upgraded(state(c));
            JSONArray gs = st.getJSONArray("goals");
            String today = todayKey();
            int n = 0;
            for (int i = 0; i < gs.length(); i++) {
                JSONObject g = gs.optJSONObject(i);
                if (g == null) continue;
                if (goalId != null && !goalId.equals(g.optString("id"))) continue;
                Progress p = progress(g);
                if (p == null || p.remain <= 0 || p.savedToday) continue;
                JSONArray es = g.optJSONArray("entries");
                if (es == null) {
                    es = new JSONArray();
                    g.put("entries", es);
                }
                JSONObject e = new JSONObject();
                e.put("d", today);
                e.put("a", Math.round(p.daily));
                e.put("t", System.currentTimeMillis());
                es.put(e);
                n++;
            }
            if (n > 0) write(c, st.toString());
            return n;
        } catch (Exception e) {
            return 0;
        }
    }

    // ------------------------------------------------------------------ theme
    public static int themeColor(JSONObject st) {
        switch (st.optString("theme", "green")) {
            case "pink": return 0xFFF06595;
            case "blue": return 0xFF339AF0;
            case "purple": return 0xFF845EF7;
            case "orange": return 0xFFFD7E14;
            default: return 0xFF12B886;
        }
    }
}
