package expo.modules.ongoingcallservice

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import android.net.wifi.WifiManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat

/**
 * Real Android Foreground Service that keeps GoTogether voice calls alive in the background
 * even when the user switches apps OR swipes the app away from the Recents screen
 * (`android:stopWithTask="false"` + `START_STICKY` + `PARTIAL_WAKE_LOCK` + low-latency `WifiLock`).
 *
 * Features WhatsApp-parity notification UX:
 * - Native Android live ticking chronometer stopwatch (`setUsesChronometer(true)`)
 * - Pauses stopwatch cleanly when the call is on hold
 * - Uses `Intent.ACTION_VIEW` (`gotogether://voice-call?callId=...&resume=1`) so Expo Router
 *   deep-links straight back into the live call screen even after Recents swipe / cold start
 * - Persists active call metadata in SharedPreferences for safe sticky restarts & instant JS reattach
 * - `End Call` notifies JS via listener AND persists `pendingEndCallId` in SharedPreferences
 *   so Firestore always marks the call ended even if the Activity was already swiped away
 */
class OngoingCallService : Service() {

  companion object {
    const val CHANNEL_ID = "gotogether_ongoing_call_fgs"
    const val NOTIFICATION_ID = 9042
    const val PREFS_NAME = "gotogether_call_service_prefs"
    const val KEY_PENDING_END_CALL_ID = "pending_end_call_id"
    const val KEY_ACTIVE_CALL_ID = "active_call_id"
    const val KEY_ACTIVE_TITLE = "active_call_title"
    const val KEY_ACTIVE_BODY = "active_call_body"
    const val KEY_ACTIVE_STARTED_AT_MS = "active_call_started_at_ms"
    const val KEY_ACTIVE_IS_HELD = "active_call_is_held"

    const val ACTION_START = "com.gotogether.pooling.action.START_CALL_SERVICE"
    const val ACTION_UPDATE = "com.gotogether.pooling.action.UPDATE_CALL_SERVICE"
    const val ACTION_END_CALL = "com.gotogether.pooling.action.END_CALL_FROM_NOTIFICATION"
    const val ACTION_STOP = "com.gotogether.pooling.action.STOP_CALL_SERVICE"
    const val EXTRA_TITLE = "extra_title"
    const val EXTRA_BODY = "extra_body"
    const val EXTRA_CALL_ID = "extra_call_id"
    const val EXTRA_STARTED_AT_MS = "extra_started_at_ms"
    const val EXTRA_IS_HELD = "extra_is_held"

    private const val MAX_LOCK_MS = 4 * 60 * 60 * 1000L // 4 hours safety cap

    @Volatile
    var onEndCallListener: ((String) -> Unit)? = null
  }

  private var currentCallId: String = ""
  private var wakeLock: PowerManager.WakeLock? = null
  private var wifiLock: WifiManager.WifiLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    ensureChannel()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val action = intent?.action ?: ACTION_START

    if (action == ACTION_STOP) {
      clearActiveCallPrefs()
      currentCallId = ""
      stopForegroundServiceSafely()
      return START_NOT_STICKY
    }

    if (action == ACTION_END_CALL) {
      val callId = intent?.getStringExtra(EXTRA_CALL_ID)?.takeIf { it.isNotEmpty() }
        ?: currentCallId.takeIf { it.isNotEmpty() }
        ?: prefs.getString(KEY_ACTIVE_CALL_ID, null).orEmpty()
      if (callId.isNotEmpty()) {
        // Persist in case JS context isn't mounted yet after Recents swipe
        prefs.edit()
          .putString(KEY_PENDING_END_CALL_ID, callId)
          .apply()
        // Immediately trigger live JS hangup if process is running
        onEndCallListener?.invoke(callId)
      }
      clearActiveCallPrefs()
      currentCallId = ""
      stopForegroundServiceSafely()
      return START_NOT_STICKY
    }

