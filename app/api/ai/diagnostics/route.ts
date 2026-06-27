import { NextResponse } from 'next/server'
import { GoogleGenerativeAI } from '@google/generative-ai'
import { getGeminiText } from '@/lib/gemini/json'
import { GEMINI_MODELS } from '@/lib/gemini/models'
import {
  getGeminiRouteError,
  sanitizeGeminiError,
} from '@/lib/gemini/errors'
import { generateTextWithGeminiRest } from '@/lib/gemini/rest-client'
import { tryConsumeGeminiBudget } from '@/lib/gemini/rate-guard'

export const dynamic = 'force-dynamic'

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com'
const MODEL_LIST_URL = `${GEMINI_API_BASE}/v1beta/models`
const TINY_PROMPT = 'Return JSON: {"ok":true}'

interface DiagnosticCheck {
  ok: boolean
  status?: number
  error?: string
}

async function checkNetwork(): Promise<DiagnosticCheck> {
  try {
    const response = await fetch(GEMINI_API_BASE, {
      cache: 'no-store',
    })

    return {
      ok: true,
      status: response.status,
    }
  } catch (error) {
    return {
      ok: false,
      error: sanitizeGeminiError(error),
    }
  }
}

async function checkModelList(apiKey?: string): Promise<{
  ok: boolean
  models?: string[]
  error?: string
}> {
  if (!apiKey) {
    return {
      ok: false,
      error: 'GEMINI_API_KEY is missing.',
    }
  }

  try {
    const response = await fetch(
      `${MODEL_LIST_URL}?key=${encodeURIComponent(apiKey)}`,
      {
        cache: 'no-store',
      }
    )
    const text = await response.text()
    const payload = text ? JSON.parse(text) : {}

    if (!response.ok) {
      return {
        ok: false,
        error: sanitizeGeminiError(JSON.stringify(payload)),
      }
    }

    const models = Array.isArray(payload.models)
      ? payload.models
          .map((model: { name?: string }) => model.name || '')
          .filter((name: string) => name.toLowerCase().includes('gemini'))
      : []

    return {
      ok: true,
      models,
    }
  } catch (error) {
    return {
      ok: false,
      error: sanitizeGeminiError(error),
    }
  }
}

async function checkSdk(apiKey?: string): Promise<DiagnosticCheck> {
  if (!apiKey) {
    return {
      ok: false,
      error: 'GEMINI_API_KEY is missing.',
    }
  }

  const budget = tryConsumeGeminiBudget('/api/ai/diagnostics:sdk')
  if (!budget.allowed) {
    return {
      ok: false,
      error: budget.error?.message || 'Local Gemini demo budget reached.',
    }
  }

  try {
    console.info('Gemini route call', {
      route: 'diagnostics:sdk',
      modelUsed: GEMINI_MODELS.text,
      mode: 'live',
    })
    const genAI = new GoogleGenerativeAI(apiKey)
    const model = genAI.getGenerativeModel({
      model: GEMINI_MODELS.text,
      generationConfig: {
        responseMimeType: 'application/json',
      },
    })
    const result = await model.generateContent(TINY_PROMPT)
    getGeminiText(result)

    return {
      ok: true,
    }
  } catch (error) {
    return {
      ok: false,
      error: sanitizeGeminiError(error),
    }
  }
}

async function checkRest(apiKey?: string): Promise<DiagnosticCheck> {
  if (!apiKey) {
    return {
      ok: false,
      error: 'GEMINI_API_KEY is missing.',
    }
  }

  const budget = tryConsumeGeminiBudget('/api/ai/diagnostics:rest')
  if (!budget.allowed) {
    return {
      ok: false,
      error: budget.error?.message || 'Local Gemini demo budget reached.',
    }
  }

  try {
    console.info('Gemini route call', {
      route: 'diagnostics:rest',
      modelUsed: GEMINI_MODELS.text,
      mode: 'live',
    })
    await generateTextWithGeminiRest(GEMINI_MODELS.text, TINY_PROMPT)

    return {
      ok: true,
    }
  } catch (error) {
    const routeError = getGeminiRouteError(error)
    return {
      ok: false,
      status: routeError.status,
      error: routeError.message,
    }
  }
}

function getRecommendation(results: {
  apiKeyPresent: boolean
  network: DiagnosticCheck
  modelList: { ok: boolean; error?: string }
  sdkTest: DiagnosticCheck
  restTest: DiagnosticCheck
}) {
  if (!results.apiKeyPresent) {
    return 'Add GEMINI_API_KEY to .env.local and restart the dev server.'
  }

  if (!results.network.ok) {
    return 'Gemini host is unreachable from the server runtime. Check internet, VPN/proxy, firewall, or antivirus.'
  }

  const sdkError = results.sdkTest.error
    ? getGeminiRouteError(results.sdkTest.error)
    : null
  const restError = results.restTest.error
    ? getGeminiRouteError(results.restTest.error)
    : null
  const classifiedError = restError || sdkError

  if (results.sdkTest.ok) {
    return 'Gemini SDK is reachable from the server runtime.'
  }

  if (!results.sdkTest.ok && results.restTest.ok) {
    return 'Gemini REST client is healthy but the SDK failed. Normal app routes still use one guarded SDK call; REST is diagnostic-only.'
  }

  if (classifiedError?.type === 'quota') {
    return `Gemini quota is exceeded. Retry after ${
      classifiedError.retryAfterSeconds || 60
    } seconds or switch to a model/key with quota.`
  }

  if (classifiedError?.type === 'invalid_api_key') {
    return 'The Gemini API key appears invalid or unauthorized. Regenerate the key and restart the dev server.'
  }

  if (classifiedError?.type === 'model') {
    return 'The configured Gemini model is unavailable. Check GEMINI_TEXT_MODEL and GEMINI_VISION_MODEL.'
  }

  if (results.modelList.ok && !results.restTest.ok) {
    return 'Model list works, but generateContent failed. Check quota, model availability, and API key permissions.'
  }

  return 'Run /api/ai/diagnostics after restarting the dev server. If both SDK and REST fail, check network/proxy/firewall access to Gemini.'
}

export async function GET() {
  const apiKey = process.env.GEMINI_API_KEY
  const [network, modelList, sdkTest, restTest] = await Promise.all([
    checkNetwork(),
    checkModelList(apiKey),
    checkSdk(apiKey),
    checkRest(apiKey),
  ])

  const recommendation = getRecommendation({
    apiKeyPresent: Boolean(apiKey),
    network,
    modelList,
    sdkTest,
    restTest,
  })

  return NextResponse.json(
    {
      env: {
        geminiApiKeyPresent: Boolean(apiKey),
        textModel: GEMINI_MODELS.text,
        visionModel: GEMINI_MODELS.vision,
      },
      route: 'diagnostics',
      mode: 'live',
      modelUsed: GEMINI_MODELS.text,
      network,
      modelList,
      sdkTest,
      restTest,
      recommendation,
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  )
}
