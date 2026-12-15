package expo.modules.nousalarm

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Alarms for the app's JavaScript (plan clipboard:oqnxOPjB5ppG): hand over the list, read what Android allows, open its settings, ring a missed one. */
class NousAlarmModule : Module() {
  private val context: Context get() = appContext.reactContext ?: throw IllegalStateException("The app is not running")

  override fun definition() = ModuleDefinition {
    Name("NousAlarm")

    // {alarms, labels} as JSON; answers each scheduled alarm's next ring (epoch ms) by id.
    Function("sync") { json: String ->
      AlarmStore.save(context, json)
      AlarmStore.scheduleAll(context).mapValues { it.value.toDouble() }
    }

    Function("status") {
      val notifications = context.getSystemService(NotificationManager::class.java)
      mapOf(
        "exact" to AlarmStore.exactAllowed(context),
        "notifications" to notifications.areNotificationsEnabled(),
        "fullScreen" to (Build.VERSION.SDK_INT < 34 || notifications.canUseFullScreenIntent()),
      )
    }

    // exact | fullScreen | notifications: the system page where the operator allows it.
    Function("openSettings") { which: String ->
      val pkg = Uri.parse("package:${context.packageName}")
      val intent = when {
        which == "exact" && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkg)
        which == "fullScreen" && Build.VERSION.SDK_INT >= 34 -> Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, pkg)
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.O -> Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
        else -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)
      }
      context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    Function("handled") { id: String, ringsAt: Double -> AlarmStore.handled(context, id, ringsAt.toLong()) }

    // A ring this phone never scheduled (the alarm came after its last sync): ring it now, once.
    Function("ringNow") { id: String, ringsAt: Double ->
      if (AlarmStore.handled(context, id, ringsAt.toLong())) return@Function false
      AlarmStore.markRang(context, id, ringsAt.toLong())
      AlarmRinger.ring(context, id, ringsAt.toLong())
      true
    }
  }
}
