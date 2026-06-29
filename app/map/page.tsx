'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import dynamic from 'next/dynamic'
import { useRouter, useSearchParams } from 'next/navigation'
import { AppShell } from '@/components/app-shell'
import { GlassCard } from '@/components/glass-card'
import { SeverityBadge, StatusBadge } from '@/components/badges'
import { ErrorState, LoadingState } from '@/components/states'
import { CommunityActions } from '@/components/community-actions'
import { ShareReportButton } from '@/components/share-report-button'
import { MapSkeleton } from '@/components/map/map-skeleton'
import {
  AlertCircle,
  CheckCircle2,
  Filter,
  Search,
  TrendingUp,
  Users,
} from 'lucide-react'
import { isFirebaseConfigured } from '@/lib/firebase/client'
import {
  CivicIssue,
  categoryLabels,
  getIssueImageSource,
  getIssueSupportCount,
  getIssues,
  getLocalIssues,
  getMockIssues,
} from '@/lib/firebase/issues'
import { getStoredModePreference, markFallbackMode } from '@/lib/runtime/mode'

type MapFilter = 'all' | 'critical' | 'high' | 'resolved'

const IssueMap = dynamic(
  () => import('@/components/map/issue-map').then((module) => module.IssueMap),
  {
    ssr: false,
    loading: () => <MapSkeleton heightClassName="h-full min-h-[476px]" />,
  }
)

const isApproximateIssueLocation = (issue: CivicIssue) =>
  typeof issue.location.lat !== 'number' ||
  typeof issue.location.lng !== 'number'

function MapPageContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const issueId = searchParams.get('issueId')
  const [issues, setIssues] = useState<CivicIssue[]>([])
  const [selectedIssue, setSelectedIssue] = useState<CivicIssue | null>(null)
  const [filter, setFilter] = useState<MapFilter>('all')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [source, setSource] = useState<'live' | 'mock' | 'fallback'>('mock')

  useEffect(() => {
    let mounted = true

    async function loadIssues() {
      try {
        let loadedIssues: CivicIssue[] = []
        let dataSource: typeof source = 'mock'
        const modePreference = getStoredModePreference()

        if (modePreference === 'mock') {
          loadedIssues = [...getLocalIssues(), ...getMockIssues()]
          dataSource = 'mock'
        } else if (isFirebaseConfigured) {
          try {
            loadedIssues = await getIssues()
            dataSource = loadedIssues.length > 0 ? 'live' : 'mock'
          } catch (firebaseError) {
            const message =
              firebaseError instanceof Error
                ? firebaseError.message
                : 'Firestore read failed'
            markFallbackMode(message, {
              service: 'firebase',
              operation: 'load map issues',
            })
            loadedIssues =
              modePreference === 'live'
                ? []
                : [...getLocalIssues(), ...getMockIssues()]
            dataSource = 'fallback'
            setError(
              modePreference === 'live'
                ? `Manual Live failed: ${message}`
                : 'Firestore issues could not be loaded. Safe demo data is shown.'
            )
          }
        } else if (modePreference === 'live') {
          loadedIssues = []
          dataSource = 'fallback'
          setError('Manual Live selected, but Firestore config is missing.')
        } else {
          loadedIssues = [...getLocalIssues(), ...getMockIssues()]
          dataSource = 'mock'
        }

        if (loadedIssues.length === 0 && modePreference !== 'live') {
          loadedIssues = getMockIssues()
          dataSource = 'mock'
        }

        if (!mounted) return

        setIssues(loadedIssues)
        setSource(dataSource)
        setSelectedIssue(
          loadedIssues.find((issue) => issue.id === issueId) ||
            loadedIssues[0] ||
            null
        )
      } finally {
        if (mounted) setLoading(false)
      }
    }

    void loadIssues()

    return () => {
      mounted = false
    }
  }, [issueId])

  const filteredIssues = useMemo(() => {
    return issues.filter((issue) => {
      const matchesFilter =
        filter === 'all'
          ? true
          : filter === 'resolved'
            ? issue.status === 'resolved'
            : issue.severity === filter
      const matchesSearch =
        search.trim().length === 0 ||
        issue.location.address.toLowerCase().includes(search.toLowerCase()) ||
        issue.title.toLowerCase().includes(search.toLowerCase())

      return matchesFilter && matchesSearch
    })
  }, [filter, issues, search])

  const stats = useMemo(() => {
    const active = issues.filter((issue) => issue.status !== 'resolved').length
    const resolved = issues.filter((issue) => issue.status === 'resolved').length
    const reports = issues.reduce(
      (sum, issue) => sum + Math.max(1, getIssueSupportCount(issue)),
      0
    )
    const impact = issues.reduce((sum, issue) => {
      const match = issue.estimatedImpact.match(/\d+/)
      return sum + (match ? Number(match[0]) : 0)
    }, 0)

    return { active, resolved, reports, impact }
  }, [issues])

  const updateIssueInState = (updatedIssue: CivicIssue) => {
    setIssues((current) =>
      current.map((issue) => (issue.id === updatedIssue.id ? updatedIssue : issue))
    )
    setSelectedIssue((current) =>
      current?.id === updatedIssue.id ? updatedIssue : current
    )
  }

  const container = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: { staggerChildren: 0.05 },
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

  return (
    <AppShell>
      <motion.div
        variants={container}
        initial="hidden"
        animate="show"
        className="p-8 space-y-8 max-w-7xl mx-auto"
      >
        <motion.div variants={item} className="space-y-4">
          <div>
            <h1 className="text-3xl font-bold text-white">Community Map</h1>
            <p className="text-slate-400">
              Track civic issues and resolutions across your city
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-slate-700 bg-slate-800/40 px-3 py-2 text-xs font-semibold text-slate-300">
            {source === 'live'
              ? 'Firestore live issues'
              : source === 'fallback'
                ? 'FALLBACK MODE - safe demo issues shown'
                : 'MOCK MODE - demo/local issues shown'}
          </div>
        </motion.div>

        {error && <ErrorState title="Map data fallback" description={error} />}

        <motion.div variants={item} className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[
            {
              label: 'Active Issues',
              value: String(stats.active),
              icon: AlertCircle,
              color: 'text-orange-400',
            },
            {
              label: 'Resolved',
              value: String(stats.resolved),
              icon: CheckCircle2,
              color: 'text-green-400',
            },
            {
              label: 'Community Reports',
              value: String(stats.reports),
              icon: Users,
              color: 'text-blue-400',
            },
            {
              label: 'Impact Estimate',
              value: stats.impact > 999 ? `${(stats.impact / 1000).toFixed(1)}K` : String(stats.impact),
              icon: TrendingUp,
              color: 'text-purple-400',
            },
          ].map((stat) => {
            const Icon = stat.icon
            return (
              <GlassCard key={stat.label} className="p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs text-slate-400 mb-1">{stat.label}</p>
                    <p className="text-2xl font-bold text-white">{stat.value}</p>
                  </div>
                  <Icon className={`h-5 w-5 ${stat.color}`} />
                </div>
              </GlassCard>
            )
          })}
        </motion.div>

        <motion.div variants={item} className="flex gap-4">
          <div className="flex-1 relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by location..."
              className="w-full pl-10 pr-4 py-2 rounded-lg border border-slate-700 bg-slate-800/50 text-white placeholder-slate-500 focus:border-purple-500 focus:outline-none"
            />
          </div>

          <div className="flex gap-2">
            {(['all', 'critical', 'high', 'resolved'] as const).map((filterOption) => (
              <button
                key={filterOption}
                onClick={() => setFilter(filterOption)}
                className={`px-4 py-2 rounded-lg font-semibold transition-all ${
                  filter === filterOption
                    ? 'bg-gradient-to-r from-purple-600 to-blue-600 text-white'
                    : 'border border-slate-700 text-slate-400 hover:text-white'
                }`}
              >
                {filterOption.charAt(0).toUpperCase() + filterOption.slice(1)}
              </button>
            ))}
          </div>
        </motion.div>

        <motion.div variants={item} className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <GlassCard className="p-3 h-[500px] bg-slate-900/60">
              <IssueMap
                issues={filteredIssues}
                selectedIssueId={selectedIssue?.id}
                onSelectIssue={setSelectedIssue}
              />
            </GlassCard>
          </div>

          <div className="space-y-4">
            <h3 className="font-semibold text-white inline-flex items-center gap-2">
              <Filter className="h-4 w-4" />
              Issues ({filteredIssues.length})
            </h3>

            <div className="space-y-3 max-h-[500px] overflow-y-auto">
              {filteredIssues.map((issue) => (
                <GlassCard
                  key={issue.id}
                  onClick={() => setSelectedIssue(issue)}
                  interactive
                  className={`p-4 cursor-pointer ${
                    selectedIssue?.id === issue.id
                      ? 'border-purple-500/50 bg-purple-500/20'
                      : ''
                  }`}
                >
                  <div className="flex gap-3">
                    <img
                      src={getIssueImageSource(issue)}
                      alt={issue.title}
                      className="h-16 w-16 rounded-md border border-slate-700 object-cover"
                    />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="font-semibold text-white text-sm">
                          {issue.title}
                        </h4>
                        <SeverityBadge severity={issue.severity} />
                      </div>
                      <p className="text-xs text-slate-400">{issue.location.address}</p>
                      {isApproximateIssueLocation(issue) && (
                        <p className="text-[10px] font-semibold text-yellow-300">
                          Approximate map position
                        </p>
                      )}
                      <div className="flex items-center justify-between pt-2 border-t border-slate-700">
                        <StatusBadge status={issue.status} />
                        <span className="text-xs text-slate-400">
                          {Math.max(1, getIssueSupportCount(issue))} reports
                        </span>
                      </div>
                      <CommunityActions
                        issue={issue}
                        onIssueUpdated={updateIssueInState}
                        compact
                      />
                      <ShareReportButton
                        issueId={issue.id}
                        stopPropagation
                        className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 transition-all hover:bg-slate-800/60"
                      />
                    </div>
                  </div>
                </GlassCard>
              ))}
            </div>
          </div>
        </motion.div>

        {selectedIssue && (
          <motion.div variants={item} className="space-y-4">
            <h3 className="font-semibold text-white">Issue Details</h3>
            <GlassCard className="p-6">
              <div className="grid grid-cols-1 md:grid-cols-[180px_1fr] gap-6">
                <img
                  src={getIssueImageSource(selectedIssue)}
                  alt={selectedIssue.title}
                  className="h-36 w-full object-cover rounded-lg border border-slate-700"
                />
                <div className="space-y-4">
                  <div>
                    <h2 className="text-2xl font-bold text-white mb-2">
                      {selectedIssue.title}
                    </h2>
                    <p className="text-slate-400 mb-1">{selectedIssue.location.address}</p>
                    {isApproximateIssueLocation(selectedIssue) && (
                      <p className="mb-4 text-xs font-semibold text-yellow-300">
                        Approximate location shown near Kolhapur/Pune because this report has no saved coordinates.
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div>
                      <p className="text-xs text-slate-400 mb-1">Category</p>
                      <p className="text-white font-semibold">{categoryLabels[selectedIssue.category]}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400 mb-1">Severity</p>
                      <SeverityBadge severity={selectedIssue.severity} />
                    </div>
                    <div>
                      <p className="text-xs text-slate-400 mb-1">Status</p>
                      <StatusBadge status={selectedIssue.status} />
                    </div>
                    <div>
                      <p className="text-xs text-slate-400 mb-1">Est. Impact</p>
                      <p className="text-white font-semibold">
                        {selectedIssue.estimatedImpact}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 border-t border-slate-700 pt-4 text-sm md:grid-cols-3">
                    <div>
                      <p className="text-xs text-slate-400">Confirmations</p>
                      <p className="font-semibold text-white">
                        {getIssueSupportCount(selectedIssue)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Still unresolved</p>
                      <p className="font-semibold text-white">
                        {selectedIssue.stillUnresolvedVotes}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Possibly fixed</p>
                      <p className="font-semibold text-white">
                        {selectedIssue.fixedVotes}
                      </p>
                    </div>
                  </div>

                  <CommunityActions
                    issue={selectedIssue}
                    onIssueUpdated={updateIssueInState}
                  />

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <ShareReportButton
                      issueId={selectedIssue.id}
                      className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 px-4 py-3 text-sm font-semibold text-slate-300 transition-all hover:bg-slate-800/60"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        router.push(`/issue/${encodeURIComponent(selectedIssue.id)}`)
                      }
                      className="rounded-lg bg-gradient-to-r from-violet-600 to-cyan-600 px-4 py-3 text-sm font-semibold text-white transition-all hover:shadow-lg hover:shadow-violet-500/20"
                    >
                      Open public report
                    </button>
                  </div>
                </div>
              </div>
            </GlassCard>
          </motion.div>
        )}
      </motion.div>
    </AppShell>
  )
}

export default function MapPage() {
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
      <MapPageContent />
    </Suspense>
  )
}
