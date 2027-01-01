package com.tvtimerevived.updatenotification

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.util.Log

/**
 * Install (the card's and the drawer's): opens Android's installer and waits behind it, unseen. Android doesn't tell
 * when an install starts, so the "downloaded" card goes as the installer opens — it kept offering Install while the
 * update was going in — and comes back if the installer closes with this version still running
 */
class InstallActivity : Activity() {
  companion object {
    private const val REQUEST_INSTALL = 1
    private const val STATE_CARD = "card"
    fun intent(context: Context) = Intent(context, InstallActivity::class.java)
  }

  /** What the card said (null: there was none, so none comes back) */
  private var card: Bundle? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (savedInstanceState != null) {
      // Android restarted the app behind the installer: its result is still on the way
      card = savedInstanceState.getBundle(STATE_CARD)
      return
    }
    card = UpdateNotifications.takeDownloadedCard(this)
    try {
      check(UpdateNotifications.apkFile(this).exists()) { "The APK is gone" }
      startActivityForResult(UpdateNotifications.installIntent(this, UpdateNotifications.apkFile(this)), REQUEST_INSTALL)
    } catch (e: Exception) {
      // Android cleared the cache: the app offers the download again
      Log.w("UpdateInstall", "Couldn't open the installer", e)
      packageManager.getLaunchIntentForPackage(packageName)?.let { startActivity(it) }
      finish()
    }
  }

  override fun onSaveInstanceState(outState: Bundle) {
    super.onSaveInstanceState(outState)
    outState.putBundle(STATE_CARD, card)
  }

  @Deprecated("Deprecated in Java")
  override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
    @Suppress("DEPRECATION")
    super.onActivityResult(requestCode, resultCode, data)
    if (requestCode != REQUEST_INSTALL) return
    card?.let { UpdateNotifications.restoreDownloadedCard(this, it) }
    finish()
  }
}
