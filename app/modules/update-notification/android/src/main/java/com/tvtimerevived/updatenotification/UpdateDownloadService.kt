package com.tvtimerevived.updatenotification

import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.ServiceCompat
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import kotlin.concurrent.thread

/**
 * The notification's Install: downloads the APK to the app cache as a foreground service (Android
 * keeps it alive with the app closed), its card showing the progress, then the "downloaded" card
 * opens the installer. Failed: a card that says so, with Try Again. Cancel stops it and removes the card
 */
class UpdateDownloadService : Service() {
  companion object {
    const val ACTION_DOWNLOAD = "com.tvtimerevived.update.DOWNLOAD"
    const val ACTION_CANCEL = "com.tvtimerevived.update.CANCEL"
    const val EXTRA_URL = "url"
    const val EXTRA_VERSION = "version"
    const val EXTRA_SIZE = "size"
    const val EXTRA_NOTES = "notes"
    /** Progress repaints at most this often (the notification can't redraw faster) */
    private const val PROGRESS_INTERVAL_MS = 500L
    private const val TAG = "UpdateDownload"
    /** The file is gone: CI deletes a version's older builds once a newer one is out */
    private val GONE = setOf(HttpURLConnection.HTTP_NOT_FOUND, HttpURLConnection.HTTP_GONE)

    /** The app's update drawer, while it's open: progress / done / failed / cancelled (module events) */
    @Volatile var listener: ((event: String, data: Map<String, Any?>) -> Unit)? = null
    /** A download is in progress (cleanup leaves its files alone) */
    @Volatile var downloading = false
    private fun emit(event: String, data: Map<String, Any?> = emptyMap()) {
      try {
        listener?.invoke(event, data)
      } catch (_: Exception) {
        // The JS side went away (reload): the download carries on regardless
      }
    }
  }

  /**
   * The download under way; null = none. Cancel and a new start replace it, and a download only touches the card,
   * the files and the flags while it's still the current one: a quick Cancel → Upgrade used to find the old
   * download still winding down, start nothing and leave its card on "Starting…" for good
   */
  private class Job

  private class HttpError(val code: Int) : Exception("HTTP $code")

  @Volatile private var current: Job? = null
  /** Release notes, for the expanded "downloaded" card */
  private var notes = ""

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_CANCEL -> {
        synchronized(this) {
          current = null
          downloading = false
        }
        emit("cancelled")
        // Every start comes from startForegroundService, so it must go foreground before stopping —
        // always, not only when idle: a download finishing at the same moment has already left the
        // foreground while `running` is still true, and stopping then crashes the app
        // (ForegroundServiceDidNotStartInTimeException)
        startInForeground("", 0, "")
        finish(removeCard = true)
      }
      ACTION_DOWNLOAD -> {
        val url = intent.getStringExtra(EXTRA_URL)
        val version = intent.getStringExtra(EXTRA_VERSION) ?: ""
        val size = intent.getLongExtra(EXTRA_SIZE, 0L)
        notes = intent.getStringExtra(EXTRA_NOTES) ?: ""
        if (url == null) {
          startInForeground("", 0, "")
          if (current == null) finish(removeCard = true)
          return START_NOT_STICKY
        }
        startInForeground(version, 0, "Starting…")
        val job = synchronized(this) {
          if (current != null) return START_NOT_STICKY
          downloading = true
          Job().also { current = it }
        }
        thread(name = "update-download") { download(job, url, version, size) }
      }
      else -> {
        startInForeground("", 0, "")
        finish(removeCard = true)
      }
    }
    return START_NOT_STICKY
  }

  private fun startInForeground(version: String, percent: Int, detail: String) {
    val notification = UpdateNotifications.progress(this, version, percent, detail)
    val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC else 0
    ServiceCompat.startForeground(this, UpdateNotifications.NOTIFICATION_ID, notification, type)
  }

  private fun mb(bytes: Long) = String.format(Locale.US, "%.1f", bytes / 1_048_576.0)

  /** Runs `block` only while `job` is the current download (Cancel can't slip in between) */
  private fun ifCurrent(job: Job, block: () -> Unit): Boolean = synchronized(this) {
    if (current !== job) return false
    block()
    true
  }

  private fun download(job: Job, url: String, version: String, expectedSize: Long) {
    val target = UpdateNotifications.apkFile(this)
    // Its own file: a cancelled download may still be closing the previous one
    val partial = File(cacheDir, "${UpdateNotifications.APK_FILE}.${System.nanoTime()}.part")
    try {
      val connection = (URL(url).openConnection() as HttpURLConnection).apply {
        instanceFollowRedirects = true
        connectTimeout = 15_000
        readTimeout = 30_000
      }
      if (connection.responseCode !in 200..299) throw HttpError(connection.responseCode)
      val length = connection.contentLengthLong
      val total = length.takeIf { it > 0 } ?: expectedSize
      var written = 0L
      var lastPaint = 0L
      connection.inputStream.use { input ->
        partial.outputStream().use { output ->
          val buffer = ByteArray(64 * 1024)
          while (current === job) {
            val read = input.read(buffer)
            if (read < 0) break
            output.write(buffer, 0, read)
            written += read
            val now = System.currentTimeMillis()
            if (total > 0 && now - lastPaint >= PROGRESS_INTERVAL_MS) {
              lastPaint = now
              val percent = ((written * 100) / total).toInt().coerceIn(0, 99)
              // Cancelled during the read: don't repaint the card the cancel just removed
              if (ifCurrent(job) { startInForeground(version, percent, "${mb(written)} of ${mb(total)} MB") }) {
                emit("progress", mapOf("fraction" to (written.toDouble() / total).coerceAtMost(0.99)))
              }
            }
          }
        }
      }
      if (length > 0 && written < length && current === job) throw IllegalStateException("Cut short at $written of $length")
      val done = ifCurrent(job) {
        target.delete()
        if (!partial.renameTo(target)) throw IllegalStateException("Couldn't save the download")
        end()
        // The APK is in: a card that can't be shown must not keep the drawer from installing it
        replaceCard { UpdateNotifications.showDownloaded(this, version, notes) }
      }
      if (done) emit("done", mapOf("uri" to android.net.Uri.fromFile(target).toString()))
    } catch (e: Exception) {
      val failed = ifCurrent(job) {
        Log.w(TAG, "Update $version didn't download", e)
        end()
        val gone = e is HttpError && e.code in GONE
        replaceCard { UpdateNotifications.showFailed(this, version, notes, url, expectedSize, gone) }
      }
      if (failed) emit("failed")
    } finally {
      partial.delete()
    }
  }

  private fun end() {
    current = null
    downloading = false
  }

  /**
   * The next card takes the progress card's place. Detached, not removed: Android removes it a moment later, by its
   * id, and could take the new card with it
   */
  private fun replaceCard(show: () -> Unit) {
    finish(removeCard = false)
    if (runCatching(show).isFailure) UpdateNotifications.cancel(this)
  }

  private fun finish(removeCard: Boolean) {
    ServiceCompat.stopForeground(
      this,
      if (removeCard) ServiceCompat.STOP_FOREGROUND_REMOVE else ServiceCompat.STOP_FOREGROUND_DETACH,
    )
    stopSelf()
  }
}
