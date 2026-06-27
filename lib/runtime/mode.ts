export type RuntimeMode =
  | 'live'
  | 'mock'
  | 'safe-demo'
  | 'fallback'
  | 'manual-live'
  | 'manual-mock'
  | 'manual-safe-demo'

export type RuntimeModePreference = 'auto' | 'live' | 'mock' | 'safe-demo'

export interface RuntimeServiceStatus {
  configured: boolean
  healthy: boolean
  model?: string
  modelUsed?: string
  error?: string
  warning?: string
  tested?: boolean
}

export interface RuntimeStatus {
  mode: RuntimeMode
  label: string
  description: string
  hasGeminiKey: boolean
  hasFirebaseConfig: boolean
  isLiveMode: boolean
  isMockMode: boolean
  gemini: RuntimeServiceStatus
  firebase: RuntimeServiceStatus
  timestamp: string
  lastError?: RuntimeOperationStatus
}

export interface RuntimeOperationStatus {
  mode: 'fallback'
  service: 'gemini' | 'firebase' | 'runtime'
  operation: string
  message: string
  retryAfterSeconds?: number
  timestamp: string
}

type RuntimeEnv = Record<string, string | undefined>

export const MODE_PREFERENCE_STORAGE_KEY = 'civicpulse_runtime_mode'
export const LAST_OPERATION_STATUS_KEY = 'civicpulse.runtime.lastOperation'
export const FALLBACK_MODE_STORAGE_KEY = 'civicpulse.runtime.fallback'
export const RUNTIME_MODE_EVENT = 'civicpulse-runtime-mode-change'
export const LAST_OPERATION_TTL_MS = 5 * 60 * 1000

const firebaseEnvFields = [
  {
    envKey: 'NEXT_PUBLIC_FIREBASE_API_KEY',
    statusKey: 'firebaseApiKey',
    requiredForMvp: true,
  },
  {
    envKey: 'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN',
    statusKey: 'firebaseAuthDomain',
    requiredForMvp: true,
  },
  {
    envKey: 'NEXT_PUBLIC_FIREBASE_PROJECT_ID',
    statusKey: 'firebaseProjectId',
    requiredForMvp: true,
  },
  {
    envKey: 'NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET',
    statusKey: 'firebaseStorageBucket',
    requiredForMvp: false,
  },
  {
    envKey: 'NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID',
    statusKey: 'firebaseMessagingSenderId',
    requiredForMvp: true,
  },
  {
    envKey: 'NEXT_PUBLIC_FIREBASE_APP_ID',
    statusKey: 'firebaseAppId',
    requiredForMvp: true,
  },
] as const

type FirebaseEnvField = (typeof firebaseEnvFields)[number]
type FirebaseEnvKey = FirebaseEnvField['envKey']
type FirebaseStatusKey = FirebaseEnvField['statusKey']
export type FirebaseConfigStatus = Record<FirebaseStatusKey, boolean>

function hasValue(value: string | undefined) {
  return Boolean(value && value.trim().length > 0)
}

function getFirebaseEnv(env?: RuntimeEnv): Record<FirebaseEnvKey, string | undefined> {
  if (env) {
    return {
      NEXT_PUBLIC_FIREBASE_API_KEY: env.NEXT_PUBLIC_FIREBASE_API_KEY,
      NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
      NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET:
        env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
      NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID:
        env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
      NEXT_PUBLIC_FIREBASE_APP_ID: env.NEXT_PUBLIC_FIREBASE_APP_ID,
    }
  }

  return {
    NEXT_PUBLIC_FIREBASE_API_KEY:
      process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN:
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    NEXT_PUBLIC_FIREBASE_PROJECT_ID:
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET:
      process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID:
      process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    NEXT_PUBLIC_FIREBASE_APP_ID:
      process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  }
}

export function hasGeminiKey(env: RuntimeEnv = process.env) {
  return hasValue(env.GEMINI_API_KEY)
}

export function getFirebaseConfigStatus(env?: RuntimeEnv): FirebaseConfigStatus {
  const firebaseEnv = getFirebaseEnv(env)

  return firebaseEnvFields.reduce((status, field) => {
    status[field.statusKey] = hasValue(firebaseEnv[field.envKey])
    return status
  }, {} as FirebaseConfigStatus)
}

export function hasFirebaseConfig(env?: RuntimeEnv) {
  const status = getFirebaseConfigStatus(env)
  return firebaseEnvFields
    .filter((field) => field.requiredForMvp)
    .every((field) => status[field.statusKey])
}

