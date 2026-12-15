package expo.modules.nousfilehash

import android.content.ContentValues
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest

// The update's check (operator 6/11): FileHandle.readBytes of the whole 69 MB APK ran out of memory, so the hash streams the file instead.
class NousFileHashModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("NousFileHash")

    AsyncFunction("sha256") { fileUri: String ->
      val file = File(Uri.parse(fileUri).path ?: throw IllegalArgumentException("Not a file URI"))
      val digest = MessageDigest.getInstance("SHA-256")
      FileInputStream(file).use { input ->
        val buffer = ByteArray(64 * 1024)
        while (true) {
          val read = input.read(buffer)
          if (read < 0) break
          digest.update(buffer, 0, read)
        }
      }
      digest.digest().joinToString("") { "%02x".format(it) }
    }

    // Shared's Save (operator 13/11): a file from the app's cache into the phone's Downloads, no permission needed on Android 10+.
    // Pending until it is whole, removed if the copy fails; the name Android gave it comes back (" (1)" when the name is taken).
    AsyncFunction("saveToDownloads") { fileUri: String, name: String, mimeType: String ->
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) throw UnsupportedOperationException("Downloads needs Android 10 or later")
      val resolver = (appContext.reactContext ?: throw IllegalStateException("The app is not running")).contentResolver
      val source = File(Uri.parse(fileUri).path ?: throw IllegalArgumentException("Not a file URI"))
      val values = ContentValues().apply {
        put(MediaStore.Downloads.DISPLAY_NAME, name)
        put(MediaStore.Downloads.MIME_TYPE, mimeType)
        put(MediaStore.Downloads.IS_PENDING, 1)
      }
      val target = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: throw IllegalStateException("Android did not create the file in Downloads")
      try {
        FileInputStream(source).use { input -> (resolver.openOutputStream(target) ?: throw IllegalStateException("Downloads cannot be written")).use { input.copyTo(it) } }
        resolver.update(target, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
      } catch (error: Exception) {
        resolver.delete(target, null, null)
        throw error
      }
      resolver.query(target, arrayOf(MediaStore.Downloads.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null } ?: name
    }

    // Chat's Save photo (Nous Cloud 0.1.20): saves an image directly into the phone's gallery (Pictures/Nous), no permission needed on Android 10+.
    AsyncFunction("saveToGallery") { fileUri: String, name: String, mimeType: String ->
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) throw UnsupportedOperationException("Photos save needs Android 10 or later")
      val resolver = (appContext.reactContext ?: throw IllegalStateException("The app is not running")).contentResolver
      val source = File(Uri.parse(fileUri).path ?: throw IllegalArgumentException("Not a file URI"))
      val safeMime = if (mimeType.startsWith("image/")) mimeType else "image/jpeg"
      val values = ContentValues().apply {
        put(MediaStore.Images.Media.DISPLAY_NAME, name)
        put(MediaStore.Images.Media.MIME_TYPE, safeMime)
        put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/Nous")
        put(MediaStore.Images.Media.IS_PENDING, 1)
      }
      val target = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: throw IllegalStateException("Android did not create the photo in Pictures")
      try {
        FileInputStream(source).use { input -> (resolver.openOutputStream(target) ?: throw IllegalStateException("Pictures cannot be written")).use { input.copyTo(it) } }
        resolver.update(target, ContentValues().apply { put(MediaStore.Images.Media.IS_PENDING, 0) }, null, null)
      } catch (error: Exception) {
        resolver.delete(target, null, null)
        throw error
      }
      resolver.query(target, arrayOf(MediaStore.Images.Media.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null } ?: name
    }
  }
}
