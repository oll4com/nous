package expo.modules.nousbilling

import com.android.billingclient.api.AcknowledgePurchaseParams
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.PurchasesUpdatedListener
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private class BillingFailed(result: BillingResult) : CodedException("BILLING_${result.responseCode}", "Google Play Billing answered ${result.responseCode}: ${result.debugMessage}", null)

private fun purchaseMap(purchase: Purchase) = mapOf(
  "purchaseToken" to purchase.purchaseToken,
  "productId" to (purchase.products.firstOrNull() ?: ""),
  "acknowledged" to purchase.isAcknowledged,
  "purchased" to (purchase.purchaseState == Purchase.PurchaseState.PURCHASED),
)

/**
 * Nous Pro's subscription through Google Play Billing (plan clipboard:kTV3y2lwO-99 phase 2b). The app only buys and acknowledges; the
 * purchase token goes to the licence service, which asks Play itself and signs the licence. Products, the purchase sheet and Restore.
 */
class NousBillingModule : Module() {
  private var client: BillingClient? = null
  // The one purchase sheet open at a time, answered by the purchases listener.
  private var pending: Pair<String, Promise>? = null

  private val listener = PurchasesUpdatedListener { result, purchases ->
    val (productId, promise) = pending ?: return@PurchasesUpdatedListener
    pending = null
    when (result.responseCode) {
      BillingClient.BillingResponseCode.OK -> {
        val purchase = purchases?.firstOrNull { it.products.contains(productId) }
        promise.resolve(purchase?.let(::purchaseMap))
      }
      BillingClient.BillingResponseCode.USER_CANCELED -> promise.resolve(null)
      else -> promise.reject(BillingFailed(result))
    }
  }

  /** A connected client, made once; Play reconnects it by itself after a drop. */
  private fun connected(promise: Promise, then: (BillingClient) -> Unit) {
    val ready = client
    if (ready != null && ready.isReady) return then(ready)
    val context = appContext.reactContext ?: return promise.reject(CodedException("NO_CONTEXT", "The app is not running.", null))
    val made = ready ?: BillingClient.newBuilder(context).setListener(listener)
      .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
      .enableAutoServiceReconnection().build().also { client = it }
    made.startConnection(object : BillingClientStateListener {
      override fun onBillingSetupFinished(result: BillingResult) {
        if (result.responseCode == BillingClient.BillingResponseCode.OK) then(made) else promise.reject(BillingFailed(result))
      }
      override fun onBillingServiceDisconnected() = Unit
    })
  }

  private fun details(billing: BillingClient, ids: List<String>, promise: Promise, then: (List<ProductDetails>) -> Unit) {
    val products = ids.map { QueryProductDetailsParams.Product.newBuilder().setProductId(it).setProductType(BillingClient.ProductType.SUBS).build() }
    billing.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(products).build()) { result, found ->
      if (result.responseCode == BillingClient.BillingResponseCode.OK) then(found.productDetailsList) else promise.reject(BillingFailed(result))
    }
  }

  override fun definition() = ModuleDefinition {
    Name("NousBilling")

    AsyncFunction("products") { ids: List<String>, promise: Promise ->
      connected(promise) { billing ->
        details(billing, ids, promise) { list ->
          promise.resolve(list.mapNotNull { product ->
            // Play lists only the offers this account may take: one whose first phase is free is the trial (plan step 6, 14 days), else the base plan.
            val offers = product.subscriptionOfferDetails ?: return@mapNotNull null
            val offer = offers.firstOrNull { it.pricingPhases.pricingPhaseList.let { phases -> phases.size > 1 && phases[0].priceAmountMicros == 0L } }
              ?: offers.firstOrNull() ?: return@mapNotNull null
            val phases = offer.pricingPhases.pricingPhaseList
            mapOf("id" to product.productId, "title" to product.name, "offerToken" to offer.offerToken,
              "price" to (phases.lastOrNull()?.formattedPrice ?: ""), "period" to (phases.lastOrNull()?.billingPeriod ?: ""),
              "trialPeriod" to phases.firstOrNull()?.takeIf { phases.size > 1 && it.priceAmountMicros == 0L }?.billingPeriod)
          })
        }
      }
    }

    AsyncFunction("buy") { productId: String, offerToken: String, promise: Promise ->
      val activity = appContext.currentActivity ?: return@AsyncFunction promise.reject(CodedException("NO_ACTIVITY", "Open Nous to buy.", null))
      if (pending != null) return@AsyncFunction promise.reject(CodedException("BUSY", "A purchase is already open.", null))
      connected(promise) { billing ->
        details(billing, listOf(productId), promise) { list ->
          val product = list.firstOrNull() ?: return@details promise.reject(CodedException("NO_PRODUCT", "Google Play does not offer $productId.", null))
          val params = BillingFlowParams.newBuilder().setProductDetailsParamsList(listOf(
            BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(product).setOfferToken(offerToken).build())).build()
          pending = productId to promise
          val result = billing.launchBillingFlow(activity, params)
          if (result.responseCode != BillingClient.BillingResponseCode.OK) { pending = null; promise.reject(BillingFailed(result)) }
        }
      }
    }

    AsyncFunction("acknowledge") { purchaseToken: String, promise: Promise ->
      connected(promise) { billing ->
        billing.acknowledgePurchase(AcknowledgePurchaseParams.newBuilder().setPurchaseToken(purchaseToken).build()) { result ->
          if (result.responseCode == BillingClient.BillingResponseCode.OK) promise.resolve(null) else promise.reject(BillingFailed(result))
        }
      }
    }

    AsyncFunction("owned") { promise: Promise ->
      connected(promise) { billing ->
        billing.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.SUBS).build()) { result, purchases ->
          if (result.responseCode == BillingClient.BillingResponseCode.OK) promise.resolve(purchases.map(::purchaseMap)) else promise.reject(BillingFailed(result))
        }
      }
    }
  }
}
