'use client'

import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { useParams, useRouter } from 'next/navigation'
import { AppShell } from '@/components/app-shell'
import { GlassCard } from '@/components/glass-card'
import { SeverityBadge, StatusBadge } from '@/components/badges'
import { ErrorState, LoadingState } from '@/components/states'
import { CommunityActions } from '@/components/community-actions'
import { ShareReportButton } from '@/components/share-report-button'
import { MapSkeleton } from '@/components/map/map-skeleton'
import { isFirebaseConfigured } from '@/lib/firebase/client'
import {
  CivicIssue,
  applyCommunityActionToIssue,
  categoryLabels,
  getIssueById,
  getIssueImageSource,
  getIssueSupportCount,
  getLocalIssueById,
  getMockIssues,
  incrementIssueCommunityCounter,
  saveLocalIssue,
} from '@/lib/firebase/issues'
import { getStoredModePreference, markFallbackMode } from '@/lib/runtime/mode'

const IssueMap = dynamic(
  () => import('@/components/map/issue-map').then((module) => module.IssueMap),
  {
    ssr: false,
    loading: () => <MapSkeleton heightClassName="h-80" />,
  }
)

function getFallbackIssue(issueId: string) {
  return (
    getLocalIssueById(issueId) ||
    getMockIssues().find((issue) => issue.id === issueId) ||
    null
  )
}

function getDecisionSummary(issue: CivicIssue) {
  const severityLabel =
    issue.severity === 'critical'
      ? 'Critical'
      : issue.severity === 'high'
        ? 'High-priority'
        : issue.severity === 'medium'
          ? 'Medium-priority'
          : 'Low-priority'

  return `${severityLabel} ${categoryLabels[issue.category].toLowerCase()} issue. Recommended department: ${issue.department}. Suggested response: ${issue.urgency}.`
}

