'use client'

import { useEffect, useState } from 'react'
import {
  RuntimeModePreference,
  getStoredModePreference,
  resetStoredModePreference,
  setStoredModePreference,
} from '@/lib/runtime/mode'

const options: Array<{ label: string; value: RuntimeModePreference }> = [
  { label: 'Auto', value: 'auto' },
  { label: 'Live Gemini', value: 'live' },
  { label: 'Safe Demo', value: 'safe-demo' },
]

export function ModeSwitcher() {
  const [preference, setPreference] = useState<RuntimeModePreference>('auto')

  useEffect(() => {
    setPreference(getStoredModePreference())
  }, [])

  const updatePreference = (nextPreference: RuntimeModePreference) => {
    setPreference(nextPreference)
    setStoredModePreference(nextPreference)
  }

  const resetMode = () => {
    setPreference('auto')
    resetStoredModePreference()
  }

  return (
    <div className="mt-3 rounded-lg border border-slate-700/60 bg-slate-900/50 p-2">
      <div className="grid grid-cols-3 gap-1">
        {options.map((option) => (
          <button
            key={option.value}
            onClick={() => updatePreference(option.value)}
            className={`rounded px-2 py-1 text-[10px] font-semibold transition-all ${
              preference === option.value
                ? 'bg-cyan-500/20 text-cyan-200'
                : 'text-slate-400 hover:bg-slate-800 hover:text-white'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
      <button
        onClick={resetMode}
        className="mt-2 w-full rounded border border-slate-700 px-2 py-1 text-[10px] font-semibold text-slate-300 hover:bg-slate-800"
      >
        Reset Mode
      </button>
    </div>
  )
}
