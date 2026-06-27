'use client'

import { ReactNode } from 'react'

interface GlassCardProps {
  children: ReactNode
  className?: string
  onClick?: () => void
  interactive?: boolean
}

export function GlassCard({
  children,
  className = '',
  onClick,
  interactive = false,
}: GlassCardProps) {
  return (
    <div
      onClick={onClick}
      className={`rounded-2xl border border-slate-700/50 bg-slate-800/40 backdrop-blur-xl shadow-2xl ${
        interactive
          ? 'cursor-pointer transition-all hover:border-purple-500/50 hover:bg-slate-800/60 hover:shadow-purple-500/10'
          : ''
      } ${className}`}
    >
      {children}
    </div>
  )
}