export default function PublicIssuePage() {
  const router = useRouter()
  const params = useParams<{ issueId: string }>()
  const issueId = params.issueId
  const [issue, setIssue] = useState<CivicIssue | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [supporting, setSupporting] = useState(false)
  const [supported, setSupported] = useState(false)
  const [supportMessage, setSupportMessage] = useState('')

  useEffect(() => {
    let mounted = true

    async function loadIssue() {
      try {
        let loadedIssue: CivicIssue | null = null
        const modePreference = getStoredModePreference()

        if (
          isFirebaseConfigured &&
          !issueId.startsWith('local-') &&
          !issueId.startsWith('mock-')
        ) {
          try {
            loadedIssue = await getIssueById(issueId)
          } catch (firebaseError) {
            const message =
              firebaseError instanceof Error
                ? firebaseError.message
                : 'Firestore read failed'
            markFallbackMode(message, {
              service: 'firebase',
              operation: 'load public issue',
            })
            loadedIssue = modePreference === 'live' ? null : getFallbackIssue(issueId)
          }
        } else if (modePreference === 'live' && !isFirebaseConfigured) {
          loadedIssue = null
        } else {
          loadedIssue = getFallbackIssue(issueId)
        }

        if (!mounted) return

        if (!loadedIssue) {
          setError('Issue not found. The report may be unavailable or the link is invalid.')
        } else {
          setIssue(loadedIssue)
        }
      } finally {
        if (mounted) setLoading(false)
      }
    }

    void loadIssue()

    return () => {
      mounted = false
    }
  }, [issueId])

  const updateIssueInState = (updatedIssue: CivicIssue) => {
    setIssue(updatedIssue)
  }

  const supportReport = async () => {
    if (!issue || supporting || supported) return

    const updatedIssue = applyCommunityActionToIssue(issue, 'confirmations')
    setSupporting(true)
    setSupported(true)
    setIssue(updatedIssue)

    try {
      const canWriteFirebase =
        isFirebaseConfigured &&
        !issue.id.startsWith('local-') &&
        !issue.id.startsWith('mock-')

      if (canWriteFirebase) {
        await incrementIssueCommunityCounter(issue.id, 'confirmations')
      } else {
        saveLocalIssue(updatedIssue)
      }
      setSupportMessage('Support recorded.')
    } catch (supportError) {
      const message =
        supportError instanceof Error
          ? supportError.message
          : 'Could not save support'
      saveLocalIssue(updatedIssue)
      markFallbackMode(message, {
        service: 'firebase',
        operation: 'support public report',
      })
      setSupportMessage('Support saved locally.')
    } finally {
      setSupporting(false)
    }
  }

  if (loading) {
    return (
      <AppShell>
        <div className="flex min-h-[calc(100vh-80px)] items-center justify-center">
          <LoadingState />
        </div>
      </AppShell>
    )
  }

  if (!issue) {
    return (
      <AppShell>
        <div className="mx-auto max-w-3xl p-8 md:p-12">
          <ErrorState title="Public report unavailable" description={error} />
        </div>
      </AppShell>
    )
  }

  const hasCoordinates =
    typeof issue.location.lat === 'number' && typeof issue.location.lng === 'number'

  return (
    <AppShell>
      <main className="mx-auto max-w-6xl space-y-8 p-8 md:p-12">
        <div className="space-y-3">
          <p className="text-sm font-semibold text-cyan-300">CivicPulse AI</p>
          <h1 className="text-4xl font-bold text-white">{issue.title}</h1>
          <p className="max-w-3xl text-slate-300">{getDecisionSummary(issue)}</p>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <GlassCard className="overflow-hidden">
              <img
                src={getIssueImageSource(issue)}
                alt={issue.title}
                className="h-80 w-full object-cover"
              />
            </GlassCard>

            <GlassCard className="p-6">
              <h2 className="text-xl font-bold text-white">Issue Details</h2>
              <div className="mt-5 grid grid-cols-1 gap-4 text-sm md:grid-cols-2">
                <div>
                  <p className="text-xs text-slate-400">Category</p>
                  <p className="font-semibold text-white">
                    {categoryLabels[issue.category]}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Severity</p>
                  <SeverityBadge severity={issue.severity} />
                </div>
                <div>
                  <p className="text-xs text-slate-400">Status</p>
                  <StatusBadge status={issue.status} />
                </div>
                <div>
                  <p className="text-xs text-slate-400">Location</p>
                  <p className="font-semibold text-white">{issue.location.address}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Reported</p>
                  <p className="font-semibold text-white">
                    {new Date(issue.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Department</p>
                  <p className="font-semibold text-white">{issue.department}</p>
                </div>
              </div>
            </GlassCard>

            <GlassCard className="p-6">
              <h2 className="text-xl font-bold text-white">AI Witness Report</h2>
              <div className="mt-4 space-y-3 text-sm text-slate-300">
                {(issue.witnessReport.length > 0
                  ? issue.witnessReport
                  : [issue.riskSummary]
                ).map((fact, index) => (
                  <p key={`${fact}-${index}`}>{fact}</p>
                ))}
              </div>
            </GlassCard>

            <GlassCard className="p-6">
              <h2 className="text-xl font-bold text-white">Complaint Summary</h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-300">
                {issue.riskSummary}
              </p>
              {issue.suggestedActions.length > 0 && (
                <div className="mt-4 space-y-2 text-sm text-slate-300">
                  {issue.suggestedActions.map((action) => (
                    <p key={action}>Suggested action: {action}</p>
                  ))}
                </div>
              )}
            </GlassCard>

            {hasCoordinates && (
              <GlassCard className="p-3">
                <IssueMap
                  issues={[issue]}
                  selectedIssueId={issue.id}
                  onSelectIssue={() => undefined}
                  heightClassName="h-80"
                />
              </GlassCard>
            )}
          </div>

          <div className="space-y-6">
            <GlassCard className="p-6">
              <h2 className="text-lg font-bold text-white">Community Counts</h2>
              <div className="mt-4 space-y-3 text-sm">
                <div className="flex justify-between border-b border-slate-700 pb-3">
                  <span className="text-slate-400">Confirmations</span>
                  <span className="font-semibold text-white">
                    {getIssueSupportCount(issue)}
                  </span>
                </div>
                <div className="flex justify-between border-b border-slate-700 pb-3">
                  <span className="text-slate-400">Still unresolved</span>
                  <span className="font-semibold text-white">
                    {issue.stillUnresolvedVotes}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Possibly fixed</span>
                  <span className="font-semibold text-white">{issue.fixedVotes}</span>
                </div>
              </div>
            </GlassCard>

            <div className="space-y-3">
              <ShareReportButton
                issueId={issue.id}
                label="Copy Share Link"
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 px-5 py-3 text-sm font-semibold text-slate-300 transition-all hover:bg-slate-800/60"
              />
              <button
                type="button"
                onClick={() => router.push(`/map?issueId=${encodeURIComponent(issue.id)}`)}
                className="w-full rounded-lg border border-slate-700 px-5 py-3 text-sm font-semibold text-slate-300 transition-all hover:bg-slate-800/60"
              >
                View on Community Map
              </button>
              <button
                type="button"
                onClick={supportReport}
                disabled={supporting || supported}
                className="w-full rounded-lg bg-gradient-to-r from-violet-600 to-cyan-600 px-5 py-3 text-sm font-semibold text-white transition-all hover:shadow-lg hover:shadow-violet-500/20 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {supporting
                  ? 'Supporting report...'
                  : supported
                    ? 'Support recorded'
                    : 'Support Report'}
              </button>
              {supportMessage && (
                <p className="text-xs font-semibold text-cyan-200">
                  {supportMessage}
                </p>
              )}
            </div>

            <GlassCard className="p-6">
              <h2 className="text-lg font-bold text-white">Community Verification</h2>
              <CommunityActions
                issue={issue}
                onIssueUpdated={updateIssueInState}
                compact
                className="mt-4"
              />
            </GlassCard>
          </div>
        </div>
      </main>
    </AppShell>
  )
}
