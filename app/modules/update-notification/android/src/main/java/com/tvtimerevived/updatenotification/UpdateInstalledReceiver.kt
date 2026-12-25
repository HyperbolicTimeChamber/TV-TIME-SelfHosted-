package com.tvtimerevived.updatenotification

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * This app was just updated (Android tells the new version, open or not). Whatever update card is still up — the
 * offer or "downloaded" — is about the version now running: tapping its button doesn't dismiss it, so it stayed
 * until swiped away, offering the same install again
 */
class UpdateInstalledReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
    UpdateNotifications.cancel(context)
    runCatching { UpdateNotifications.cleanupInstalledApk(context) }
  }
}
