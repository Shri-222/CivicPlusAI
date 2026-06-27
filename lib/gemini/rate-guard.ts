export const maxGeminiCallsPerMinute = 4
export const maxGeminiCallsPerDay = 15

interface GeminiCallRecord {
  route: string
  timestamp: number
}

interface GeminiBudgetResult {
  allowed: boolean
  minuteCount: number
  dayCount: number
  retryAfterSeconds?: number
  error?: {
    type: 'LOCAL_GEMINI_BUDGET_EXCEEDED'
    message: string
  }
}

const calls: GeminiCallRecord[] = []

function currentDayKey(timestamp: number) {
  return new Date(timestamp).toISOString().slice(0, 10)
}

function prune(now = Date.now()) {
  const dayKey = currentDayKey(now)
  for (let index = calls.length - 1; index >= 0; index -= 1) {
    if (currentDayKey(calls[index].timestamp) !== dayKey) {
      calls.splice(index, 1)
    }
  }
}

export function getGeminiBudgetSnapshot(now = Date.now()) {
  prune(now)
  const minuteStart = now - 60 * 1000
  const minuteCount = calls.filter((call) => call.timestamp >= minuteStart).length

  return {
    maxGeminiCallsPerMinute,
    maxGeminiCallsPerDay,
    minuteCount,
    dayCount: calls.length,
  }
}

export function tryConsumeGeminiBudget(route: string): GeminiBudgetResult {
  const now = Date.now()
  const snapshot = getGeminiBudgetSnapshot(now)

  if (
    snapshot.minuteCount >= maxGeminiCallsPerMinute ||
    snapshot.dayCount >= maxGeminiCallsPerDay
  ) {
    return {
      allowed: false,
      minuteCount: snapshot.minuteCount,
      dayCount: snapshot.dayCount,
      retryAfterSeconds:
        snapshot.minuteCount >= maxGeminiCallsPerMinute ? 60 : undefined,
      error: {
        type: 'LOCAL_GEMINI_BUDGET_EXCEEDED',
        message: 'Local Gemini demo budget reached. Use cached result or Safe Demo Mode.',
      },
    }
  }

  calls.push({ route, timestamp: now })
  return {
    allowed: true,
    minuteCount: snapshot.minuteCount + 1,
    dayCount: snapshot.dayCount + 1,
  }
}
