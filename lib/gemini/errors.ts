export interface GeminiRouteError {
  type: string
  message: string
  retryAfterSeconds?: number
  status?: number
  sdkError?: string
  restError?: string
  troubleshooting?: string[]
}

export const GEMINI_NETWORK_TROUBLESHOOTING = [
  'Check internet connection',
  'Disable VPN/proxy temporarily',
  'Check firewall/antivirus',
  'Try /api/ai/diagnostics',
  'Restart dev server',
]

export function sanitizeGeminiError(error: unknown) {
  const raw = error instanceof Error ? error.message : String(error)
  const apiKey = process.env.GEMINI_API_KEY
  let sanitized = raw.replace(/([?&]key=)[^&\s"]+/gi, '$1[REDACTED]')

  if (apiKey) {
    sanitized = sanitized.split(apiKey).join('[REDACTED]')
  }

  return sanitized
}

export function isGenericGeminiFetchError(error: unknown) {
  const message = sanitizeGeminiError(error).toLowerCase()
  return (
    /fetch failed|failed to fetch|network request failed/.test(message) &&
    !/429|quota|resource_exhausted|api key|permission_denied|not found|unsupported/.test(
      message
    )
  )
}

export function getGeminiErrorStatus(error: unknown) {
  if (error && typeof error === 'object' && 'status' in error) {
    const status = Number((error as { status?: unknown }).status)
    return Number.isFinite(status) ? status : undefined
  }

  const match = sanitizeGeminiError(error).match(/\[(\d{3})\]|\bstatus(?:\s|:)+(\d{3})/i)
  const status = Number(match?.[1] || match?.[2])
  return Number.isFinite(status) ? status : undefined
}

export function getGeminiRouteError(error: unknown): GeminiRouteError {
  const message = sanitizeGeminiError(error)
  const lower = message.toLowerCase()
  const retryMatch = message.match(/retry(?:\s|-)?after[^0-9]*(\d+)/i)
  const retryDelayMatch = message.match(/retryDelay"?:"?(\d+)s/i)
  const status = getGeminiErrorStatus(error)

  const type = /quota|resource_exhausted|429/.test(lower)
    ? 'quota'
    : /api key|api_key|invalid key|permission_denied|unauthorized|401|403/.test(lower)
      ? 'invalid_api_key'
      : /model|not found|unsupported|404/.test(lower)
      ? 'model'
      : /unavailable|timeout|network|fetch failed|failed to fetch|503|502|eai_again|enotfound|econnrefused|econnreset/.test(lower)
        ? 'unavailable'
        : /json|parse|schema|validation/.test(lower)
          ? 'invalid_json'
          : 'unknown'

  return {
    type,
    message,
    retryAfterSeconds: retryMatch
      ? Number(retryMatch[1])
      : retryDelayMatch
        ? Number(retryDelayMatch[1])
      : type === 'quota'
        ? 60
        : undefined,
    status,
  }
}

export function shouldTryFallbackModel(error: GeminiRouteError) {
  return error.type === 'quota' || error.type === 'model' || error.type === 'unavailable'
}

export function createGeminiNetworkRouteError(
  sdkError: unknown,
  restError: unknown
): GeminiRouteError {
  return {
    type: 'GEMINI_NETWORK_ERROR',
    message: 'Could not reach Gemini API from the server runtime.',
    sdkError: sanitizeGeminiError(sdkError),
    restError: sanitizeGeminiError(restError),
    troubleshooting: GEMINI_NETWORK_TROUBLESHOOTING,
  }
}

export function getGeminiSdkRestRouteError(
  sdkError: unknown,
  restError: unknown
): GeminiRouteError {
  const restRouteError = getGeminiRouteError(restError)

  if (restRouteError.type === 'unavailable') {
    return createGeminiNetworkRouteError(sdkError, restError)
  }

  return {
    ...restRouteError,
    sdkError: sanitizeGeminiError(sdkError),
    restError: sanitizeGeminiError(restError),
  }
}

export function describeGeminiHealthError(error: unknown) {
  const routeError = getGeminiRouteError(error)

  if (routeError.type === 'quota') {
    return `quota exceeded: ${routeError.message}`
  }
  if (routeError.type === 'invalid_api_key') {
    return `invalid API key: ${routeError.message}`
  }
  if (routeError.type === 'model') {
    return `model unavailable: ${routeError.message}`
  }
  if (routeError.type === 'unavailable') {
    return `network unreachable: ${routeError.message}`
  }

  return `unknown Gemini error: ${routeError.message}`
}
