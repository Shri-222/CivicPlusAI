'use client'

export interface CompressImageOptions {
  maxWidth?: number
  maxHeight?: number
  quality?: number
}

export interface CompressedImage {
  dataUrl: string
  mimeType: string
  base64: string
  width: number
  height: number
  sizeBytes: number
}

const DEFAULT_MAX_WIDTH = 640
const DEFAULT_MAX_HEIGHT = 640
const DEFAULT_QUALITY = 0.45
const OUTPUT_MIME_TYPE = 'image/jpeg'
const MAX_SOURCE_BYTES = 18 * 1024 * 1024
const MAX_CANVAS_DIMENSION = 4096
const MAX_COMPRESSED_BYTES = 850 * 1024

export function dataUrlToBase64(dataUrl: string) {
  const match = dataUrl.match(/^data:[^;]+;base64,(.+)$/)
  if (!match?.[1]) {
    throw new Error('Invalid image data URL. Expected a base64 data URL.')
  }
  return match[1]
}

export function getMimeTypeFromDataUrl(dataUrl: string) {
  const match = dataUrl.match(/^data:([^;]+);base64,/)
  if (!match?.[1]) {
    throw new Error('Invalid image data URL. Could not read MIME type.')
  }
  return match[1]
}

function getImageBitmap(file: File): Promise<ImageBitmap> {
  if (typeof createImageBitmap !== 'function') {
    return Promise.reject(new Error('Browser image decoding is unavailable.'))
  }

  return createImageBitmap(file)
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Could not compress image. Canvas returned no data.'))
          return
        }
        resolve(blob)
      },
      OUTPUT_MIME_TYPE,
      quality
    )
  })
}

function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(new Error('Could not read compressed image.'))
    reader.readAsDataURL(blob)
  })
}

export async function compressImageToDataUrl(
  file: File,
  options: CompressImageOptions = {}
): Promise<CompressedImage> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('Image compression must run in the browser.')
  }

  if (!file.type.startsWith('image/')) {
    throw new Error('Upload a valid image file.')
  }

  if (file.size > MAX_SOURCE_BYTES) {
    throw new Error('Image is too large. Choose an image under 18 MB.')
  }

  const maxWidth = Math.min(
    Math.max(1, options.maxWidth || DEFAULT_MAX_WIDTH),
    MAX_CANVAS_DIMENSION
  )
  const maxHeight = Math.min(
    Math.max(1, options.maxHeight || DEFAULT_MAX_HEIGHT),
    MAX_CANVAS_DIMENSION
  )
  const quality = Math.max(0.1, Math.min(1, options.quality || DEFAULT_QUALITY))

  let bitmap: ImageBitmap | null = null

  try {
    bitmap = await getImageBitmap(file)

    if (!bitmap.width || !bitmap.height) {
      throw new Error('Could not read image dimensions.')
    }

    const scale = Math.min(1, maxWidth / bitmap.width, maxHeight / bitmap.height)
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height

    const context = canvas.getContext('2d', {
      alpha: false,
    })

    if (!context) {
      throw new Error('Browser canvas is unavailable for image compression.')
    }

    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, width, height)
    context.drawImage(bitmap, 0, 0, width, height)

    const blob = await canvasToBlob(canvas, quality)
    if (blob.size > MAX_COMPRESSED_BYTES) {
      throw new Error(
        'Compressed image is still too large for the demo. Try a smaller or closer-cropped photo.'
      )
    }
    const dataUrl = await blobToDataUrl(blob)

    return {
      dataUrl,
      mimeType: OUTPUT_MIME_TYPE,
      base64: dataUrlToBase64(dataUrl),
      width,
      height,
      sizeBytes: blob.size,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Image compression failed.'
    throw new Error(message)
  } finally {
    bitmap?.close()
  }
}
