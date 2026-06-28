'use client'

import { useState } from 'react'
import type { MouseEvent } from 'react'
import { AlertCircle, CheckCircle2, Wrench } from 'lucide-react'
import { isFirebaseConfigured } from '@/lib/firebase/client'
import {
  CivicIssue,
  CommunityAction,
  applyCommunityActionToIssue,
  getIssueSupportCount,
  incrementIssueCommunityCounter,
  saveLocalIssue,
} from '@/lib/firebase/issues'
import { markFallbackMode } from '@/lib/runtime/mode'

interface CommunityActionsProps {
  issue: CivicIssue
  onIssueUpdated?: (issue: CivicIssue) => void
  compact?: boolean
  className?: string
}

const actionConfig: Array<{
  key: CommunityAction
  label: string
  getCount: (issue: CivicIssue) => number
  icon: typeof CheckCircle2
}> = [
  {
    key: 'confirmations',
    label: 'I confirm this issue',
    getCount: getIssueSupportCount,
    icon: CheckCircle2,
  },
  {
    key: 'stillUnresolvedVotes',
    label: 'Still unresolved',
    getCount: (issue) => issue.stillUnresolvedVotes,
    icon: AlertCircle,
  },
  {
    key: 'fixedVotes',
    label: 'Already fixed',
    getCount: (issue) => issue.fixedVotes,
    icon: Wrench,
  },
]

export function CommunityActions({
  issue,
  onIssueUpdated,
  compact = false,
  className = '',
}: CommunityActionsProps) {
  const [pendingAction, setPendingAction] = useState<CommunityAction | null>(null)
  const [clickedActions, setClickedActions] = useState<CommunityAction[]>([])
  const [message, setMessage] = useState('')

  const applyAction = async (
    action: CommunityAction,
    event: MouseEvent<HTMLButtonElement>
  ) => {
    event.stopPropagation()
    if (pendingAction || clickedActions.includes(action)) return

    const updatedIssue = applyCommunityActionToIssue(issue, action)
    setPendingAction(action)
    setClickedActions((current) => [...current, action])
    onIssueUpdated?.(updatedIssue)

    try {
      const canWriteFirebase =
        isFirebaseConfigured &&
        !issue.id.startsWith('local-') &&
        !issue.id.startsWith('mock-')

      if (canWriteFirebase) {
        await incrementIssueCommunityCounter(issue.id, action)
      } else {
        saveLocalIssue(updatedIssue)
      }

      setMessage(
        action === 'fixedVotes'
          ? 'Community marked this as possibly fixed. Needs verification.'
          : 'Community count updated.'
      )
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Could not update community counter'
      saveLocalIssue(updatedIssue)
      markFallbackMode(errorMessage, {
        service: 'firebase',
        operation: 'community verification',
      })
      setMessage('Saved locally because Firestore update failed.')
    } finally {
      setPendingAction(null)
      window.setTimeout(() => setMessage(''), 3200)
    }
  }

  return (
    <div className={`space-y-2 ${className}`}>
      <div className={compact ? 'grid gap-2' : 'grid grid-cols-1 md:grid-cols-3 gap-2'}>
        {actionConfig.map((action) => {
          const Icon = action.icon
          const disabled = Boolean(pendingAction) || clickedActions.includes(action.key)
          return (
            <button
              key={action.key}
              type="button"
              onClick={(event) => applyAction(action.key, event)}
              disabled={disabled}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 transition-all hover:bg-slate-800/60 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Icon className="h-4 w-4" />
              <span className="min-w-0 truncate">{action.label}</span>
              <span className="rounded-full bg-slate-700/70 px-2 py-0.5 text-[10px] text-slate-200">
                {action.getCount(issue)}
              </span>
            </button>
          )
        })}
      </div>
      {message && (
        <p className="text-xs font-semibold text-cyan-200">{message}</p>
      )}
    </div>
  )
}
