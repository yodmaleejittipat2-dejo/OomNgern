package com.oomngern.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

import org.json.JSONObject;

/** Home-screen widget: shows the active goal and a "ออมแล้ว" button. */
public class WidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        update(context, manager, ids);
    }

    public static void updateAll(Context c) {
        try {
            AppWidgetManager m = AppWidgetManager.getInstance(c);
            if (m == null) return;
            int[] ids = m.getAppWidgetIds(new ComponentName(c, WidgetProvider.class));
            if (ids != null && ids.length > 0) update(c, m, ids);
        } catch (Exception ignored) {
        }
    }

    private static void update(Context c, AppWidgetManager m, int[] ids) {
        RemoteViews rv = build(c);
        for (int id : ids) m.updateAppWidget(id, rv);
    }

    private static int flags() {
        return PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
    }

    private static int background(String theme) {
        switch (theme) {
            case "pink": return R.drawable.widget_bg_pink;
            case "blue": return R.drawable.widget_bg_blue;
            case "purple": return R.drawable.widget_bg_purple;
            case "orange": return R.drawable.widget_bg_orange;
            default: return R.drawable.widget_bg_green;
        }
    }

    private static RemoteViews build(Context c) {
        RemoteViews rv = new RemoteViews(c.getPackageName(), R.layout.widget);
        JSONObject st = Store.state(c);
        rv.setInt(R.id.w_root, "setBackgroundResource", background(st.optString("theme", "green")));

        Intent open = new Intent(c, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent openPi = PendingIntent.getActivity(c, 1, open, flags());
        rv.setOnClickPendingIntent(R.id.w_root, openPi);

        Store.Progress p = Store.progress(Store.activeGoal(st));
        if (p == null) {
            rv.setTextViewText(R.id.w_emoji, "🐷");
            rv.setTextViewText(R.id.w_name, "ยังไม่มีเป้าหมาย");
            rv.setTextViewText(R.id.w_pct, "");
            rv.setProgressBar(R.id.w_bar, 100, 0, false);
            rv.setTextViewText(R.id.w_info, "แตะเพื่อเปิดแอปแล้วตั้งเป้าหมาย");
            rv.setTextViewText(R.id.w_btn, "เปิดแอป");
            rv.setInt(R.id.w_btn, "setBackgroundResource", R.drawable.widget_btn);
            rv.setOnClickPendingIntent(R.id.w_btn, openPi);
            return rv;
        }
        rv.setTextViewText(R.id.w_emoji, p.emoji);
        rv.setTextViewText(R.id.w_name, p.name);
        rv.setTextViewText(R.id.w_pct, p.pctSavedText() + "%");
        rv.setProgressBar(R.id.w_bar, 1000, (int) Math.round(p.pctSaved * 10), false);
        if (p.remain <= 0) {
            rv.setTextViewText(R.id.w_info, Store.baht(p.saved) + " · ครบเป้าแล้ว!");
            rv.setTextViewText(R.id.w_btn, "🎉 ครบเป้าหมายแล้ว");
            rv.setInt(R.id.w_btn, "setBackgroundResource", R.drawable.widget_btn_done);
            rv.setOnClickPendingIntent(R.id.w_btn, openPi);
            return rv;
        }
        rv.setTextViewText(R.id.w_info, Store.baht(p.saved) + " / " + Store.baht(p.target) + " · อีก " + p.daysLeft + " วัน"
                + (p.streak >= 2 ? " · 🔥" + p.streak : ""));
        if (p.savedToday) {
            rv.setTextViewText(R.id.w_btn, "✓ วันนี้ออมแล้ว");
            rv.setInt(R.id.w_btn, "setBackgroundResource", R.drawable.widget_btn_done);
            rv.setOnClickPendingIntent(R.id.w_btn, openPi);
        } else {
            Intent save = new Intent(c, ActionReceiver.class);
            save.setAction(ActionReceiver.ACTION_SAVED_GOAL);
            save.putExtra(ActionReceiver.EXTRA_GOAL, p.id);
            PendingIntent savePi = PendingIntent.getBroadcast(c, 300, save, flags());
            rv.setTextViewText(R.id.w_btn, "🐷 ออมแล้ววันนี้ " + Store.baht(p.daily));
            rv.setInt(R.id.w_btn, "setBackgroundResource", R.drawable.widget_btn);
            rv.setOnClickPendingIntent(R.id.w_btn, savePi);
        }
        return rv;
    }
}
