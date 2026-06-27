'use client'

import { useEffect, useState } from 'react'
import {
  GEMINI_USAGE_EVENT,
  GeminiUsageState,
  getGeminiUsage,
} from '@/lib/gemini/usage'

export function GeminiUsageCounter() {
  const [usage, setUsage] = useState<GeminiUsageState>({
    callsThisSession: 0,
  })

  useEffect(() => {
    const refresh = () => setUsage(getGeminiUsage())
    refresh()
    window.addEventListener(GEMINI_USAGE_EVENT, refresh)
    window.addEventListener('storage', refresh)

    return () => {
      window.removeEventListener(GEMINI_USAGE_EVENT, refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])

  return (
    <div className="mt-2 rounded border border-slate-700/60 bg-slate-900/50 px-2 py-1.5 text-[10px] leading-snug text-slate-300">
      <p className="font-semibold">Gemini calls this session: {usage.callsThisSession}</p>
      {usage.lastRoute && <p className="text-slate-400">Last route: {usage.lastRoute}</p>}
      {usage.lastModelUsed && <p className="text-slate-400">Last model: {usage.lastModelUsed}</p>}
      {usage.lastMode && <p className="text-slate-400">Last mode: {usage.lastMode}</p>}
      {usage.lastResult && <p className="text-slate-400">Last result: {usage.lastResult}</p>}
      {usage.lastError && <p className="text-orange-300">Last error: {usage.lastError}</p>}
    </div>
  )
}