export function getMissingFirebaseKeys(env?: RuntimeEnv) {
  const status = getFirebaseConfigStatus(env)
  return firebaseEnvFields
    .filter((field) => field.requiredForMvp && !status[field.statusKey])
    .map((field) => field.envKey)
}

export function getRuntimeStatusFromHealth(
  gemini: RuntimeServiceStatus,
  firebase: RuntimeServiceStatus,
  lastError?: RuntimeOperationStatus
): RuntimeStatus {
  const credentialsMissing = !gemini.configured || !firebase.configured
  const servicesHealthy = gemini.healthy && firebase.healthy
  const mode: RuntimeMode = credentialsMissing
    ? 'mock'
    : servicesHealthy
      ? lastError
        ? 'fallback'
        : 'live'
      : 'fallback'

  const label =
    mode === 'live'
      ? 'LIVE MODE'
      : mode === 'fallback'
        ? 'FALLBACK MODE'
        : 'MOCK MODE'

  const description =
    mode === 'live'
      ? 'Gemini + Firestore connected. Storage not required for MVP.'
      : mode === 'fallback'
        ? lastError?.message || gemini.error || firebase.error || 'Live service failed'
        : !gemini.configured
          ? 'Missing GEMINI_API_KEY'
          : 'Missing Firestore configuration'

  return {
    mode,
    label,
    description,
    hasGeminiKey: gemini.configured,
    hasFirebaseConfig: firebase.configured,
    isLiveMode: mode === 'live',
    isMockMode: mode === 'mock',
    gemini,
    firebase,
    timestamp: new Date().toISOString(),
    lastError,
  }
}

export function getStoredModePreference(): RuntimeModePreference {
  if (typeof window === 'undefined') return 'auto'

  const stored = window.localStorage.getItem(MODE_PREFERENCE_STORAGE_KEY)
  if (stored === 'mock') return 'safe-demo'
  return stored === 'live' || stored === 'safe-demo' ? stored : 'auto'
}

export function setStoredModePreference(preference: RuntimeModePreference) {
  if (typeof window === 'undefined') return

  if (preference === 'auto') {
    window.localStorage.removeItem(MODE_PREFERENCE_STORAGE_KEY)
  } else {
    window.localStorage.setItem(MODE_PREFERENCE_STORAGE_KEY, preference)
  }

  window.dispatchEvent(new Event(RUNTIME_MODE_EVENT))
}

export function resetStoredModePreference() {
  if (typeof window === 'undefined') return

  window.localStorage.removeItem(MODE_PREFERENCE_STORAGE_KEY)
  clearFallbackMode()
  window.dispatchEvent(new Event(RUNTIME_MODE_EVENT))
}

export function getLastOperationStatus(): RuntimeOperationStatus | undefined {
  if (typeof window === 'undefined') return undefined

  const stored = window.localStorage.getItem(LAST_OPERATION_STATUS_KEY)
  if (!stored) {
    window.localStorage.removeItem(FALLBACK_MODE_STORAGE_KEY)
    return undefined
  }

  try {
    const parsed = JSON.parse(stored) as RuntimeOperationStatus
    const age = Date.now() - new Date(parsed.timestamp).getTime()
    if (!Number.isFinite(age) || age > LAST_OPERATION_TTL_MS) {
      clearFallbackMode()
      return undefined
    }
    return parsed
  } catch {
    clearFallbackMode()
    return undefined
  }
}

export function markFallbackMode(
  reason: string,
  details: Partial<Pick<RuntimeOperationStatus, 'service' | 'operation' | 'retryAfterSeconds'>> = {}
) {
  if (typeof window === 'undefined') return

  const status: RuntimeOperationStatus = {
    mode: 'fallback',
    service: details.service || 'runtime',
    operation: details.operation || 'operation',
    message: reason,
    retryAfterSeconds: details.retryAfterSeconds,
    timestamp: new Date().toISOString(),
  }

  window.localStorage.setItem(LAST_OPERATION_STATUS_KEY, JSON.stringify(status))
  window.localStorage.removeItem(FALLBACK_MODE_STORAGE_KEY)
  window.dispatchEvent(new Event(RUNTIME_MODE_EVENT))
}

export function clearFallbackMode() {
  if (typeof window === 'undefined') return

  window.localStorage.removeItem(LAST_OPERATION_STATUS_KEY)
  window.localStorage.removeItem(FALLBACK_MODE_STORAGE_KEY)
  window.dispatchEvent(new Event(RUNTIME_MODE_EVENT))
}
