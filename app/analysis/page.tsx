'use client'

import { Suspense, useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { useRouter, useSearchParams } from 'next/navigation'
import { AppShell } from '@/components/app-shell'
import { GlassCard } from '@/components/glass-card'
import { SeverityBadge, StatusBadge } from '@/components/badges'
import { ConfidenceRing } from '@/components/confidence-ring'
import { ErrorState, LoadingState } from '@/components/states'
import { ShareReportButton } from '@/components/share-report-button'
import { ArrowLeft, CheckCircle2 } from 'lucide-react'
import { isFirebaseConfigured } from '@/lib/firebase/client'
import {
  CivicIssue,
  categoryLabels,
  getIssueImageSource,
  getIssueById,
  getLocalIssueById,
  getMockIssues,
} from '@/lib/firebase/issues'
import { getStoredModePreference, markFallbackMode } from '@/lib/runtime/mode'

function getFallbackIssue(issueId: string) {
  return getLocalIssueById(issueId) || getMockIssues().find((issue) => issue.id === issueId) || null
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
  const categoryLabel = categoryLabels[issue.category].toLowerCase()

  return `${severityLabel} ${categoryLabel} issue. Recommended department: ${issue.department}. Suggested response: ${issue.urgency}. ${issue.riskSummary}`
}

function AnalysisPageContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const issueId = searchParams.get('issueId')
  const [issue, setIssue] = useState<CivicIssue | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let mounted = true

    async function loadIssue() {
      if (!issueId) {
        setError('Missing report ID. Start from the Report screen and analyze an issue.')
        setLoading(false)
        return
      }

      try {
        let loadedIssue: CivicIssue | null = null
        const modePreference = getStoredModePreference()
        let loadError = ''

        if (isFirebaseConfigured && !issueId.startsWith('local-') && !issueId.startsWith('mock-')) {
          try {
            loadedIssue = await getIssueById(issueId)
          } catch (firebaseError) {
            const message =
              firebaseError instanceof Error
                ? firebaseError.message
                : 'Firestore read failed'
            markFallbackMode(message, {
              service: 'firebase',
              operation: 'load analysis issue',
            })
            if (modePreference === 'live') {
              loadError = `Manual Live failed: ${message}`
              loadedIssue = null
            } else {
              loadedIssue = getFallbackIssue(issueId)
            }
          }
        } else if (modePreference === 'live' && !isFirebaseConfigured) {
          loadError = 'Manual Live selected, but Firestore config is missing.'
          loadedIssue = null
        } else {
          loadedIssue = getFallbackIssue(issueId)
        }

        if (!mounted) return

        if (!loadedIssue) {
          setError(loadError || 'Report not found. It may not have been saved or the issue ID is invalid.')
          setIssue(null)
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

  const container = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: { staggerChildren: 0.1 },
    },
  }

  const item = {
    hidden: { opacity: 0, y: 20 },
    show: { opacity: 1, y: 0 },
  }

  if (loading) {
    return (
      <AppShell>
        <div className="flex items-center justify-center min-h-[calc(100vh-80px)]">
          <LoadingState />
        </div>
      </AppShell>
    )
  }

  if (error || !issue || !issueId) {
    return (
      <AppShell>
        <div className="p-8 md:p-12 max-w-3xl mx-auto space-y-6">
          <ErrorState title="Analysis unavailable" description={error} />
          <button
            onClick={() => router.push('/')}
            className="px-6 py-3 rounded-lg bg-gradient-to-r from-violet-600 to-cyan-600 text-white font-semibold"
          >
            Back to Report Issue
          </button>
        </div>
      </AppShell>
    )
  }

  const imageSrc = getIssueImageSource(issue)
  const witnessFacts =
    issue.witnessReport.length > 0
      ? issue.witnessReport
      : ['AI witness report is pending for this issue.']
  const analysisNote =
    issue.analysisSource === 'cached'
      ? 'Using cached Gemini analysis'
      : issue.analysisSource === 'demo'
        ? 'Safe demo analysis - no Gemini quota used'
        : issue.fallbackReason
          ? `Fallback note: ${issue.fallbackReason}`
          : 'Analysis data is linked to this report ID.'

  return (
    <AppShell>
      <motion.div
        variants={container}
        initial="hidden"
        animate="show"
        className="p-8 md:p-12 max-w-7xl mx-auto"
      >
        <motion.div variants={item} className="mb-8">
          <button
            onClick={() => router.back()}
            className="mb-4 px-4 py-2 rounded-lg text-sm text-slate-400 hover:text-white hover:bg-slate-800/50 transition-all inline-flex items-center gap-2"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </button>
          <h1 className="text-4xl font-bold text-white mb-2">AI Analysis</h1>
          <p className="text-slate-400">Gemini detected and analyzed your civic issue</p>
        </motion.div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <motion.div variants={item} className="lg:col-span-2 space-y-6">
            <GlassCard className="overflow-hidden">
              <img
                src={imageSrc}
                alt="Issue"
                className="w-full h-96 object-cover"
              />
            </GlassCard>

            <div className="grid grid-cols-2 gap-4">
              <GlassCard className="p-6">
                <p className="text-xs text-slate-400 mb-1">Report ID</p>
                <p className="text-xl font-bold text-cyan-400">#{issue.id}</p>
              </GlassCard>
              <GlassCard className="p-6">
                <p className="text-xs text-slate-400 mb-1">Location</p>
                <p className="text-white font-semibold">{issue.location.address}</p>
              </GlassCard>
            </div>

            <GlassCard className="p-8 bg-gradient-to-br from-violet-500/10 to-cyan-500/10 border border-cyan-500/30">
              <div className="mb-6 rounded-lg border border-cyan-500/20 bg-slate-950/30 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-cyan-300">
                  AI Decision Summary
                </p>
                <p className="mt-2 text-sm leading-relaxed text-slate-200">
                  {getDecisionSummary(issue)}
                </p>
              </div>

              <h2 className="text-2xl font-bold text-white mb-6">AI Analysis Results</h2>

              <div className="grid grid-cols-2 gap-6">
                <div>
                  <p className="text-xs text-slate-400 uppercase tracking-wide mb-2">Category</p>
                  <p className="text-white font-semibold text-lg">{categoryLabels[issue.category]}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400 uppercase tracking-wide mb-2">Severity</p>
                  <SeverityBadge severity={issue.severity} />
                </div>
                <div>
                  <p className="text-xs text-slate-400 uppercase tracking-wide mb-2">Department</p>
                  <p className="text-white font-semibold">{issue.department}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400 uppercase tracking-wide mb-2">Urgency</p>
                  <p className="text-white font-semibold">{issue.urgency}</p>
                </div>
              </div>

              <div className="mt-6 pt-6 border-t border-slate-700/50">
                <p className="text-xs text-slate-400 uppercase tracking-wide mb-3">Estimated Impact</p>
                <p className="text-white font-semibold text-lg mb-2">{issue.estimatedImpact}</p>
                <p className="text-xs text-slate-300">Daily public impact estimate</p>
              </div>

              <div className="mt-6 pt-6 border-t border-slate-700/50">
                <p className="text-xs text-slate-400 uppercase tracking-wide mb-3">Risk Summary</p>
                <p className="text-slate-300 text-sm leading-relaxed">
                  {issue.riskSummary}
                </p>
              </div>
            </GlassCard>

            <GlassCard className="p-8">
              <h3 className="text-lg font-bold text-white mb-6">AI Witness Report</h3>
              <div className="space-y-3">
                {witnessFacts.map((fact, index) => (
                  <div key={`${fact}-${index}`} className="flex items-start gap-3 pb-3 border-b border-slate-700/30 last:border-0 last:pb-0">
                    <CheckCircle2 className="h-5 w-5 text-green-400 flex-shrink-0 mt-0.5" />
                    <p className="text-slate-300">{fact}</p>
                  </div>
                ))}
              </div>
            </GlassCard>
          </motion.div>

          <motion.div variants={item} className="space-y-6">
            <GlassCard className="p-8 flex flex-col items-center justify-center">
              <ConfidenceRing confidence={issue.confidence} size="lg" />
              <p className="text-xs text-slate-400 mt-4">AI Confidence</p>
            </GlassCard>

            <GlassCard className="p-6 space-y-4">
              <div>
                <p className="text-xs text-slate-400 mb-2">Current status</p>
                <StatusBadge status={issue.status} />
              </div>
              <div className="text-xs text-slate-400">
                {analysisNote}
              </div>
            </GlassCard>

            <button
              onClick={() => router.push(`/complaint?issueId=${encodeURIComponent(issue.id)}`)}
              className="w-full px-6 py-4 rounded-lg bg-gradient-to-r from-violet-600 to-cyan-600 text-white font-semibold hover:shadow-lg hover:shadow-violet-500/30 transition-all flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="h-5 w-5" />
              Generate Complaint
            </button>

            <ShareReportButton
              issueId={issue.id}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 px-6 py-3 font-medium text-slate-300 transition-all hover:bg-slate-800/50"
            />

            <GlassCard className="p-6 space-y-3">
              <button
                onClick={() => router.push(`/map?issueId=${encodeURIComponent(issue.id)}`)}
                className="w-full px-4 py-2 rounded-lg border border-slate-700 text-slate-300 text-sm font-medium hover:bg-slate-800/50 transition-all"
              >
                View Similar Reports
              </button>
              <button
                onClick={() => router.push(`/verify?issueId=${encodeURIComponent(issue.id)}`)}
                className="w-full px-4 py-2 rounded-lg border border-slate-700 text-slate-300 text-sm font-medium hover:bg-slate-800/50 transition-all"
              >
                Verify Repair
              </button>
            </GlassCard>
          </motion.div>
        </div>
      </motion.div>
    </AppShell>
  )
}

export default function AnalysisPage() {
  return (
    <Suspense
      fallback={
        <AppShell>
          <div className="flex items-center justify-center min-h-[calc(100vh-80px)]">
            <LoadingState />
          </div>
        </AppShell>
      }
    >
      <AnalysisPageContent />
    </Suspense>
  )
}
