package expo.modules.nousmediasession

import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class NowPlaying : Record {
  @Field var title: String = ""
  @Field var artist: String = ""
  @Field var artwork: String? = null
  @Field var playing: Boolean = false
  @Field var canPrevious: Boolean = false
  @Field var canNext: Boolean = false
}

// The Media tab's sound outside the app (operator nous_msg:b366ac76, 15/11): the notification, lock screen and headset buttons send their
// command to JS, which drives the player; JS reports what plays back through update().
class NousMediaSessionModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("NousMediaSession")
    Events("onCommand")

    OnCreate { NousMediaService.onCommand = { command -> sendEvent("onCommand", mapOf("command" to command)) } }
    OnDestroy {
      NousMediaService.onCommand = null
      appContext.reactContext?.let { NousMediaService.stop(it) }
    }

    Function("update") { now: NowPlaying ->
      val context = appContext.reactContext ?: return@Function
      NousMediaService.update(context, NousMediaService.State(now.title, now.artist, now.artwork, now.playing, now.canPrevious, now.canNext))
    }
    Function("stop") { appContext.reactContext?.let { NousMediaService.stop(it) } }

    View(NousKeepShownView::class) {
      AsyncFunction("run") { view: NousKeepShownView, script: String -> view.run(script); Unit }.runOnQueue(Queues.MAIN)
    }
  }
}
