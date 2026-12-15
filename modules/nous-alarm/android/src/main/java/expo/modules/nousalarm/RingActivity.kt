package expo.modules.nousalarm

import android.app.Activity
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/** The ring screen over the lock screen: the time, the label, Snooze and Dismiss, in the Nous app's dark colours. */
class RingActivity : Activity() {
  private lateinit var alarmId: String

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    alarmId = intent.getStringExtra("alarmId") ?: return finish()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) { setShowWhenLocked(true); setTurnScreenOn(true) }
    else @Suppress("DEPRECATION") window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    val alarm = AlarmStore.find(this, alarmId)
    val dp = { value: Int -> TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value.toFloat(), resources.displayMetrics).toInt() }
    val text = { value: String, size: Float, color: Int -> TextView(this).apply { this.text = value; textSize = size; setTextColor(color); gravity = Gravity.CENTER } }
    val button = { label: String, fill: Int, ink: Int, onPress: () -> Unit -> Button(this).apply {
      this.text = label; textSize = 20f; isAllCaps = false; setTextColor(ink); minHeight = dp(64); contentDescription = label
      background = GradientDrawable().apply { setColor(fill); cornerRadius = dp(32).toFloat() }
      setOnClickListener { onPress() }
    } }
    val snooze = AlarmStore.label(this, "snooze", "Snooze {minutes} min").replace("{minutes}", (alarm?.snooze ?: 10).toString())
    setContentView(LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; setBackgroundColor(Color.parseColor("#141617")); setPadding(dp(32), dp(48), dp(32), dp(48))
      addView(text("⏰", 56f, Color.WHITE))
      addView(text(alarm?.let { "%02d:%02d".format(it.hour, it.minute) } ?: "", 72f, Color.WHITE).apply { typeface = Typeface.create("sans-serif-light", Typeface.NORMAL) })
      addView(text(alarm?.label?.ifBlank { null } ?: AlarmStore.label(this@RingActivity, "alarm", "Alarm"), 24f, Color.parseColor("#b8c0c8")).apply { setPadding(0, dp(8), 0, dp(56)) })
      val gap = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(16) }
      addView(button(snooze, Color.parseColor("#2a2f33"), Color.WHITE) { AlarmRinger.stop(this@RingActivity, alarmId); AlarmStore.snooze(this@RingActivity, alarmId); finish() }, gap)
      addView(button(AlarmStore.label(this@RingActivity, "dismiss", "Dismiss"), Color.parseColor("#61d2c3"), Color.parseColor("#0b1513")) { AlarmRinger.stop(this@RingActivity, alarmId); finish() }, gap)
    })
  }
}
