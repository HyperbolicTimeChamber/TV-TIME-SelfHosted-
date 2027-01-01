package com.tvtimerevived.updatenotification

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.widget.RemoteViews
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.FileProvider
import java.io.File

/**
 * The app's own update notifications, drawn with custom layouts so they wear its theme (Android
 * picks every colour itself in the standard templates):
 *  - offer: "Version x.y.z is ready" + notes, a red Upgrade button (starts UpdateDownloadService)
 *  - progress (the service's foreground card): dark, white text, red bar, red Cancel; expanded,
 *    the drawer's dial spins beside the numbers
 *  - downloaded: "Tap to install" + a red Install button, straight to Android's installer (InstallActivity)
 *  - failed: Try Again, or Open when that build was replaced by a newer one
 */
object UpdateNotifications {
  const val CHANNEL_ID = "app-updates"
  const val NOTIFICATION_ID = 4711
  /** The watchlist cards' background (theme colors.surface) */
  private const val CARD_DARK = 0xFF1A1A1A.toInt()
  private const val BRAND_RED = 0xFFE50914.toInt()
  /** Same file the in-app drawer downloads to (app enums UPDATE_APK_FILE) */
  const val APK_FILE = "watchloom-update.apk"
  /** Marks the "downloaded" card, so a stale one can be told from an offer / progress card */
  private const val EXTRA_DOWNLOADED_BUILD = "downloadedBuild"
  private const val EXTRA_DOWNLOADED_VERSION = "downloadedVersion"
  private const val EXTRA_DOWNLOADED_NOTES = "downloadedNotes"

  fun apkFile(context: Context) = File(context.cacheDir, APK_FILE)

