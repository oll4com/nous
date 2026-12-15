package expo.modules.nousmediasession

import android.content.Context
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

// Leaving the app hides its window; a WebView inside then marks its page hidden, and Chromium pauses the YouTube video and does not
// play it again until the app is back (operator nous_msg:62ac06b9, VM222 0.4.1). Its children are told the window stays shown, so
// YouTube's sound goes on outside the app like the radio's; the media service keeps the process alive meanwhile.
class NousKeepShownView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  override fun dispatchWindowVisibilityChanged(visibility: Int) = super.dispatchWindowVisibilityChanged(View.VISIBLE)

  // React Native holds view commands such as injectJavaScript while the app is out of sight (VM222 0.4.2: the notification's
  // Pause did nothing until the app was back), so the notification's controls run their script in the page here, at once.
  fun run(script: String) = webView(this)?.evaluateJavascript(script, null)

  private fun webView(view: View): WebView? = when (view) {
    is WebView -> view
    is ViewGroup -> (0 until view.childCount).firstNotNullOfOrNull { webView(view.getChildAt(it)) }
    else -> null
  }
}
