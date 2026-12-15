package expo.modules.nousdecidekey

import android.content.pm.PackageManager
import android.os.Build
import android.os.Debug
import android.security.NetworkSecurityPolicy
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyProperties
import android.security.keystore.StrongBoxUnavailableException
import android.util.Base64
import android.view.WindowManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import com.google.android.play.core.integrity.IntegrityManagerFactory
import com.google.android.play.core.integrity.StandardIntegrityManager.PrepareIntegrityTokenRequest
import com.google.android.play.core.integrity.StandardIntegrityManager.StandardIntegrityTokenProvider
import com.google.android.play.core.integrity.StandardIntegrityManager.StandardIntegrityTokenRequest
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.security.MessageDigest
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.ProviderException
import java.security.Signature
import java.security.spec.ECGenParameterSpec

private const val FLAGS = Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP
private fun b64(bytes: ByteArray) = Base64.encodeToString(bytes, FLAGS)
private fun unb64(text: String) = Base64.decode(text, FLAGS)
private fun keyStore() = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

/**
 * The decide key of a paired SpaceApp (Nous Pro phase 1c, contract §4): P-256 for signing, in StrongBox when the phone has it (else
 * the TEE), a strong biometric on every use with no time window, and Android Key Attestation over the pairing's handshake hash, so
 * SpaceApp can check where the key lives and which app made it. The private key never leaves the Keystore.
 */
class NousDecideKeyModule : Module() {
  // The prepared Play Integrity provider for one Cloud project, kept warm between requests; dropped on any failure so the next one prepares again.
  private var integrityProvider: Pair<Long, StandardIntegrityTokenProvider>? = null

