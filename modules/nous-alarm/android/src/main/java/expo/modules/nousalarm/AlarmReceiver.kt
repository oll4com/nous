package expo.modules.nousalarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Rings, snoozes and dismisses; after boot, an app update, a clock or zone change and an exact-alarm grant it schedules every alarm again. */
class AlarmReceiver : BroadcastReceiver() {
  override fun onReceive(ctx: Context, intent: Intent) {
    val id = intent.getStringExtra("alarmId")
    when (intent.action) {
      AlarmStore.ACTION_RING -> if (id != null) {
        val ringsAt = intent.getLongExtra("ringsAt", System.currentTimeMillis())
        AlarmStore.markRang(ctx, id, ringsAt)
        AlarmRinger.ring(ctx, id, ringsAt)
        // The next day of a repeating alarm; a one-off has none.
        AlarmStore.scheduleAll(ctx)
      }
      AlarmRinger.ACTION_DISMISS -> if (id != null) AlarmRinger.stop(ctx, id)
      AlarmRinger.ACTION_SNOOZE -> if (id != null) { AlarmRinger.stop(ctx, id); AlarmStore.snooze(ctx, id) }
      else -> AlarmStore.scheduleAll(ctx)
    }
  }
}
