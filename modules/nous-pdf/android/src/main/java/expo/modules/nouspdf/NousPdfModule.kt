package expo.modules.nouspdf

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream

// Signing on the phone (plan clipboard:2qSLIT_csvPm step 4): the pages a request marks, drawn by Android itself (no WebView, no pdf.js).
// shortcut: page sizes are PdfRenderer's (the crop box, no rotation); a rotated or cropped PDF would mark spots off, upgrade if one shows up.
class NousPdfModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("NousPdf")

    AsyncFunction("renderPages") { fileUri: String, pages: List<Int>, widthPx: Int ->
      val pdf = File(Uri.parse(fileUri).path ?: throw IllegalArgumentException("Not a file URI"))
      // The pages go beside their PDF (cache/signatures), so sign-out and unpair clear them with it (MASVS 0.2.25 STORAGE-2).
      val folder = pdf.parentFile ?: throw IllegalArgumentException("No folder")
      val width = widthPx.coerceIn(200, 2000)
      ParcelFileDescriptor.open(pdf, ParcelFileDescriptor.MODE_READ_ONLY).use { descriptor ->
        PdfRenderer(descriptor).use { renderer ->
          val shown = pages.distinct().filter { it >= 1 && it <= renderer.pageCount }.map { number ->
            renderer.openPage(number - 1).use { page ->
              val height = (width.toDouble() * page.height / page.width).toInt().coerceIn(1, 4000)
              val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
              bitmap.eraseColor(Color.WHITE)
              page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
              val file = File(folder, "${pdf.nameWithoutExtension}-p$number-$width.png")
              FileOutputStream(file).use { bitmap.compress(Bitmap.CompressFormat.PNG, 90, it) }
              bitmap.recycle()
              mapOf("page" to number, "uri" to Uri.fromFile(file).toString(), "width" to page.width, "height" to page.height)
            }
          }
          mapOf("pageCount" to renderer.pageCount, "pages" to shown)
        }
      }
    }
  }
}
