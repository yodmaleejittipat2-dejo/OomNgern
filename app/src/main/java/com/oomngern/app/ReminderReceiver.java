package com.oomngern.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Fired by AlarmManager at each reminder time. Shows the notification and books tomorrow's alarm. */
public class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        int slot = intent.getIntExtra(Reminders.EXTRA_SLOT, 0);
        Reminders.scheduleSlot(context, slot);
        Reminders.show(context, slot, false);
        WidgetProvider.updateAll(context);
    }
}
