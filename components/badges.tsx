'use client'

import { Sparkles } from 'lucide-react'

export function GeminiBadge() {
  return (
    <div className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-purple-500/20 to-blue-500/20 border border-purple-500/50 px-3 py-1">
      <Sparkles className="h-3 w-3 text-purple-400" />
      <span className="text-xs font-semibold text-purple-300">Gemini 2.5 Powered</span>
    </div>
  )
}

interface SeverityBadgeProps {
  severity: 'low' | 'medium' | 'high' | 'critical'
}

export function SeverityBadge({ severity }: SeverityBadgeProps) {
  const colors = {
    low: 'bg-green-500/20 text-green-300 border-green-500/30',
    medium: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/30',
    high: 'bg-orange-500/20 text-orange-300 border-orange-500/30',
    critical: 'bg-red-500/20 text-red-300 border-red-500/30',
  }

  const labels = {
    low: 'Low Priority',
    medium: 'Medium Priority',
    high: 'High Priority',
    critical: 'Critical',
  }

  return (
    <div
      className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${colors[severity]}`}
    >
      {labels[severity]}
    </div>
  )
}

interface StatusBadgeProps {
  status:
    | 'reported'
    | 'analyzing'
    | 'verified'
    | 'in_progress'
    | 'resolved'
    | 'needs_review'
    | 'rejected'
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const colors = {
    reported: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
    analyzing: 'bg-purple-500/20 text-purple-300 border-purple-500/30',
    verified: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
    in_progress: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/30',
    resolved: 'bg-green-500/20 text-green-300 border-green-500/30',
    needs_review: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    rejected: 'bg-red-500/20 text-red-300 border-red-500/30',
  }

  const labels = {
    reported: 'Reported',
    analyzing: 'Analyzing',
    verified: 'Verified',
    in_progress: 'In Progress',
    resolved: 'Resolved',
    needs_review: 'Needs Review',
    rejected: 'Needs Review',
  }

  return (
    <div
      className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${colors[status]}`}
    >
      {labels[status]}
    </div>
  )
}
