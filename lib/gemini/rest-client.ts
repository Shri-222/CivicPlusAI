import { sanitizeGeminiError } from '@/lib/gemini/errors'

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta'
const DEFAULT_TIMEOUT_MS = 30000

export interface GeminiInlineImage {
  data: string
  mimeType: string
}

export class GeminiRestError extends Error {
  status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.name = 'GeminiRestError'
    this.status = status
  }
}

function getGeminiApiKey() {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    throw new GeminiRestError('Missing GEMINI_API_KEY')
  }
  return apiKey
}

function getGenerateContentUrl(model: string) {
  return `${GEMINI_API_BASE}/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(getGeminiApiKey())}`
}

function getTextFromResponse(payload: unknown) {
  const candidate = (payload as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          text?: string
        }>
      }
    }>
  }).candidates?.[0]

  const text = candidate?.content?.parts
    ?.map((part) => part.text || '')
    .join('')
    .trim()

  if (!text) {
    throw new GeminiRestError('Gemini REST response did not include text.')
  }

  return text
}

async function postGeminiRest(
  model: string,
  parts: Array<string | { inlineData: GeminiInlineImage }>,
  timeoutMs = DEFAULT_TIMEOUT_MS
) {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetch(getGenerateContentUrl(model), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: parts.map((part) =>
              typeof part === 'string' ? { text: part } : part
            ),
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
        },
      }),
      signal: controller.signal,
    })

    const text = await response.text()
    let payload: unknown = null

    try {
      payload = text ? JSON.parse(text) : null
    } catch {
      payload = text
    }

    if (!response.ok) {
      const message =
        typeof payload === 'string'
          ? payload
          : JSON.stringify(payload || { error: response.statusText })
      throw new GeminiRestError(sanitizeGeminiError(message), response.status)
    }

    return getTextFromResponse(payload)
  } catch (error) {
    if (error instanceof GeminiRestError) {
      throw error
    }

    if (error instanceof Error && error.name === 'AbortError') {
      throw new GeminiRestError('Gemini REST request timed out.')
    }

    throw new GeminiRestError(sanitizeGeminiError(error))
  } finally {
    clearTimeout(timeoutId)
  }
}

export function generateTextWithGeminiRest(model: string, prompt: string) {
  return postGeminiRest(model, [prompt])
}

export function generateVisionWithGeminiRest(
  model: string,
  prompt: string,
  images: GeminiInlineImage[]
) {
  return postGeminiRest(model, [
    prompt,
    ...images.map((image) => ({
      inlineData: {
        data: image.data,
        mimeType: image.mimeType,
      },
    })),
  ])
}

export function verifyImagesWithGeminiRest(
  model: string,
  prompt: string,
  beforeImage: GeminiInlineImage,
  afterImage: GeminiInlineImage
) {
  return postGeminiRest(model, [
    'BEFORE IMAGE (original issue):',
    {
      inlineData: {
        data: beforeImage.data,
        mimeType: beforeImage.mimeType,
      },
    },
    'AFTER IMAGE (current condition):',
    {
      inlineData: {
        data: afterImage.data,
        mimeType: afterImage.mimeType,
      },
    },
    prompt,
  ])
}
