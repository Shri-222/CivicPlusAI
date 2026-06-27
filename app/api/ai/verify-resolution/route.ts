import { NextRequest, NextResponse } from 'next/server'
import { GoogleGenerativeAI } from '@google/generative-ai'
import { z } from 'zod'
import {
  ResolutionVerificationSchema,
  type ResolutionVerification,
} from '@/lib/gemini/schemas'
import { getResolutionVerificationPrompt } from '@/lib/gemini/prompts'
import { getGeminiText, parseAndValidateGeminiJson } from '@/lib/gemini/json'
import { GEMINI_MODELS } from '@/lib/gemini/models'
import {
  GeminiRouteError,
  getGeminiRouteError,
} from '@/lib/gemini/errors'
import { tryConsumeGeminiBudget } from '@/lib/gemini/rate-guard'
import { hasGeminiKey } from '@/lib/runtime/mode'

export const runtime = 'nodejs'

type ModePreference = 'auto' | 'live' | 'mock' | 'safe-demo'
type RouteMode = 'live' | 'mock' | 'fallback'

const ROUTE_NAME = 'verify-resolution'
const GEMINI_TIMEOUT_MS = 30000
const IMAGE_FETCH_TIMEOUT_MS = 15000

const VerifyResolutionRequestSchema = z.object({
  beforeImageDataUrl: z.string().trim().min(1).optional(),
  beforeImageUrl: z.string().trim().min(1).optional(),
  beforeImageData: z.string().trim().min(1).optional(),
  beforeMimeType: z.string().trim().min(1).optional(),
  afterImageDataUrl: z.string().trim().min(1).optional(),
  afterImageUrl: z.string().trim().min(1).optional(),
  afterImageData: z.string().trim().min(1).optional(),
  afterMimeType: z.string().trim().min(1).optional(),
  issueLocation: z.string().trim().optional(),
  modePreference: z.enum(['auto', 'live', 'mock', 'safe-demo']).optional(),
  allowFallback: z.boolean().optional(),
})

type VerifyResolutionRequest = z.infer<typeof VerifyResolutionRequestSchema>

interface LegacyVerifyResolutionRequest {
  beforeImageDataUrl?: string
  beforeImageUrl?: string
  beforeImageData?: string
  beforeMimeType?: string
  afterImageDataUrl?: string
  afterImageUrl?: string
  afterImageData?: string
  afterMimeType?: string
  issueLocation?: string
  modePreference?: ModePreference
  allowFallback?: boolean
}

interface InlineImageData {
  data: string
  mimeType: string
}

interface GeminiRouteResponse<T> {
  success: boolean
  data?: T
  mode: RouteMode
  route?: typeof ROUTE_NAME
  modelUsed?: string
  client?: 'sdk' | 'rest' | 'mock' | 'fallback'
  latencyMs?: number
  error?: GeminiRouteError
}

function routeJson<T>(payload: GeminiRouteResponse<T>, status = 200) {
  return NextResponse.json(payload, {
    status,
    headers: {
      'Cache-Control': 'no-store',
    },
  })
}

function getMockVerification(
  mode: 'mock' | 'fallback',
  reason?: string
): ResolutionVerification {
  return {
    sameLocationLikely: mode === 'mock',
    sameIssueTypeLikely: mode === 'mock',
    resolved: mode === 'mock',
    confidence: mode === 'mock' ? 88 : 64,
    improvementScore: mode === 'mock' ? 82 : 50,
    analysis:
      mode === 'mock'
        ? 'Manual Mock Mode demo verification indicates the after photo appears improved.'
        : 'Live verification could not complete. The after photo was preserved, but a human review is recommended.',
    warning:
      mode === 'fallback'
        ? 'Verification could not complete; manual review is recommended.'
        : undefined,
    mockMode: mode === 'mock',
    fallbackMode: mode === 'fallback',
    runtimeMode: mode,
    errorMessage: reason,
  }
}

function parseDataUrl(imageData: string, providedMimeType?: string): InlineImageData {
  const match = imageData.match(/^data:([^;]+);base64,(.+)$/)
  if (match) {
    return {
      mimeType: match[1] || providedMimeType || 'image/jpeg',
      data: match[2],
    }
  }

  return {
    mimeType: providedMimeType || 'image/jpeg',
    data: imageData,
  }
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  message: string
) {
  let timeoutId: ReturnType<typeof setTimeout> | undefined

  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(message)), timeoutMs)
  })

  try {
    return await Promise.race([promise, timeout])
  } finally {
    if (timeoutId) clearTimeout(timeoutId)
  }
}

async function fetchImageAsBase64(
  url: string,
  providedMimeType?: string
): Promise<InlineImageData> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), IMAGE_FETCH_TIMEOUT_MS)

  try {
    const response = await fetch(url, {
      signal: controller.signal,
    })
    if (!response.ok) {
      throw new Error(`Failed to fetch image: ${response.statusText}`)
    }

    const buffer = await response.arrayBuffer()
    return {
      data: Buffer.from(buffer).toString('base64'),
      mimeType:
        response.headers.get('content-type') || providedMimeType || 'image/jpeg',
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Image fetch timed out before Gemini verification.')
    }
    throw error
  } finally {
    clearTimeout(timeoutId)
  }
}

async function getInlineImageData(
  imageDataUrl?: string,
  imageData?: string,
  imageUrl?: string,
  mimeType?: string
) {
  if (imageDataUrl) return parseDataUrl(imageDataUrl, mimeType)
  if (imageData) return parseDataUrl(imageData, mimeType)
  if (imageUrl) return fetchImageAsBase64(imageUrl, mimeType)
  throw new Error('Missing image URL or image data')
}

