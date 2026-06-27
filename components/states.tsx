'use client'

import { Sparkles } from 'lucide-react'

export function LoadingState() {
  return (
    <div className="flex flex-col items-center justify-center gap-4 py-12">
      <div className="relative h-12 w-12">
        <div className="absolute inset-0 rounded-full border-2 border-slate-700" />
        <div className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-purple-500 border-r-blue-500" />
      </div>
      <div className="text-center">
        <h3 className="text-sm font-semibold text-white">
          AI is analyzing your issue...
        </h3>
        <p className="text-xs text-slate-400">This may take a moment</p>
      </div>
    </div>
  )
}

export function EmptyState({
  title = 'No issues yet',
  description = 'Get started by reporting your first civic issue',
}: {
  title?: string
  description?: string
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 py-12">
      <div className="rounded-full bg-slate-800/50 p-4">
        <Sparkles className="h-8 w-8 text-slate-500" />
      </div>
      <div className="text-center">
        <h3 className="text-sm font-semibold text-white">{title}</h3>
        <p className="text-xs text-slate-400">{description}</p>
      </div>
    </div>
  )
}

export function ErrorState({
  title = 'Something went wrong',
  description = 'Please try again',
}: {
  title?: string
  description?: string
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 rounded-lg border border-red-500/30 bg-red-500/10 p-6">
      <div className="text-center">
        <h3 className="text-sm font-semibold text-red-300">{title}</h3>
        <p className="text-xs text-red-200">{description}</p>
      </div>
    </div>
  )
}
