package expo.modules.nouswireguard

import android.app.Activity
import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.VpnService
import com.wireguard.android.backend.BackendException
import com.wireguard.android.backend.GoBackend
import com.wireguard.android.backend.Tunnel
import com.wireguard.config.BadConfigException
import com.wireguard.config.Config
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val VPN_PERMISSION_REQUEST = 51820

/**
 * The app's one WireGuard tunnel on the official tunnel library (GoBackend over VpnService). The config arrives already
 * mapped by the app (src/lib/wireguard.ts toNativeConfig): routes are its AllowedIPs, and IncludedApplications keeps it to Nous unless the operator sends the whole phone.
 */
class NousWireguardModule : Module() {
  private val context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()
  private val backend get() = shared(context)
  private var permission: Promise? = null
  private var lastError: String? = null

  // One backend and tunnel per process (13/12): a module made again by a JS reload had its own GoBackend, which saw the running
  // tunnel as DOWN, so Disconnect did nothing and only another VPN app could take it down.
  companion object {
    private var backendOnce: GoBackend? = null
    private var current: NousWireguardModule? = null
    private val tunnel = object : Tunnel {
      override fun getName() = "nous"
      override fun onStateChange(newState: Tunnel.State) {
        current?.sendEvent("onStateChange", mapOf("state" to newState.name))
      }
    }
    @Synchronized private fun shared(context: android.content.Context) =
      backendOnce ?: GoBackend(context.applicationContext).also { backendOnce = it }
  }

  override fun definition() = ModuleDefinition {
    Name("NousWireguard")
    Events("onStateChange")
    OnCreate { current = this@NousWireguardModule }
    OnDestroy { if (current === this@NousWireguardModule) current = null }

    // Whether this app may already run a VPN, without asking (the automatic fallback never opens Android's dialog).
    AsyncFunction("hasPermission") { VpnService.prepare(context) == null }

    // Android asks once whether this app may run a VPN; true when it already may.
    AsyncFunction("requestPermission") { promise: Promise ->
      val intent = VpnService.prepare(context)
      if (intent == null) {
        promise.resolve(true)
        return@AsyncFunction
      }
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject(CodedException("E_NO_ACTIVITY", "Open Nous to allow the VPN.", null))
        return@AsyncFunction
      }
      permission?.resolve(false)
      permission = promise
      activity.startActivityForResult(intent, VPN_PERMISSION_REQUEST)
    }.runOnQueue(Queues.MAIN)

    OnActivityResult { _, payload ->
      if (payload.requestCode != VPN_PERMISSION_REQUEST) return@OnActivityResult
      permission?.resolve(payload.resultCode == Activity.RESULT_OK)
      permission = null
    }

    AsyncFunction("connect") { config: String ->
      lastError = null
      try {
        backend.setState(tunnel, Tunnel.State.UP, Config.parse(config.byteInputStream()))
      } catch (error: Exception) {
        lastError = describe(error)
        throw CodedException("E_WIREGUARD", lastError, error)
      }
      status()
    }

    AsyncFunction("disconnect") {
      backend.setState(tunnel, Tunnel.State.DOWN, null)
      status()
    }

    AsyncFunction("status") { status() }

    AsyncFunction("resolve") { host: String -> java.net.InetAddress.getAllByName(host).mapNotNull { it.hostAddress } }

    // The phone's own network for the diagnostic log (Settings › Diagnostics): its transports, and whether Android found internet on it.
    AsyncFunction("network") {
      val manager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
      val caps = manager.activeNetwork?.let { manager.getNetworkCapabilities(it) }
      val names = mapOf(NetworkCapabilities.TRANSPORT_WIFI to "wifi", NetworkCapabilities.TRANSPORT_CELLULAR to "cellular",
        NetworkCapabilities.TRANSPORT_ETHERNET to "ethernet", NetworkCapabilities.TRANSPORT_VPN to "vpn")
      mapOf(
        "connected" to (caps != null),
        "transports" to names.filterKeys { caps?.hasTransport(it) == true }.values.toList(),
        "validated" to (caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true)
      )
    }
  }

  private fun status(): Map<String, Any?> {
    val state = backend.getState(tunnel)
    val stats = if (state == Tunnel.State.UP) backend.getStatistics(tunnel) else null
    val handshake = stats?.peers()?.maxOfOrNull { stats.peer(it)?.latestHandshakeEpochMillis() ?: 0L }?.takeIf { it > 0 }
    return mapOf(
      "state" to state.name,
      "rxBytes" to (stats?.totalRx() ?: 0L).toDouble(),
      "txBytes" to (stats?.totalTx() ?: 0L).toDouble(),
      "lastHandshakeAt" to handshake?.toDouble(),
      "error" to lastError
    )
  }

  private fun describe(error: Exception): String = when (error) {
    is BackendException -> when (error.reason) {
      BackendException.Reason.VPN_NOT_AUTHORIZED -> "Android has not allowed Nous to run a VPN."
      BackendException.Reason.DNS_RESOLUTION_FAILURE -> "The peer endpoint's name could not be resolved."
      BackendException.Reason.UNABLE_TO_START_VPN -> "Android could not start the VPN service."
      BackendException.Reason.TUN_CREATION_ERROR -> "Android refused to create the tunnel; another always-on VPN may hold it."
      else -> "The tunnel could not start (${error.reason})."
    }
    is BadConfigException -> "The config is not valid: ${error.section} ${error.location} ${error.reason}."
    else -> error.message ?: "The tunnel could not start."
  }
}