  fun ensureChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = context.getSystemService(NotificationManager::class.java)
    if (manager.getNotificationChannel(CHANNEL_ID) != null) return
    manager.createNotificationChannel(
      NotificationChannel(CHANNEL_ID, "App updates", NotificationManager.IMPORTANCE_DEFAULT).apply {
        description = "New versions, download progress and install"
      },
    )
  }

  /** The app's notification icon (app resource: looked up by name from this library) */
  private fun smallIcon(context: Context): Int {
    val id = context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
    return if (id != 0) id else context.applicationInfo.icon
  }

  private fun openApp(context: Context): PendingIntent? {
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    return PendingIntent.getActivity(context, 10, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  private fun serviceIntent(context: Context, action: String, extras: Intent.() -> Unit = {}): PendingIntent {
    val intent = Intent(context, UpdateDownloadService::class.java).setAction(action).apply(extras)
    val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      PendingIntent.getForegroundService(context, action.hashCode(), intent, flags)
    } else {
      PendingIntent.getService(context, action.hashCode(), intent, flags)
    }
  }

  private fun downloadIntent(context: Context, version: String, notes: String, apkUrl: String, size: Long) =
    serviceIntent(context, UpdateDownloadService.ACTION_DOWNLOAD) {
      putExtra(UpdateDownloadService.EXTRA_URL, apkUrl)
      putExtra(UpdateDownloadService.EXTRA_VERSION, version)
      putExtra(UpdateDownloadService.EXTRA_SIZE, size)
      putExtra(UpdateDownloadService.EXTRA_NOTES, notes)
    }

  private fun card(context: Context, layout: Int, title: String, body: String, action: String, onAction: PendingIntent?, size: String = "") =
    RemoteViews(context.packageName, layout).apply {
      setTextViewText(R.id.update_title, title)
      setTextViewText(R.id.update_body, body)
      setViewVisibility(R.id.update_body, if (body.isBlank()) android.view.View.GONE else android.view.View.VISIBLE)
      setTextViewText(R.id.update_action, action)
      if (layout == R.layout.update_card_big) {
        setTextViewText(R.id.update_size, size)
        setViewVisibility(R.id.update_size, if (size.isBlank()) android.view.View.GONE else android.view.View.VISIBLE)
      }
      if (onAction != null) setOnClickPendingIntent(R.id.update_action, onAction)
    }

  /** "61 MB"; empty when the release doesn't say */
  private fun sizeText(bytes: Long) = if (bytes > 0) "${maxOf(1L, Math.round(bytes / 1_048_576.0))} MB" else ""

  private fun notify(context: Context, builder: NotificationCompat.Builder) {
    if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return
    try {
      NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, builder.build())
    } catch (_: SecurityException) {
      // POST_NOTIFICATIONS revoked meanwhile
    }
  }

  fun showOffer(context: Context, version: String, notes: String, apkUrl: String, size: Long) {
    ensureChannel(context)
    val title = "Version $version is ready"
    val body = notes.lineSequence().firstOrNull { it.isNotBlank() } ?: "Tap Upgrade to download the update."
    val install = downloadIntent(context, version, notes, apkUrl, size)
    val builder = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(smallIcon(context))
      .setColor(BRAND_RED)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(NotificationCompat.DecoratedCustomViewStyle())
      .setCustomContentView(card(context, R.layout.update_card_small, title, body, "Upgrade", install))
      .setCustomBigContentView(card(context, R.layout.update_card_big, title, notes.trim().ifEmpty { body }, "Upgrade", install, sizeText(size)))
      .setContentIntent(openApp(context))
      .setAutoCancel(true)
    notify(context, builder)
  }

  /** The download service's foreground card (dark: colorized foreground-service notification) */
  fun progress(context: Context, version: String, percent: Int, detail: String): android.app.Notification {
    ensureChannel(context)
    val cancel = serviceIntent(context, UpdateDownloadService.ACTION_CANCEL)
    val title = if (version.isBlank()) "Downloading" else "Downloading $version"
    fun views(layout: Int) = RemoteViews(context.packageName, layout).apply {
      setTextViewText(R.id.update_title, title)
      setTextViewText(R.id.update_percent, "$percent%")
      setProgressBar(R.id.update_progress, 100, percent, false)
      if (layout == R.layout.update_progress_big) {
        setTextViewText(R.id.update_detail, detail)
        setOnClickPendingIntent(R.id.update_action, cancel)
      }
    }
    return NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(smallIcon(context))
      .setColor(CARD_DARK)
      .setColorized(true)
      .setContentTitle(title)
      .setStyle(NotificationCompat.DecoratedCustomViewStyle())
      .setCustomContentView(views(R.layout.update_progress_small))
      .setCustomBigContentView(views(R.layout.update_progress_big))
      .setContentIntent(openApp(context))
      // Android otherwise holds a foreground service's card back for up to 10 seconds
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .build()
  }

  /** Not in a task of its own: InstallActivity waits for it to close */
  fun installIntent(context: Context, apk: File): Intent {
    val uri = FileProvider.getUriForFile(context, "${context.packageName}.updatefileprovider", apk)
    return Intent(Intent.ACTION_VIEW)
      .setDataAndType(uri, "application/vnd.android.package-archive")
      .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
  }

  /** Download finished: tapping the card or Install opens Android's installer directly */
  fun showDownloaded(context: Context, version: String, notes: String) {
    ensureChannel(context)
    val downloadedBuild = archiveCode(context, apkFile(context))
    val install = PendingIntent.getActivity(
      context, 11, InstallActivity.intent(context),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
    val title = "Version $version downloaded"
    // The red Install says what to do: the card shows the release notes, no "Tap to install"
    val firstLine = notes.lineSequence().firstOrNull { it.isNotBlank() } ?: ""
    val builder = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(smallIcon(context))
      .setColor(BRAND_RED)
      .setContentTitle(title)
      .setContentText(firstLine)
      .setStyle(NotificationCompat.DecoratedCustomViewStyle())
      .setCustomContentView(card(context, R.layout.update_card_small, title, firstLine, "Install", install))
      .setCustomBigContentView(card(context, R.layout.update_card_big, title, notes.trim(), "Install", install))
      .setContentIntent(install)
      .addExtras(android.os.Bundle().apply {
        putLong(EXTRA_DOWNLOADED_BUILD, downloadedBuild)
        putString(EXTRA_DOWNLOADED_VERSION, version)
        putString(EXTRA_DOWNLOADED_NOTES, notes)
      })
      .setAutoCancel(true)
    notify(context, builder)
  }

  /**
   * The download failed: the progress card used to just vanish. `gone`: the file isn't there any more, as a newer
   * build replaced it. Trying again can't work, but the app offers the newer one as it opens
   */
  fun showFailed(context: Context, version: String, notes: String, apkUrl: String, size: Long, gone: Boolean) {
    ensureChannel(context)
    val title = if (gone) "A newer update is out" else "Version $version didn't download"
    val body = if (gone) "Open Watchloom to get it." else "Check your connection and try again."
    val action = if (gone) "Open" else "Try Again"
    val onAction = if (gone) openApp(context) else downloadIntent(context, version, notes, apkUrl, size)
    val builder = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(smallIcon(context))
      .setColor(BRAND_RED)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(NotificationCompat.DecoratedCustomViewStyle())
      .setCustomContentView(card(context, R.layout.update_card_small, title, body, action, onAction))
      .setCustomBigContentView(card(context, R.layout.update_card_big, title, body, action, onAction))
      .setContentIntent(openApp(context))
      .setAutoCancel(true)
    notify(context, builder)
  }

  /** versionCode of the APK file (-1: missing / unreadable) */
  private fun archiveCode(context: Context, apk: File): Long {
    if (!apk.exists()) return -1L
    @Suppress("DEPRECATION")
    val archive = context.packageManager.getPackageArchiveInfo(apk.path, 0) ?: return -1L
    return androidx.core.content.pm.PackageInfoCompat.getLongVersionCode(archive)
  }

  /**
   * A release newer than the downloaded APK is out: the leftover file is deleted and its
   * "downloaded" card removed, so neither can open the installer on the older build. A download in
   * progress and an APK that is the offered build (or newer) are left alone
   */
  fun discardStaleDownload(context: Context, offeredBuild: Long) {
    if (UpdateDownloadService.downloading) return
    val apk = apkFile(context)
    // An unreadable file (-1) counts as stale too
    if (apk.exists() && archiveCode(context, apk) < offeredBuild) apk.delete()
    val card = downloadedCard(context) ?: return
    if (card.getLong(EXTRA_DOWNLOADED_BUILD) < offeredBuild) cancel(context)
  }

  /** The "downloaded" card's extras, while it's up */
  private fun downloadedCard(context: Context): android.os.Bundle? =
    context.getSystemService(NotificationManager::class.java).activeNotifications.firstOrNull {
      it.id == NOTIFICATION_ID && it.notification.extras.containsKey(EXTRA_DOWNLOADED_BUILD)
    }?.notification?.extras

  /** Takes the "downloaded" card down; what it said, for restoreDownloadedCard (null: it wasn't up) */
  fun takeDownloadedCard(context: Context): android.os.Bundle? {
    val extras = downloadedCard(context) ?: return null
    cancel(context)
    return android.os.Bundle().apply {
      putString(EXTRA_DOWNLOADED_VERSION, extras.getString(EXTRA_DOWNLOADED_VERSION))
      putString(EXTRA_DOWNLOADED_NOTES, extras.getString(EXTRA_DOWNLOADED_NOTES))
    }
  }

  /** The installer closed: the card comes back, unless that build runs now, its file went or a new download started */
  fun restoreDownloadedCard(context: Context, card: android.os.Bundle) {
    if (UpdateDownloadService.downloading) return
    @Suppress("DEPRECATION")
    val installed = context.packageManager.getPackageInfo(context.packageName, 0)
    val installedCode = androidx.core.content.pm.PackageInfoCompat.getLongVersionCode(installed)
    if (archiveCode(context, apkFile(context)) <= installedCode) return
    showDownloaded(context, card.getString(EXTRA_DOWNLOADED_VERSION) ?: "", card.getString(EXTRA_DOWNLOADED_NOTES) ?: "")
  }

  /** Starts the background download (the drawer's Update and the notification's Install alike) */
  fun startDownload(context: Context, version: String, notes: String, apkUrl: String, size: Long) {
    val intent = Intent(context, UpdateDownloadService::class.java)
      .setAction(UpdateDownloadService.ACTION_DOWNLOAD)
      .putExtra(UpdateDownloadService.EXTRA_URL, apkUrl)
      .putExtra(UpdateDownloadService.EXTRA_VERSION, version)
      .putExtra(UpdateDownloadService.EXTRA_SIZE, size)
      .putExtra(UpdateDownloadService.EXTRA_NOTES, notes)
    androidx.core.content.ContextCompat.startForegroundService(context, intent)
  }

  fun cancelDownload(context: Context) {
    val intent = Intent(context, UpdateDownloadService::class.java).setAction(UpdateDownloadService.ACTION_CANCEL)
    androidx.core.content.ContextCompat.startForegroundService(context, intent)
  }

  /**
   * After an update: the downloaded APK is deleted once the app runs that build (or a newer one) —
   * a download not installed yet is kept. Leftover partial downloads go too
   */
  fun cleanupInstalledApk(context: Context) {
    if (UpdateDownloadService.downloading) return
    context.cacheDir.listFiles { f -> f.name.startsWith(APK_FILE) && f.name.endsWith(".part") }?.forEach { it.delete() }
    val apk = apkFile(context)
    if (!apk.exists()) return
    val pm = context.packageManager
    @Suppress("DEPRECATION")
    val archive = pm.getPackageArchiveInfo(apk.path, 0)
    @Suppress("DEPRECATION")
    val installed = pm.getPackageInfo(context.packageName, 0)
    val archiveCode = archive?.let { androidx.core.content.pm.PackageInfoCompat.getLongVersionCode(it) } ?: -1L
    val installedCode = androidx.core.content.pm.PackageInfoCompat.getLongVersionCode(installed)
    if (archive == null || archiveCode <= installedCode) apk.delete()
  }

  fun cancel(context: Context) {
    NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
  }
}
