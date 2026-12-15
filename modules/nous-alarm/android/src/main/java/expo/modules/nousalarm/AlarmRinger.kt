package expo.modules.nousalarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build

/**
 * The ring: a high-priority alarm notification whose full-screen intent opens RingActivity over the lock screen, its sound on the alarm
 * stream repeating (FLAG_INSISTENT) until Dismiss, Snooze or ten minutes. One channel per sound: a channel's sound is fixed once made.
 */
object AlarmRinger {
  const val ACTION_DISMISS = "expo.modules.nousalarm.DISMISS"
  const val ACTION_SNOOZE = "expo.modules.nousalarm.SNOOZE"
  private const val RING_MS = 10 * 60_000L

  fun code(id: String) = id.hashCode()

  private fun channel(ctx: Context, sound: String): String {
    val id = "nous_alarm_$sound"
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return id
    val manager = ctx.getSystemService(NotificationManager::class.java)
    if (manager.getNotificationChannel(id) != null) return id
    val type = when (sound) { "ringtone" -> RingtoneManager.TYPE_RINGTONE; "notification" -> RingtoneManager.TYPE_NOTIFICATION; else -> RingtoneManager.TYPE_ALARM }
    val name = AlarmStore.label(ctx, "channel", "Alarms") + if (sound == "alarm") "" else " · $sound"
    manager.createNotificationChannel(NotificationChannel(id, name, NotificationManager.IMPORTANCE_HIGH).apply {
      if (sound == "vibrate") setSound(null, null)
      else setSound(RingtoneManager.getDefaultUri(type) ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),
        AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
      enableVibration(true)
      vibrationPattern = longArrayOf(0, 800, 600, 800, 600)
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      setBypassDnd(true)
    })
    return id
  }

  private fun action(ctx: Context, action: String, id: String): PendingIntent =
    PendingIntent.getBroadcast(ctx, 0, Intent(ctx, AlarmReceiver::class.java).setAction(action).setData(Uri.parse("nousalarm://${action.substringAfterLast('.')}/${Uri.encode(id)}"))
      .putExtra("alarmId", id), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

  fun ringIntent(ctx: Context, id: String, ringsAt: Long): Intent =
    Intent(ctx, RingActivity::class.java).setData(Uri.parse("nousalarm://screen/${Uri.encode(id)}")).putExtra("alarmId", id).putExtra("ringsAt", ringsAt)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_USER_ACTION)

  fun ring(ctx: Context, id: String, ringsAt: Long) {
    val alarm = AlarmStore.find(ctx, id)
    val time = alarm?.let { "%02d:%02d".format(it.hour, it.minute) } ?: ""
    val title = listOf(time, alarm?.label ?: "").filter { it.isNotBlank() }.joinToString(" · ").ifBlank { AlarmStore.label(ctx, "alarm", "Alarm") }
    val screen = PendingIntent.getActivity(ctx, 0, ringIntent(ctx, id, ringsAt), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val icon = ctx.resources.getIdentifier("notification_icon", "drawable", ctx.packageName).takeIf { it != 0 } ?: ctx.applicationInfo.icon
    val snoozeText = AlarmStore.label(ctx, "snooze", "Snooze {minutes} min").replace("{minutes}", (alarm?.snooze ?: 10).toString())
    @Suppress("DEPRECATION")
    val builder = (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(ctx, channel(ctx, alarm?.sound ?: "alarm")) else Notification.Builder(ctx).setPriority(Notification.PRIORITY_MAX))
    val notification = builder.setSmallIcon(icon).setContentTitle(title).setContentText(AlarmStore.label(ctx, "alarm", "Alarm"))
      .setCategory(Notification.CATEGORY_ALARM).setVisibility(Notification.VISIBILITY_PUBLIC).setOngoing(true).setAutoCancel(false)
      .setFullScreenIntent(screen, true).setContentIntent(screen)
      .addAction(Notification.Action.Builder(Icon.createWithResource(ctx, icon), snoozeText, action(ctx, ACTION_SNOOZE, id)).build())
      .addAction(Notification.Action.Builder(Icon.createWithResource(ctx, icon), AlarmStore.label(ctx, "dismiss", "Dismiss"), action(ctx, ACTION_DISMISS, id)).build())
      .apply { if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) setTimeoutAfter(RING_MS) }
      .build()
    notification.flags = notification.flags or Notification.FLAG_INSISTENT
    ctx.getSystemService(NotificationManager::class.java).notify(code(id), notification)
    // On an unlocked screen in use Android shows the heads-up instead of the full-screen intent; the ring screen opens from it.
  }

  fun stop(ctx: Context, id: String) { ctx.getSystemService(NotificationManager::class.java).cancel(code(id)) }
}
