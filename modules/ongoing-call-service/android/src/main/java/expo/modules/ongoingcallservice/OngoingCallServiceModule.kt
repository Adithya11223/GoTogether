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

    Events("onNotificationEndCall")

    OnStartObserving {
      OngoingCallService.onEndCallListener = { callId ->
        sendEvent("onNotificationEndCall", mapOf("callId" to callId))
      }
    }

    OnStopObserving {
      OngoingCallService.onEndCallListener = null
    }

    Function("isSupported") {
      true
    }

    Function("getActiveCallId") {
      val prefs = context.getSharedPreferences(OngoingCallService.PREFS_NAME, Context.MODE_PRIVATE)
      prefs.getString(OngoingCallService.KEY_ACTIVE_CALL_ID, null)?.takeIf { it.isNotEmpty() }
    }

    Function("consumePendingEndCallId") {
      val prefs = context.getSharedPreferences(OngoingCallService.PREFS_NAME, Context.MODE_PRIVATE)
      val pending = prefs.getString(OngoingCallService.KEY_PENDING_END_CALL_ID, null)
      if (!pending.isNullOrEmpty()) {
        prefs.edit().remove(OngoingCallService.KEY_PENDING_END_CALL_ID).apply()
      }
      pending
    }

    AsyncFunction("start") { title: String, body: String, callId: String, startedAtMs: Double, isHeld: Boolean ->
      val intent = Intent(context, OngoingCallService::class.java).apply {
        action = OngoingCallService.ACTION_START
        putExtra(OngoingCallService.EXTRA_TITLE, title)
        putExtra(OngoingCallService.EXTRA_BODY, body)
        putExtra(OngoingCallService.EXTRA_CALL_ID, callId)
        putExtra(OngoingCallService.EXTRA_STARTED_AT_MS, startedAtMs.toLong())
        putExtra(OngoingCallService.EXTRA_IS_HELD, isHeld)
      }
      try {
        ContextCompat.startForegroundService(context, intent)
        true
      } catch (_: Exception) {
        false
      }
    }

    AsyncFunction("update") { title: String, body: String, callId: String, startedAtMs: Double, isHeld: Boolean ->
      val intent = Intent(context, OngoingCallService::class.java).apply {
        action = OngoingCallService.ACTION_UPDATE
        putExtra(OngoingCallService.EXTRA_TITLE, title)
        putExtra(OngoingCallService.EXTRA_BODY, body)
        putExtra(OngoingCallService.EXTRA_CALL_ID, callId)
        putExtra(OngoingCallService.EXTRA_STARTED_AT_MS, startedAtMs.toLong())
        putExtra(OngoingCallService.EXTRA_IS_HELD, isHeld)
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
