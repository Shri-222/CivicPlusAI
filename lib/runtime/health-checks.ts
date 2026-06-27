import { GoogleGenerativeAI } from '@google/generative-ai'
import { collection, getDocs, limit, query } from 'firebase/firestore'
import { db } from '@/lib/firebase/client'
import { GEMINI_MODELS } from '@/lib/gemini/models'
import {
  describeGeminiHealthError,
  sanitizeGeminiError,
} from '@/lib/gemini/errors'
import { tryConsumeGeminiBudget } from '@/lib/gemini/rate-guard'
import {
  RuntimeServiceStatus,
  getMissingFirebaseKeys,
  hasFirebaseConfig,
  hasGeminiKey,
} from '@/lib/runtime/mode'

function errorMessage(error: unknown) {
  return sanitizeGeminiError(error)
}

export function getRetryAfterSeconds(message: string) {
  const retryMatch = message.match(/retry(?:\s|-)?after[^0-9]*(\d+)/i)
  const quotaMatch = message.match(/quota|resource_exhausted|429/i)
  if (retryMatch) return Number(retryMatch[1])
  if (quotaMatch) return 60
  return undefined
}

export async function checkGeminiHealth(): Promise<RuntimeServiceStatus> {
  const model = GEMINI_MODELS.text

  if (!hasGeminiKey()) {
    return {
      configured: false,
      healthy: false,
      model,
      error: 'key missing: GEMINI_API_KEY is not configured',
    }
  }

  const budget = tryConsumeGeminiBudget('/api/ai/health')
  if (!budget.allowed) {
    return {
      configured: true,
      healthy: false,
      model,
      tested: true,
      error: budget.error?.message || 'Local Gemini demo budget reached.',
    }
  }

  try {
    console.info('Gemini route call', {
      route: 'health',
      modelUsed: model,
      mode: 'live',
    })
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '')
    const geminiModel = genAI.getGenerativeModel({
      model,
      generationConfig: {
        responseMimeType: 'application/json',
      },
    })
    await geminiModel.generateContent('Return JSON: {"ok":true}')

    return {
      configured: true,
      healthy: true,
      model,
      tested: true,
    }
  } catch (sdkError) {
    return {
      configured: true,
      healthy: false,
      model,
      tested: true,
      error: describeGeminiHealthError(sdkError),
    }
  }
}

export function getGeminiConfiguredStatus(): RuntimeServiceStatus {
  const model = GEMINI_MODELS.text

  if (!hasGeminiKey()) {
    return {
      configured: false,
      healthy: false,
      model,
      tested: false,
      error: 'key missing: GEMINI_API_KEY is not configured',
    }
  }

  return {
    configured: true,
    healthy: true,
    model,
    tested: false,
    warning: 'Gemini configured; health not tested automatically.',
  }
}

export async function checkFirebaseHealth(): Promise<RuntimeServiceStatus> {
  const missingKeys = getMissingFirebaseKeys()

  if (!hasFirebaseConfig()) {
    return {
      configured: false,
      healthy: false,
      error: `Missing Firestore config: ${missingKeys.join(', ')}`,
    }
  }

  if (!db) {
    return {
      configured: true,
      healthy: false,
      error: 'Firestore configured, but Firestore did not initialize.',
    }
  }

  try {
    await getDocs(query(collection(db, 'issues'), limit(1)))

    return {
      configured: true,
      healthy: true,
    }
  } catch (error) {
    return {
      configured: true,
      healthy: false,
      error: `Firestore configured, but permission/read failed: ${errorMessage(error)}`,
    }
  }
}