  override fun definition() = ModuleDefinition {
    Name("NousDecideKey")

    // MASVS L2 (SpaceApp be031ca0ab): a Play Integrity standard token whose requestHash binds it to one pairing or one signed answer.
    AsyncFunction("integrityToken") { cloudProjectNumber: String, requestHash: String, promise: Promise ->
      val context = appContext.reactContext
      val project = cloudProjectNumber.toLongOrNull()
      if (context == null || project == null) {
        promise.reject(CodedException("E_INTEGRITY", "No app context or Cloud project number.", null))
        return@AsyncFunction
      }
      val failed = { error: Exception -> integrityProvider = null; promise.reject(CodedException("E_INTEGRITY", error.message ?: "Play Integrity failed.", error)) }
      val request = { provider: StandardIntegrityTokenProvider ->
        provider.request(StandardIntegrityTokenRequest.builder().setRequestHash(requestHash).build())
          .addOnSuccessListener { promise.resolve(it.token()) }
          .addOnFailureListener { failed(it) }
      }
      val warm = integrityProvider?.takeIf { it.first == project }?.second
      if (warm != null) request(warm)
      else IntegrityManagerFactory.createStandard(context).prepareIntegrityToken(PrepareIntegrityTokenRequest.builder().setCloudProjectNumber(project).build())
        .addOnSuccessListener { provider -> integrityProvider = project to provider; request(provider) }
        .addOnFailureListener { failed(it) }
    }

    AsyncFunction("create") { alias: String, challenge: String ->
      val store = keyStore()
      if (store.containsAlias(alias)) store.deleteEntry(alias)
      fun spec(strongBox: Boolean): KeyGenParameterSpec {
        val builder = KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_SIGN)
          .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
          .setDigests(KeyProperties.DIGEST_SHA256)
          .setUserAuthenticationRequired(true)
          // Review A4: a new fingerprint or face makes the key unusable (the default too, set so it cannot drift); pair again then.
          .setInvalidatedByBiometricEnrollment(true)
          .setAttestationChallenge(unb64(challenge))
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) builder.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
        if (strongBox && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) builder.setIsStrongBoxBacked(true)
        return builder.build()
      }
      val generator = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore")
      try {
        generator.initialize(spec(true))
        generator.generateKeyPair()
      } catch (error: Exception) {
        // No StrongBox on this phone: the TEE instead (the contract's retry on StrongBoxUnavailableException).
        val noStrongBox = (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && (error is StrongBoxUnavailableException || error.cause is StrongBoxUnavailableException)) || error is ProviderException
        if (!noStrongBox) throw error
        generator.initialize(spec(false))
        generator.generateKeyPair()
      }
      val chain = store.getCertificateChain(alias) ?: throw CodedException("E_NO_ATTESTATION", "This phone gave no attestation for the key.", null)
      mapOf("spki" to b64(chain[0].publicKey.encoded), "chain" to chain.map { b64(it.encoded) })
    }

    AsyncFunction("sign") { alias: String, data: String, title: String, subtitle: String, promise: Promise ->
      val activity = appContext.currentActivity as? FragmentActivity
      if (activity == null) {
        promise.reject(CodedException("E_NO_ACTIVITY", "Open Nous to sign.", null))
        return@AsyncFunction
      }
      val key = keyStore().getKey(alias, null) as? PrivateKey
      if (key == null) {
        promise.reject(CodedException("E_NO_KEY", "This phone's decide key is gone. Pair it again.", null))
        return@AsyncFunction
      }
      val signature = Signature.getInstance("SHA256withECDSA").apply { initSign(key) }
      val prompt = BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), object : BiometricPrompt.AuthenticationCallback() {
        override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
          try {
            val signer = result.cryptoObject?.signature ?: throw IllegalStateException("No signature object")
            signer.update(unb64(data))
            promise.resolve(b64(signer.sign()))
          } catch (error: Exception) {
            promise.reject(CodedException("E_SIGN", error.message ?: "The answer could not be signed.", error))
          }
        }
        override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
          promise.reject(CodedException("E_CANCELLED", errString.toString(), null))
        }
      })
      val info = BiometricPrompt.PromptInfo.Builder()
        .setTitle(title)
        // Review A6: the answer this signature covers, so the operator sees what they confirm.
        .setSubtitle(subtitle)
        .setDescription("Confirm with your fingerprint or face to send this answer")
        .setNegativeButtonText("Cancel")
        .setAllowedAuthenticators(BIOMETRIC_STRONG)
        .build()
      prompt.authenticate(info, BiometricPrompt.CryptoObject(signature))
    }.runOnQueue(Queues.MAIN)

    // FLAG_SECURE while a SpaceApp is paired over the channel (plan clipboard:kTV3y2lwO-99 step 4): no screenshots, recordings or Recents thumbnail.
    AsyncFunction("secureScreen") { on: Boolean ->
      val window = appContext.currentActivity?.window ?: return@AsyncFunction
      if (on) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE) else window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }.runOnQueue(Queues.MAIN)

    // Review A7 (warn only): where the decide key lives and whether a new biometric voids it; null without the key.
    AsyncFunction("keyFacts") { alias: String ->
      val key = keyStore().getKey(alias, null) as? PrivateKey ?: return@AsyncFunction null
      val info = KeyFactory.getInstance(key.algorithm, "AndroidKeyStore").getKeySpec(key, KeyInfo::class.java)
      @Suppress("DEPRECATION")
      val hardware = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) info.securityLevel != KeyProperties.SECURITY_LEVEL_SOFTWARE else info.isInsideSecureHardware
      mapOf("hardware" to hardware, "invalidatedByBiometricEnrollment" to info.isInvalidatedByBiometricEnrollment)
    }

    // shortcut: su on the usual paths or a test-keys build only (no Play Integrity), enough for a warning; use Play Integrity if decide must refuse.
    Function("rooted") {
      Build.TAGS?.contains("test-keys") == true || listOf("/system/bin/su", "/system/xbin/su", "/sbin/su", "/system/sbin/su", "/vendor/bin/su", "/su/bin/su", "/data/adb/magisk")
        .any { File(it).exists() }
    }

    // MASVS RESILIENCE-2/4, warn only (src/lib/phone-risk.ts): the APK's signing certificate, a debugger, Frida's agent in this process.
    Function("tamper") {
      val context = appContext.reactContext
      val digest = context?.let { ctx ->
        val certs = if (Build.VERSION.SDK_INT >= 28) ctx.packageManager.getPackageInfo(ctx.packageName, PackageManager.GET_SIGNING_CERTIFICATES).signingInfo?.apkContentsSigners
          else @Suppress("DEPRECATION") ctx.packageManager.getPackageInfo(ctx.packageName, PackageManager.GET_SIGNATURES).signatures
        certs?.firstOrNull()?.toByteArray()?.let { der -> MessageDigest.getInstance("SHA-256").digest(der).joinToString("") { "%02x".format(it) } }
      }
      val hooked = runCatching { File("/proc/self/maps").useLines { lines -> lines.any { it.contains("frida", true) || it.contains("gum-js", true) } } }.getOrDefault(false) ||
        (File("/proc/self/task").listFiles() ?: emptyArray()).any { task -> runCatching { File(task, "comm").readText() }.getOrDefault("").let { it.contains("gum-js") || it.contains("frida", true) } }
      mapOf("signer" to digest, "debugger" to (Debug.isDebuggerConnected() || Debug.waitingForDebugger()), "hooked" to hooked)
    }

    // NETWORK-1: a release build allows no http:// at all (no usesCleartextTraffic); only lab builds do.
    Function("cleartextAllowed") { NetworkSecurityPolicy.getInstance().isCleartextTrafficPermitted }

    AsyncFunction("remove") { alias: String ->
      val store = keyStore()
      if (store.containsAlias(alias)) store.deleteEntry(alias)
    }
  }
}
