package expo.modules.nousalarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.UserManager
import org.json.JSONObject
import java.util.Calendar
import java.util.TimeZone

/** One alarm as SpaceApp's /api/alarms gives it (contracts alarms.ts). */
data class Alarm(
  val id: String, val label: String, val hour: Int, val minute: Int, val days: List<Int>, val date: String?,
  val zone: String, val sound: String, val snooze: Int, val enabled: Boolean,
)

/**
 * The phone's copy of the alarms and their AlarmManager schedule (plan clipboard:oqnxOPjB5ppG). Kept in SharedPreferences, so the boot,
 * update and time-change broadcasts schedule them again without the app's JavaScript.
 */
object AlarmStore {
  const val ACTION_RING = "expo.modules.nousalarm.RING"
  private const val PREFS = "nous_alarms"

  /**
   * Device-protected storage: a phone with a PIN that restarted can read it before its first unlock (direct boot), so
   * LOCKED_BOOT_COMPLETED schedules and the alarm rings while nobody has unlocked yet (operator 29/11). 0.1.12 kept it in credential storage: moved once.
   */
  private fun prefs(ctx: Context): android.content.SharedPreferences {
    val device = ctx.createDeviceProtectedStorageContext()
    val store = device.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    if (!store.contains("payload") && ctx.getSystemService(UserManager::class.java).isUserUnlocked && device.moveSharedPreferencesFrom(ctx, PREFS))
      return device.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    return store
  }

  /** The list and the ring screen's words, as the app handed them over: {alarms: [...], labels: {...}}. */
  fun save(ctx: Context, json: String) { JSONObject(json); prefs(ctx).edit().putString("payload", json).commit() }

  private fun payload(ctx: Context) = runCatching { JSONObject(prefs(ctx).getString("payload", null) ?: "{}") }.getOrDefault(JSONObject())

  fun label(ctx: Context, key: String, fallback: String): String = payload(ctx).optJSONObject("labels")?.optString(key)?.takeIf { it.isNotEmpty() } ?: fallback

  fun alarms(ctx: Context): List<Alarm> {
    val list = payload(ctx).optJSONArray("alarms") ?: return emptyList()
    return (0 until list.length()).mapNotNull { index ->
      val item = list.optJSONObject(index) ?: return@mapNotNull null
      val time = item.optString("time").split(":")
      if (time.size != 2) return@mapNotNull null
      val days = item.optJSONArray("days")?.let { array -> (0 until array.length()).map { array.optInt(it) } } ?: emptyList()
      Alarm(item.optString("id"), item.optString("label"), time[0].toIntOrNull() ?: return@mapNotNull null, time[1].toIntOrNull() ?: return@mapNotNull null,
        days, item.optString("date").takeIf { it.length == 10 && !item.isNull("date") }, item.optString("timeZone", TimeZone.getDefault().id),
        item.optString("sound", "alarm"), item.optInt("snoozeMinutes", 10), item.optBoolean("enabled", true))
    }
  }

  fun find(ctx: Context, id: String) = alarms(ctx).firstOrNull { it.id == id }

  /** The first ring strictly after `after`, read in the alarm's own zone (the same rule as the contracts' alarmNextRing). */
  fun nextRing(alarm: Alarm, after: Long): Long? {
    val zone = TimeZone.getTimeZone(alarm.zone)
    if (alarm.days.isEmpty() && alarm.date != null) {
      val parts = alarm.date.split("-").mapNotNull { it.toIntOrNull() }
      if (parts.size != 3) return null
      val at = Calendar.getInstance(zone).apply { clear(); set(parts[0], parts[1] - 1, parts[2], alarm.hour, alarm.minute, 0) }.timeInMillis
      return if (at > after) at else null
    }
    for (k in 0..8) {
      val day = Calendar.getInstance(zone).apply { timeInMillis = after; add(Calendar.DAY_OF_YEAR, k) }
      day.set(Calendar.HOUR_OF_DAY, alarm.hour); day.set(Calendar.MINUTE, alarm.minute); day.set(Calendar.SECOND, 0); day.set(Calendar.MILLISECOND, 0)
      if (alarm.days.isNotEmpty() && !alarm.days.contains(day.get(Calendar.DAY_OF_WEEK) - 1)) continue
      if (day.timeInMillis > after) return day.timeInMillis
    }
    return null
  }

  private fun ringIntent(ctx: Context, id: String, ringsAt: Long, snooze: Boolean): PendingIntent {
    // The data names the alarm, so each alarm (and its snooze) has its own PendingIntent.
    val intent = Intent(ctx, AlarmReceiver::class.java).setAction(ACTION_RING).setData(Uri.parse("nousalarm://${if (snooze) "snooze" else "ring"}/${Uri.encode(id)}"))
      .putExtra("alarmId", id).putExtra("ringsAt", ringsAt)
    return PendingIntent.getBroadcast(ctx, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  fun exactAllowed(ctx: Context): Boolean = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || ctx.getSystemService(AlarmManager::class.java).canScheduleExactAlarms()

  private fun set(ctx: Context, at: Long, operation: PendingIntent) {
    val manager = ctx.getSystemService(AlarmManager::class.java)
    if (exactAllowed(ctx)) {
      // An alarm clock: exact, rings in Doze, and Android shows it as the next alarm in the status bar.
      val show = PendingIntent.getActivity(ctx, 0, ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: Intent(), PendingIntent.FLAG_IMMUTABLE)
      manager.setAlarmClock(AlarmManager.AlarmClockInfo(at, show), operation)
    } else {
      // shortcut: without the exact-alarm permission Android may ring up to minutes late; the Alarms screen asks for it.
      manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, operation)
    }
  }

  /** Schedules each alarm's next ring and cancels the ones no longer on the list; answers the scheduled times by id. */
  fun scheduleAll(ctx: Context): Map<String, Long> {
    val manager = ctx.getSystemService(AlarmManager::class.java)
    val store = prefs(ctx)
    val now = System.currentTimeMillis()
    val scheduled = mutableMapOf<String, Long>()
    for (alarm in alarms(ctx)) {
      if (!alarm.enabled) continue
      // Never the ring that just went off once more (a receiver may run a moment before its time).
      val next = nextRing(alarm, maxOf(now, store.getLong("rang:${alarm.id}", 0L))) ?: continue
      set(ctx, next, ringIntent(ctx, alarm.id, next, false))
      scheduled[alarm.id] = next
    }
    val before = store.getStringSet("ids", emptySet()) ?: emptySet()
    for (gone in before - scheduled.keys) manager.cancel(ringIntent(ctx, gone, 0, false))
    store.edit().putStringSet("ids", scheduled.keys.toSet()).apply { scheduled.forEach { (id, at) -> putLong("next:$id", at) } }.commit()
    return scheduled
  }

  fun markRang(ctx: Context, id: String, ringsAt: Long) { prefs(ctx).edit().putLong("rang:$id", ringsAt).commit() }

  /** True when this phone scheduled or already rang this alarm at this time (SpaceApp's own ring for it is then dropped). */
  fun handled(ctx: Context, id: String, ringsAt: Long): Boolean {
    val store = prefs(ctx)
    return store.getLong("next:$id", -1L) == ringsAt || store.getLong("rang:$id", -1L) >= ringsAt
  }

  fun snooze(ctx: Context, id: String) {
    val minutes = find(ctx, id)?.snooze ?: 10
    val at = System.currentTimeMillis() + minutes * 60_000L
    set(ctx, at, ringIntent(ctx, id, at, true))
  }
}
