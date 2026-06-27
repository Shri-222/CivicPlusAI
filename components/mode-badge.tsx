'use client'

import { useEffect, useState } from 'react'
import {
  RUNTIME_MODE_EVENT,
  RuntimeMode,
  RuntimeServiceStatus,
  RuntimeStatus,
  clearFallbackMode,
  getLastOperationStatus,
  getStoredModePreference,
} from '@/lib/runtime/mode'
import { recordGeminiUsage } from '@/lib/gemini/usage'

const fallbackStatus: RuntimeStatus = {
  mode: 'mock',
  label: 'MOCK MODE',
  description: 'Mode check unavailable',
  hasGeminiKey: false,
  hasFirebaseConfig: false,
  isLiveMode: false,
  isMockMode: true,
  gemini: {
    configured: false,
    healthy: false,
    error: 'Mode route unavailable',
  },
  firebase: {
    configured: false,
    healthy: false,
    error: 'Mode route unavailable',
  },
  timestamp: new Date().toISOString(),
}

function applyManualPreference(status: RuntimeStatus): RuntimeStatus {
  const preference = getStoredModePreference()
  const lastError = getLastOperationStatus()

  if (preference === 'safe-demo' || preference === 'mock') {
    return {
      ...status,
      mode: 'manual-safe-demo',
      label: 'SAFE DEMO',
      description: 'Safe Demo Mode - no Gemini quota used',
      isLiveMode: false,
      isMockMode: true,
      lastError,
    }
  }

  if (preference === 'live') {
    const healthy = status.gemini.healthy && status.firebase.healthy
    return {
      ...status,
      mode: 'manual-live',
      label: 'MANUAL LIVE',
      description: healthy
        ? 'Forced live mode - Gemini + Firestore connected. Storage not required for MVP.'
        : lastError?.message ||
          status.gemini.error ||
          status.firebase.error ||
          'Forced live mode - service check failed',
      isLiveMode: true,
      isMockMode: false,
      lastError,
    }
  }

  if (lastError) {
    return {
      ...status,
      mode: 'fallback',
      label: 'FALLBACK MODE',
      description: lastError.retryAfterSeconds
        ? `${lastError.message} - retry in ${lastError.retryAfterSeconds}s`
        : lastError.message,
      isLiveMode: false,
      isMockMode: false,
      lastError,
    }
  }

  return status
}

function modeColor(mode: RuntimeMode) {
  if (mode === 'live' || mode === 'manual-live') {
    return 'border-green-500/40 bg-green-500/10 text-green-200'
  }
  if (mode === 'fallback') {
    return 'border-orange-500/40 bg-orange-500/10 text-orange-200'
  }
  return 'border-slate-600/60 bg-slate-800/40 text-slate-200'
}

function dotColor(mode: RuntimeMode) {
  if (mode === 'live' || mode === 'manual-live') return 'bg-green-400'
  if (mode === 'fallback') return 'bg-orange-400'
  return 'bg-slate-400'
}

function geminiHealthLabel(gemini: RuntimeServiceStatus) {
  if (!gemini.configured) return 'missing'
  if (gemini.tested === false) return 'not tested'
  return gemini.healthy ? 'healthy' : 'not healthy'
}

export function ModeBadge() {
  const [status, setStatus] = useState<RuntimeStatus>(fallbackStatus)
  const [checking, setChecking] = useState(false)
  const [testingGemini, setTestingGemini] = useState(false)

  const loadMode = async (clearLastError = false) => {
    setChecking(true)
    if (clearLastError) clearFallbackMode()

    try {
      const response = await fetch('/api/runtime/mode', {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-store',
        },
      })
      if (!response.ok) throw new Error('Mode check failed')
      const data = (await response.json()) as RuntimeStatus
      setStatus(applyManualPreference(data))
    } catch (error) {
      setStatus(
        applyManualPreference({
          ...fallbackStatus,
          description:
            error instanceof Error ? error.message : 'Mode check failed',
        })
      )
    } finally {
      setChecking(false)
    }
  }

  const testGemini = async () => {
    setTestingGemini(true)

    try {
      const response = await fetch('/api/ai/health', {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-store',
        },
      })
      if (!response.ok) throw new Error('Gemini health check failed')
      const gemini = (await response.json()) as RuntimeServiceStatus

      recordGeminiUsage({
        route: '/api/ai/health',
        countedCall: !gemini.error?.includes('Local Gemini demo budget'),
        lastModelUsed: gemini.modelUsed || gemini.model,
        lastMode: gemini.healthy ? 'live' : 'fallback',
        lastResult: gemini.error?.includes('Local Gemini demo budget')
          ? 'blocked'
          : gemini.healthy
            ? 'live'
            : 'fallback',
        lastError: gemini.error,
      })

      setStatus((current) =>
        applyManualPreference({
          ...current,
          gemini,
          hasGeminiKey: gemini.configured,
          description:
            gemini.warning ||
            gemini.error ||
            current.description,
        })
      )
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Gemini health check failed'
      recordGeminiUsage({
        route: '/api/ai/health',
        countedCall: true,
        lastMode: 'fallback',
        lastResult: 'fallback',
        lastError: message,
      })
      setStatus((current) =>
        applyManualPreference({
          ...current,
          gemini: {
            ...current.gemini,
            healthy: false,
            tested: true,
            error: message,
          },
          description: message,
        })
      )
    } finally {
      setTestingGemini(false)
    }
  }

  useEffect(() => {
    const handleModeChange = () => void loadMode()
    void loadMode()

    window.addEventListener(RUNTIME_MODE_EVENT, handleModeChange)
    window.addEventListener('storage', handleModeChange)

    return () => {
      window.removeEventListener(RUNTIME_MODE_EVENT, handleModeChange)
      window.removeEventListener('storage', handleModeChange)
    }
  }, [])

  return (
    <div
      className={`rounded-lg border px-3 py-2 ${modeColor(status.mode)}`}
      title={status.lastError?.message || status.description}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${dotColor(status.mode)}`} />
          <span className="text-xs font-bold">{status.label}</span>
        </div>
        <button
          onClick={() => void loadMode(true)}
          className="rounded border border-white/10 px-2 py-0.5 text-[10px] font-semibold hover:bg-white/10 disabled:opacity-60"
          disabled={checking}
        >
          {checking ? 'Checking' : 'Retry'}
        </button>
      </div>
      <button
        onClick={() => void testGemini()}
        className="mt-2 w-full rounded border border-white/10 px-2 py-0.5 text-[10px] font-semibold hover:bg-white/10 disabled:opacity-60"
        disabled={testingGemini}
      >
        {testingGemini ? 'Testing Gemini' : 'Test Gemini'}
      </button>
      <p className="mt-1 text-[11px] leading-snug opacity-80">
        {status.description}
      </p>
      <div className="mt-2 space-y-1 text-[10px] leading-snug opacity-80">
        <p>
          Gemini: {status.gemini.configured ? 'configured' : 'missing'} /{' '}
          {geminiHealthLabel(status.gemini)}
          {status.gemini.model ? ` / ${status.gemini.model}` : ''}
        </p>
        <p>
          Firestore: {status.firebase.configured ? 'configured' : 'missing'} /{' '}
          {status.firebase.healthy ? 'healthy' : 'not healthy'}
        </p>
        {(status.lastError?.message ||
          status.gemini.warning ||
          status.gemini.error ||
          status.firebase.error) && (
          <p>
            Notice:{' '}
            {status.lastError?.message ||
              status.gemini.warning ||
              status.gemini.error ||
              status.firebase.error}
          </p>
        )}
      </div>
    </div>
  )
}
