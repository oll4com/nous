package expo.modules.noussentry

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import io.sentry.Breadcrumb
import io.sentry.SentryEvent
import io.sentry.protocol.App
import io.sentry.protocol.DebugMeta
import io.sentry.protocol.Device
import io.sentry.protocol.Mechanism
import io.sentry.protocol.OperatingSystem
import io.sentry.protocol.SentryException
import io.sentry.protocol.SentryStackFrame
import io.sentry.protocol.SentryStackTrace
import io.sentry.react.RNSentrySDK
import java.util.Collections

// Sentry (plan clipboard:vK0t_Fa5yrBR step 6): the JS beforeSend never sees what Android's SDK captures itself (a Java crash, an ANR,
// an NDK crash read at the next start), so the same allowlist as src/lib/sentry-scrub.ts runs here. It is set before the SDK starts,
// so no stored report of the last run is sent before it.
class NousSentryModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("NousSentry")

    AsyncFunction("start") { dsn: String, environment: String, service: String ->
      val context = appContext.reactContext?.applicationContext ?: throw IllegalStateException("No context")
      RNSentrySDK.init(context) { options ->
        options.dsn = dsn
        options.environment = environment
        options.isSendDefaultPii = false
        options.isAttachScreenshot = false
        options.isAttachViewHierarchy = false
        options.isEnableNdk = true
        options.isAnrEnabled = true
        options.isEnableAutoSessionTracking = true
        options.setBeforeSend { event, _ -> scrub(event, service) }
        options.setBeforeBreadcrumb { crumb, _ -> if (crumb.category == "navigation") Breadcrumb(crumb.timestamp).apply { category = "navigation" } else null }
      }
    }
  }
}

private val className = Regex("^[A-Za-z0-9_.$]+$")
private val bundleFile = Regex("^app:///[A-Za-z0-9_.-]+\\.bundle$")
private val functionName = Regex("^[A-Za-z0-9_.$<>?@:\\[\\]-]{1,200}$")
private val address = Regex("^0x[0-9a-fA-F]{1,16}$")

/** Keeps the code location only: what crashed where, on which phone model and app version; every free text and identifier goes. */
internal fun scrub(event: SentryEvent, service: String): SentryEvent {
  event.setMessage(null)
  event.setLogger(null)
  event.setThreads(null)
  event.setTransaction(null)
  event.setFingerprints(null)
  event.setModules(null)
  event.setUnknown(null)
  event.setRequest(null)
  event.setUser(null)
  event.setServerName(null)
  event.setExtras(null)
  event.setTags(hashMapOf("service" to service))
  event.setBreadcrumbs(event.breadcrumbs?.filter { it.category == "navigation" }?.map { Breadcrumb(it.timestamp).apply { category = "navigation" } })
  event.setExceptions(event.exceptions?.map { raw ->
    SentryException().apply {
      type = raw.type?.takeIf(className::matches) ?: "Error"
      value = "[Filtered]"
      module = raw.module?.takeIf(className::matches)
      threadId = raw.threadId
      raw.mechanism?.let { from -> mechanism = Mechanism().apply { type = from.type?.takeIf(className::matches); setHandled(from.isHandled) } }
      raw.stacktrace?.let { from -> stacktrace = SentryStackTrace(from.frames?.map(::frame)).apply { snapshot = from.snapshot } }
    }
  })
  val contexts = event.contexts
  val device = contexts.device?.let { from -> Device().apply { model = from.model; family = from.family; archs = from.archs } }
  val os = contexts.operatingSystem?.let { from -> OperatingSystem().apply { name = from.name; version = from.version } }
  val app = contexts.app?.let { from -> App().apply { appVersion = from.appVersion; appBuild = from.appBuild } }
  Collections.list(contexts.keys()).forEach { contexts.remove(it) }
  device?.let(contexts::setDevice)
  os?.let(contexts::setOperatingSystem)
  app?.let(contexts::setApp)
  // The images map addresses and R8 names back to code (symbols); they carry no app data.
  event.setDebugMeta(event.debugMeta?.let { from -> DebugMeta().apply { images = from.images } })
  return event
}

private fun frame(from: SentryStackFrame) = SentryStackFrame().apply {
  filename = from.filename?.takeIf { bundleFile.matches(it) || className.matches(it) }
  module = from.module?.takeIf(className::matches)
  function = from.function?.takeIf(functionName::matches)
  lineno = from.lineno
  colno = from.colno
  setInApp(from.isInApp)
  // An NDK frame's address is all its symbols need.
  instructionAddr = from.instructionAddr?.takeIf(address::matches)
}
