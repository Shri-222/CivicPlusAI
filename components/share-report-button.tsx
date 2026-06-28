'use client'

import { useState } from 'react'
import type { MouseEvent } from 'react'
import { Share2 } from 'lucide-react'

interface ShareReportButtonProps {
  issueId: string
  className?: string
  label?: string
  copiedLabel?: string
  stopPropagation?: boolean
}

export function getIssueShareUrl(issueId: string) {
  const path = `/issue/${encodeURIComponent(issueId)}`
  if (typeof window === 'undefined') return path
  return `${window.location.origin}${path}`
}

export function ShareReportButton({
  issueId,
  className = '',
  label = 'Share Report',
  copiedLabel = 'Share link copied.',
  stopPropagation = false,
}: ShareReportButtonProps) {
  const [copied, setCopied] = useState(false)
  const [failed, setFailed] = useState(false)

  const copyLink = async (event: MouseEvent<HTMLButtonElement>) => {
    if (stopPropagation) event.stopPropagation()
    setFailed(false)

    try {
      await navigator.clipboard.writeText(getIssueShareUrl(issueId))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2200)
    } catch {
      setFailed(true)
      window.setTimeout(() => setFailed(false), 2200)
    }
  }

  return (
    <button
      type="button"
      onClick={copyLink}
      className={className}
      aria-label={label}
    >
      <Share2 className="h-4 w-4" />
      <span>{failed ? 'Copy failed' : copied ? copiedLabel : label}</span>
    </button>
  )
}
