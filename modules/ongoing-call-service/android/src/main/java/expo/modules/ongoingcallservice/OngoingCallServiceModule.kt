package expo.modules.ongoingcallservice

import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class OngoingCallServiceModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("OngoingCallService")

    Function("isSupported") {
      true
    }

    AsyncFunction("start") { title: String, body: String, callId: String ->
      val intent = Intent(context, OngoingCallService::class.java).apply {
        action = OngoingCallService.ACTION_START
        putExtra(OngoingCallService.EXTRA_TITLE, title)
        putExtra(OngoingCallService.EXTRA_BODY, body)
        putExtra(OngoingCallService.EXTRA_CALL_ID, callId)
      }
      try {
        ContextCompat.startForegroundService(context, intent)
        true
      } catch (_: Exception) {
        false
      }
    }

    AsyncFunction("update") { title: String, body: String, callId: String ->
      val intent = Intent(context, OngoingCallService::class.java).apply {
        action = OngoingCallService.ACTION_UPDATE
        putExtra(OngoingCallService.EXTRA_TITLE, title)
        putExtra(OngoingCallService.EXTRA_BODY, body)
        putExtra(OngoingCallService.EXTRA_CALL_ID, callId)
      }
      try {
        context.startService(intent)
        true
      } catch (_: Exception) {
        false
      }
    }

    AsyncFunction("stop") {
      val intent = Intent(context, OngoingCallService::class.java).apply {
        action = OngoingCallService.ACTION_STOP
      }
      try {
        context.startService(intent)
        true
      } catch (_: Exception) {
        try {
          context.stopService(Intent(context, OngoingCallService::class.java))
        } catch (_: Exception) {
          // Ignore
        }
        false
      }
    }
  }
}
