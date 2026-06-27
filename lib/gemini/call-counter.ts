'use client'

export const GEMINI_USAGE_STORAGE_KEY = 'civicpulse.gemini.usage'
export const GEMINI_USAGE_EVENT = 'civicpulse-gemini-usage-change'

export interface GeminiUsageState {
  callsThisSession: number
  lastRoute?: string
  lastRouteCalled?: string
  lastModelUsed?: string
  lastError?: string
  lastMode?: 'live' | 'mock' | 'fallback'
  lastResult?: 'live' | 'cached' | 'demo' | 'fallback' | 'blocked'
  updatedAt?: string
}

export function getGeminiUsage(): GeminiUsageState {
  if (typeof window === 'undefined') return { callsThisSession: 0 }

  try {
    const stored = window.sessionStorage.getItem(GEMINI_USAGE_STORAGE_KEY)
    return stored
      ? (JSON.parse(stored) as GeminiUsageState)
      : { callsThisSession: 0 }
  } catch {
    return { callsThisSession: 0 }
  }
}

export function recordGeminiUsage(
  update: Omit<Partial<GeminiUsageState>, 'callsThisSession'> & {
    route?: string
    countedCall?: boolean
  }
) {
  if (typeof window === 'undefined') return

  const current = getGeminiUsage()
  const route = update.route || update.lastRouteCalled || update.lastRoute || current.lastRoute
  const next: GeminiUsageState = {
    callsThisSession: current.callsThisSession + (update.countedCall ? 1 : 0),
    lastRoute: route,
    lastRouteCalled: route,
    lastModelUsed: update.lastModelUsed || current.lastModelUsed,
    lastError: update.lastError,
    lastMode: update.lastMode || current.lastMode,
    lastResult: update.lastResult || current.lastResult,
    updatedAt: new Date().toISOString(),
  }

  window.sessionStorage.setItem(GEMINI_USAGE_STORAGE_KEY, JSON.stringify(next))
  window.dispatchEvent(new Event(GEMINI_USAGE_EVENT))
}
