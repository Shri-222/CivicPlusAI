import { NextRequest, NextResponse } from 'next/server'
import { GoogleGenerativeAI } from '@google/generative-ai'
import { z } from 'zod'
import { AIAnalysisSchema, type AIAnalysis } from '@/lib/gemini/schemas'
import { getIssueAnalysisPrompt } from '@/lib/gemini/prompts'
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

const ROUTE_NAME = 'analyze-issue'
const GEMINI_TIMEOUT_MS = 30000
const IMAGE_FETCH_TIMEOUT_MS = 15000

const AnalyzeIssueRequestSchema = z.object({
  imageDataUrl: z.string().trim().min(1).optional(),
  imageUrl: z.string().trim().min(1).optional(),
  imageData: z.string().trim().min(1).optional(),
  mimeType: z.string().trim().min(1).optional(),
  description: z.string().trim().min(1),
  category: z.string().trim().min(1).optional(),
  modePreference: z.enum(['auto', 'live', 'mock', 'safe-demo']).optional(),
  allowFallback: z.boolean().optional(),
  location: z.object({
    lat: z.number().nullable().optional(),
    lng: z.number().nullable().optional(),
    address: z.string().trim().optional().default('Location not provided'),
  }),
})

type AnalyzeIssueRequest = z.infer<typeof AnalyzeIssueRequestSchema>

interface LegacyAnalyzeIssueRequest {
  imageDataUrl?: string
  imageUrl?: string
  imageData?: string
  mimeType?: string
  description: string
  category?: string
  modePreference?: ModePreference
  allowFallback?: boolean
  location: {
    lat: number | null
    lng: number | null
    address: string
  }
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

function getMockAnalysis(
  request: Partial<AnalyzeIssueRequest>,
  mode: 'mock' | 'fallback',
  reason?: string
): AIAnalysis {
  const requestedCategory = request.category || 'pothole'
  const category = AIAnalysisSchema.shape.category.safeParse(requestedCategory)
    .success
    ? requestedCategory
    : 'pothole'

  return {
    category: category as AIAnalysis['category'],
    severity: category === 'streetlight' || category === 'waste' ? 'medium' : 'high',
    confidence: mode === 'fallback' ? 72 : 92,
    department:
      category === 'streetlight'
        ? 'Street Lighting Department'
        : category === 'water'
          ? 'Water Supply Department'
          : category === 'waste'
            ? 'Solid Waste Management Department'
            : 'Road Maintenance Department',
    urgency: mode === 'fallback' ? 'Municipal review required' : 'High Priority - 3-7 days',
    estimatedImpact: '300+ people daily',
    riskSummary:
      request.description ||
      'The uploaded image appears to show a civic infrastructure issue that needs municipal inspection.',
    witnessReport: [
      'Civic issue image was received',
      'Location and citizen description were preserved',
      mode === 'fallback'
        ? 'Fallback analysis was used after a live call failed'
        : 'Demo analysis is active by mode selection',
    ],
    suggestedActions: [
      'Inspect the reported location',
      'Prioritize repair based on public safety risk',
      'Update citizen after field verification',
    ],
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
  imageUrl: string,
  providedMimeType?: string
): Promise<InlineImageData> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), IMAGE_FETCH_TIMEOUT_MS)

  try {
    const response = await fetch(imageUrl, {
      signal: controller.signal,
    })
    if (!response.ok) {
      throw new Error(`Failed to fetch image: ${response.statusText}`)
    }

    const mimeType =
      response.headers.get('content-type') || providedMimeType || 'image/jpeg'
    const imageBuffer = await response.arrayBuffer()

    return {
      data: Buffer.from(imageBuffer).toString('base64'),
      mimeType,
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Image fetch timed out before Gemini analysis.')
    }
    throw error
  } finally {
    clearTimeout(timeoutId)
  }
}

async function getInlineImageData(
  body: AnalyzeIssueRequest
): Promise<InlineImageData> {
  if (body.imageDataUrl) {
    return parseDataUrl(body.imageDataUrl, body.mimeType)
  }

  if (body.imageData) {
    return parseDataUrl(body.imageData, body.mimeType)
  }

  if (!body.imageUrl) {
    throw new Error('No image URL or image data provided')
  }

  return fetchImageAsBase64(body.imageUrl, body.mimeType)
}

function getAnalysisPrompt(body: AnalyzeIssueRequest) {
  return `${getIssueAnalysisPrompt(
    body.description,
    `${body.location.address} (${body.location.lat ?? 'unknown'}, ${
      body.location.lng ?? 'unknown'
    })`
  )}

Citizen-selected category: ${body.category || 'not provided'}`
}

async function runAnalysisSdk(
  modelName: string,
  body: AnalyzeIssueRequest,
  image: InlineImageData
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
      getAnalysisPrompt(body),
      {
        inlineData: {
          data: image.data,
          mimeType: image.mimeType,
        },
      },
    ]),
    GEMINI_TIMEOUT_MS,
    'Gemini analysis timed out. Try a smaller image or retry.'
  )

  const text = getGeminiText(result)
  return parseAndValidateGeminiJson(text, AIAnalysisSchema)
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
    const json = (await request.json()) as LegacyAnalyzeIssueRequest
    const parsed = AnalyzeIssueRequestSchema.safeParse(json)

    if (!parsed.success) {
      return respond(
        {
          success: false,
          mode: 'fallback',
          error: {
            type: 'validation',
            message: parsed.error.issues[0]?.message || 'Invalid analysis request',
          },
        },
        400
      )
    }

    const body = parsed.data
    const preference = body.modePreference || 'auto'
    const allowFallback = body.allowFallback ?? preference !== 'live'

    if (!body.imageDataUrl && !body.imageData && !body.imageUrl) {
      return respond(
        {
          success: false,
          mode: 'fallback',
          error: {
            type: 'validation',
            message: 'Missing image, description, or location',
          },
        },
        400
      )
    }

    if (preference === 'mock' || preference === 'safe-demo') {
      return respond({
        success: true,
        data: getMockAnalysis(body, 'mock', 'Safe Demo Mode - no Gemini quota used'),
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
            data: getMockAnalysis(body, 'mock', error.message),
            mode: 'mock',
            modelUsed: 'mock',
            client: 'mock',
            error,
          })
        : respond({ success: false, mode: 'fallback', error }, 503)
    }

    let image: InlineImageData
    try {
      image = await getInlineImageData(body)
    } catch (error) {
      const routeError = getGeminiRouteError(error)
      return allowFallback
        ? respond({
            success: true,
            data: getMockAnalysis(body, 'fallback', routeError.message),
            mode: 'fallback',
            modelUsed: 'fallback',
            client: 'fallback',
            error: routeError,
          })
        : respond({ success: false, mode: 'fallback', error: routeError }, 422)
    }

    let lastError: GeminiRouteError | undefined
    const budget = tryConsumeGeminiBudget('/api/ai/analyze-issue')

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
      const analysis = await runAnalysisSdk(GEMINI_MODELS.vision, body, image)
      return respond({
        success: true,
        data: {
          ...analysis,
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
      message: 'Gemini analysis failed',
    }

    return allowFallback
      ? respond({
          success: true,
          data: getMockAnalysis(body, 'fallback', routeError.message),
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
