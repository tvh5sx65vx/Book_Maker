package com.folio.pdf

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.pdf.PdfDocument
import android.net.Uri
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import kotlin.math.ceil
import kotlin.math.min

private const val PAGE_WIDTH = 595
private const val PAGE_HEIGHT = 842
private const val MAX_IMAGE_EDGE = 1600

class FolioPdfModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("FolioPdf")

    AsyncFunction("createPdf") Coroutine { imageUris: List<String>, outputPath: String ->
      require(imageUris.isNotEmpty()) { "At least one page is required to create a PDF." }

      withContext(Dispatchers.IO) {
        val parsedOutputUri = Uri.parse(outputPath)
        val outputFile = File(
          if (parsedOutputUri.scheme == "file") parsedOutputUri.path ?: outputPath else outputPath
        )
        outputFile.parentFile?.mkdirs()
        if (outputFile.exists() && !outputFile.delete()) {
          throw IllegalStateException("The previous PDF could not be replaced.")
        }

        val document = PdfDocument()
        try {
          imageUris.forEachIndexed { index, imageUri ->
            val bitmap = try {
              decodePage(imageUri)
            } catch (error: Exception) {
              throw IllegalStateException(
                "Could not read page ${index + 1} of ${imageUris.size}: ${error.message ?: "invalid image URI"}.",
                error
              )
            }
            try {
              val pageInfo = PdfDocument.PageInfo.Builder(PAGE_WIDTH, PAGE_HEIGHT, index + 1).create()
              val page = document.startPage(pageInfo)
              val scale = min(
                PAGE_WIDTH.toFloat() / bitmap.width,
                PAGE_HEIGHT.toFloat() / bitmap.height
              )
              val width = bitmap.width * scale
              val height = bitmap.height * scale
              val left = (PAGE_WIDTH - width) / 2
              val top = (PAGE_HEIGHT - height) / 2
              val paint = Paint(Paint.FILTER_BITMAP_FLAG or Paint.DITHER_FLAG)
              page.canvas.drawBitmap(bitmap, null, RectF(left, top, left + width, top + height), paint)
              document.finishPage(page)
            } finally {
              bitmap.recycle()
            }
          }

          FileOutputStream(outputFile).use { stream -> document.writeTo(stream) }
        } finally {
          document.close()
        }
        outputFile.absolutePath
      }
    }
  }

  private fun decodePage(imageUri: String): Bitmap {
    val uri = Uri.parse(imageUri)
    val resolver = appContext.reactContext?.contentResolver

    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    openImageStream(imageUri, uri)?.use { stream -> BitmapFactory.decodeStream(stream, null, bounds) }
      ?: throw IllegalStateException("Could not open page image URI.")

    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
      throw IllegalStateException("Page image URI is invalid or the image format is unsupported.")
    }

    val sampleSize = ceil(maxOf(bounds.outWidth, bounds.outHeight).toDouble() / MAX_IMAGE_EDGE)
      .toInt()
      .coerceAtLeast(1)
    val options = BitmapFactory.Options().apply { inSampleSize = sampleSize }
    return openImageStream(imageUri, uri)?.use { stream -> BitmapFactory.decodeStream(stream, null, options) }
      ?: throw IllegalStateException("Could not decode page image URI.")
  }

  private fun openImageStream(imageUri: String, uri: Uri) = when (uri.scheme) {
    "file" -> FileInputStream(File(uri.path ?: throw IllegalArgumentException("File URI has no path.")))
    "content" -> appContext.reactContext?.contentResolver?.openInputStream(uri)
      ?: throw IllegalStateException("Content storage is unavailable.")
    null -> FileInputStream(File(imageUri))
    else -> throw IllegalArgumentException("Unsupported page image URI scheme '${uri.scheme}'.")
  }
}