    // Handle sticky restart when OS passes null intent
    val callId = intent?.getStringExtra(EXTRA_CALL_ID)
      ?: currentCallId.takeIf { it.isNotEmpty() }
      ?: prefs.getString(KEY_ACTIVE_CALL_ID, null).orEmpty()

    if (intent == null && callId.isEmpty()) {
      stopForegroundServiceSafely()
      return START_NOT_STICKY
    }

    val title = intent?.getStringExtra(EXTRA_TITLE)
      ?: prefs.getString(KEY_ACTIVE_TITLE, null)
      ?: "GoTogether Voice Call"
    val body = intent?.getStringExtra(EXTRA_BODY)
      ?: prefs.getString(KEY_ACTIVE_BODY, null)
      ?: "Ongoing voice call · Tap to return"
    val startedAtMs = if (intent != null && intent.hasExtra(EXTRA_STARTED_AT_MS)) {
      intent.getLongExtra(EXTRA_STARTED_AT_MS, 0L)
    } else {
      prefs.getLong(KEY_ACTIVE_STARTED_AT_MS, 0L)
    }
    val isHeld = if (intent != null && intent.hasExtra(EXTRA_IS_HELD)) {
      intent.getBooleanExtra(EXTRA_IS_HELD, false)
    } else {
      prefs.getBoolean(KEY_ACTIVE_IS_HELD, false)
    }

    currentCallId = callId
    prefs.edit()
      .putString(KEY_ACTIVE_CALL_ID, callId)
      .putString(KEY_ACTIVE_TITLE, title)
      .putString(KEY_ACTIVE_BODY, body)
      .putLong(KEY_ACTIVE_STARTED_AT_MS, startedAtMs)
      .putBoolean(KEY_ACTIVE_IS_HELD, isHeld)
      .apply()

    acquireCallLocks()
    val notification = buildNotification(title, body, callId, startedAtMs, isHeld)

    if (action == ACTION_UPDATE) {
      val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      manager.notify(NOTIFICATION_ID, notification)
    } else {
      startForegroundSafely(notification)
    }