async function runVerificationSdk(
  modelName: string,
  beforeImage: InlineImageData,
  afterImage: InlineImageData,
  issueLocation: string
) {
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '')
  const model = genAI.getGenerativeModel({
    model: modelName,
    generationConfig: {
      responseMimeType: 'application/json',
    },
  })

  const result = await withTimeout(
    model.generateContent([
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
      getResolutionVerificationPrompt(issueLocation),
    ]),
    GEMINI_TIMEOUT_MS,
    'Gemini verification timed out. Try a smaller image or retry.'
  )

  const text = getGeminiText(result)
  return parseAndValidateGeminiJson(text, ResolutionVerificationSchema)
}

export async function POST(request: NextRequest) {
  const startedAt = Date.now()
  const respond = <T>(payload: GeminiRouteResponse<T>, status = 200) =>
    routeJson(
      {
        ...payload,
        route: ROUTE_NAME,
        modelUsed: payload.modelUsed || GEMINI_MODELS.vision,
        latencyMs: Date.now() - startedAt,
      },
      status
    )

  try {
    const json = (await request.json()) as LegacyVerifyResolutionRequest
    const parsed = VerifyResolutionRequestSchema.safeParse(json)

    if (!parsed.success) {
      return respond(
        {
          success: false,
          mode: 'fallback',
          error: {
            type: 'validation',
            message:
              parsed.error.issues[0]?.message || 'Invalid verification request',
          },
        },
        400
      )
    }

    const body = parsed.data
    const preference = body.modePreference || 'auto'
    const allowFallback = body.allowFallback ?? preference !== 'live'

    if (
      (!body.beforeImageDataUrl && !body.beforeImageUrl && !body.beforeImageData) ||
      (!body.afterImageDataUrl && !body.afterImageUrl && !body.afterImageData)
    ) {
      return respond(
        {
          success: false,
          mode: 'fallback',
          error: {
            type: 'validation',
            message: 'Missing before or after image',
          },
        },
        400
      )
    }

    if (preference === 'mock' || preference === 'safe-demo') {
      return respond({
        success: true,
        data: getMockVerification('mock', 'Safe Demo Mode - no Gemini quota used'),
        mode: 'mock',
        modelUsed: 'mock',
        client: 'mock',
      })
    }

    if (!hasGeminiKey()) {
      const error = {
        type: 'configuration',
        message: 'Missing GEMINI_API_KEY',
      }
      return allowFallback
        ? respond({
            success: true,
            data: getMockVerification('mock', error.message),
            mode: 'mock',
            modelUsed: 'mock',
            client: 'mock',
            error,
          })
        : respond({ success: false, mode: 'fallback', error }, 503)
    }

    let beforeImage: InlineImageData
    let afterImage: InlineImageData

    try {
      ;[beforeImage, afterImage] = await Promise.all([
        getInlineImageData(
          body.beforeImageDataUrl,
          body.beforeImageData,
          body.beforeImageUrl,
          body.beforeMimeType
        ),
        getInlineImageData(
          body.afterImageDataUrl,
          body.afterImageData,
          body.afterImageUrl,
          body.afterMimeType
        ),
      ])
    } catch (error) {
      const routeError = getGeminiRouteError(error)
      return allowFallback
        ? respond({
            success: true,
            data: getMockVerification('fallback', routeError.message),
            mode: 'fallback',
            modelUsed: 'fallback',
            client: 'fallback',
            error: routeError,
          })
        : respond({ success: false, mode: 'fallback', error: routeError }, 422)
    }

    let lastError: GeminiRouteError | undefined
    const budget = tryConsumeGeminiBudget('/api/ai/verify-resolution')

    if (!budget.allowed) {
      return respond(
        {
          success: false,
          mode: 'fallback',
          error: budget.error || {
            type: 'LOCAL_GEMINI_BUDGET_EXCEEDED',
            message: 'Local Gemini demo budget reached. Use cached result or Safe Demo Mode.',
          },
        },
        429
      )
    }

    try {
      console.info('Gemini route call', {
        route: ROUTE_NAME,
        modelUsed: GEMINI_MODELS.vision,
        mode: 'live',
      })
      const verification = await runVerificationSdk(
        GEMINI_MODELS.vision,
        beforeImage,
        afterImage,
        body.issueLocation || 'Location not provided'
      )
      const mismatchWarning =
        verification.warning ||
        (!verification.sameLocationLikely
          ? 'After image may not be from the same reported location.'
          : !verification.sameIssueTypeLikely
            ? 'After image may not show the same civic issue type.'
            : verification.confidence < 70
              ? 'Gemini confidence is low; manual review is recommended.'
              : undefined)
      const safeVerification = {
        ...verification,
        resolved:
          verification.sameLocationLikely &&
          verification.sameIssueTypeLikely &&
          verification.resolved,
        warning: mismatchWarning,
      }
      return respond({
        success: true,
        data: {
          ...safeVerification,
          mockMode: false,
          fallbackMode: false,
          runtimeMode: 'live',
        },
        mode: 'live',
        modelUsed: GEMINI_MODELS.vision,
        client: 'sdk',
      })
    } catch (sdkError) {
      lastError = getGeminiRouteError(sdkError)
    }

    const routeError = lastError || {
      type: 'unknown',
      message: 'Gemini verification failed',
    }

    return allowFallback
      ? respond({
          success: true,
          data: getMockVerification('fallback', routeError.message),
          mode: 'fallback',
          modelUsed: GEMINI_MODELS.vision,
          client: 'fallback',
          error: routeError,
        })
      : respond({ success: false, mode: 'fallback', error: routeError }, 502)
  } catch (error) {
    const routeError = getGeminiRouteError(error)
    return respond({ success: false, mode: 'fallback', error: routeError }, 500)
  }
}