    return START_STICKY
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    // Deliberately keep live voice audio, CPU/Wi-Fi locks, and notification running on Recents swipe!
    super.onTaskRemoved(rootIntent)
  }

  override fun onDestroy() {
    releaseCallLocks()
    super.onDestroy()
  }

  private fun acquireCallLocks() {
    try {
      if (wakeLock == null) {
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        wakeLock = pm.newWakeLock(
          PowerManager.PARTIAL_WAKE_LOCK,
          "GoTogether:OngoingVoiceCallWakeLock"
        ).apply {
          setReferenceCounted(false)
        }
      }
      if (wakeLock?.isHeld == false) {
        wakeLock?.acquire(MAX_LOCK_MS)
      }
    } catch (_: Exception) {
      // Non-fatal
    }

    try {
      if (wifiLock == null) {
        val wm = applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
        val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          WifiManager.WIFI_MODE_FULL_LOW_LATENCY
        } else {
          @Suppress("DEPRECATION")
          WifiManager.WIFI_MODE_FULL_HIGH_PERF
        }
        wifiLock = wm.createWifiLock(mode, "GoTogether:OngoingVoiceCallWifiLock").apply {
          setReferenceCounted(false)
        }
      }
      if (wifiLock?.isHeld == false) {
        wifiLock?.acquire()
      }
    } catch (_: Exception) {
      // Non-fatal
    }
  }

  private fun releaseCallLocks() {
    try {
      if (wakeLock?.isHeld == true) {
        wakeLock?.release()
      }
    } catch (_: Exception) {
      // Ignore
    }
    try {
      if (wifiLock?.isHeld == true) {
        wifiLock?.release()
      }
    } catch (_: Exception) {
      // Ignore
    }
  }

  private fun clearActiveCallPrefs() {
    getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .remove(KEY_ACTIVE_CALL_ID)
      .remove(KEY_ACTIVE_TITLE)
      .remove(KEY_ACTIVE_BODY)
      .remove(KEY_ACTIVE_STARTED_AT_MS)
      .remove(KEY_ACTIVE_IS_HELD)
      .apply()
  }

  private fun startForegroundSafely(notification: Notification) {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        ServiceCompat.startForeground(
          this,
          NOTIFICATION_ID,
          notification,
          ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        )
      } else {
        startForeground(NOTIFICATION_ID, notification)
      }
    } catch (_: SecurityException) {
      try {
        startForeground(NOTIFICATION_ID, notification)
      } catch (_: Exception) {
        releaseCallLocks()
        stopSelf()
      }
    } catch (_: Exception) {
      releaseCallLocks()
      stopSelf()
    }
  }

  private fun stopForegroundServiceSafely() {
    releaseCallLocks()
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
        stopForeground(STOP_FOREGROUND_REMOVE)
      } else {
        @Suppress("DEPRECATION")
        stopForeground(true)
      }
    } catch (_: Exception) {
      // Ignore
    }
    stopSelf()
  }

  private fun ensureChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (manager.getNotificationChannel(CHANNEL_ID) != null) return

    val channel = NotificationChannel(
      CHANNEL_ID,
      "Active Voice Call",
      NotificationManager.IMPORTANCE_LOW
    ).apply {
      description = "Keeps your ongoing GoTogether voice call active in the background."
      setSound(null, null)
      enableVibration(false)
      enableLights(false)
      setShowBadge(false)
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    }
    manager.createNotificationChannel(channel)
  }

  private fun buildNotification(
    title: String,
    body: String,
    callId: String,
    startedAtMs: Long,
    isHeld: Boolean
  ): Notification {
    // CRITICAL: Use Intent.ACTION_VIEW (NOT getLaunchIntentForPackage's ACTION_MAIN)
    // so Expo Router ACTUALLY handles `gotogether://voice-call?callId=...&resume=1` on cold start!
    val openIntent = if (callId.isNotEmpty()) {
      Intent(
        Intent.ACTION_VIEW,
        Uri.parse("gotogether://voice-call?callId=$callId&resume=1")
      ).apply {
        setPackage(packageName)
        addCategory(Intent.CATEGORY_DEFAULT)
        addCategory(Intent.CATEGORY_BROWSABLE)
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or
          Intent.FLAG_ACTIVITY_SINGLE_TOP or
          Intent.FLAG_ACTIVITY_CLEAR_TOP
      }
    } else {
      packageManager.getLaunchIntentForPackage(packageName)?.apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or
          Intent.FLAG_ACTIVITY_SINGLE_TOP or
          Intent.FLAG_ACTIVITY_CLEAR_TOP
      } ?: Intent()
    }

    val pendingFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    } else {
      PendingIntent.FLAG_UPDATE_CURRENT
    }

    val openPending = PendingIntent.getActivity(this, 1001, openIntent, pendingFlags)

    val endIntent = Intent(this, OngoingCallService::class.java).apply {
      action = ACTION_END_CALL
      putExtra(EXTRA_CALL_ID, callId)
    }
    val endPending = PendingIntent.getService(this, 1002, endIntent, pendingFlags)

    val smallIconRes = resources.getIdentifier("notification_icon", "drawable", packageName)
      .takeIf { it != 0 } ?: applicationInfo.icon

    val builder = NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(smallIconRes)
      .setContentTitle(title)
      .setContentText(body)
      .setContentIntent(openPending)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setAutoCancel(false)
      .setSilent(true)
      .setCategory(NotificationCompat.CATEGORY_CALL)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .addAction(0, "Return", openPending)
      .addAction(0, "End Call", endPending)

    if (startedAtMs > 0L && !isHeld) {
      builder.setShowWhen(true)
      builder.setUsesChronometer(true)
      builder.setWhen(startedAtMs)
    } else {
      builder.setShowWhen(false)
      builder.setUsesChronometer(false)
    }

    return builder.build()
  }
}
