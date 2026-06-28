'use client'

import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { AppShell } from '@/components/app-shell'
import { GlassCard } from '@/components/glass-card'
import { ConfidenceRing } from '@/components/confidence-ring'
import { ErrorState, LoadingState } from '@/components/states'
import { AlertCircle, CheckCircle2, Droplets, Lightbulb, Trash2, TrendingDown, TrendingUp, Wrench } from 'lucide-react'
import { isFirebaseConfigured } from '@/lib/firebase/client'
import {
  CivicIssue,
  getHealthScoreFromIssues,
  getIssues,
  getLocalIssues,
  getMockIssues,
  seedDemoIssuesIfNeeded,
} from '@/lib/firebase/issues'
import { getStoredModePreference, markFallbackMode } from '@/lib/runtime/mode'

interface HealthMetric {
  name: string
  score: number
  trend: 'up' | 'down' | 'stable'
  change: number
  icon: React.ReactNode
  color: string
}

export default function HealthPage() {
  const [issues, setIssues] = useState<CivicIssue[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [source, setSource] = useState<'live' | 'live-demo' | 'mock' | 'fallback'>('mock')
  const [seeding, setSeeding] = useState(false)
  const [seedMessage, setSeedMessage] = useState('')

  useEffect(() => {
    let mounted = true

    async function loadHealthData() {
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
            if (loadedIssues.length >= 6) {
              dataSource = 'live'
            } else if (loadedIssues.length > 0) {
              loadedIssues = [...loadedIssues, ...getMockIssues()]
              dataSource = 'live-demo'
            } else {
              loadedIssues = getMockIssues()
              dataSource = 'mock'
            }
          } catch (firebaseError) {
            const message =
              firebaseError instanceof Error
                ? firebaseError.message
                : 'Firestore read failed'
            markFallbackMode(message, {
              service: 'firebase',
              operation: 'load health score',
            })
            loadedIssues =
              modePreference === 'live'
                ? []
                : [...getLocalIssues(), ...getMockIssues()]
            dataSource = 'fallback'
            setError(
              modePreference === 'live'
                ? `Manual Live failed: ${message}`
                : 'Firestore health data could not be loaded. Safe demo data is shown.'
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

        if (!mounted) return

        setIssues(
          loadedIssues.length > 0 || modePreference === 'live'
            ? loadedIssues
            : getMockIssues()
        )
        setSource(dataSource)
      } finally {
        if (mounted) setLoading(false)
      }
    }

    void loadHealthData()

    return () => {
      mounted = false
    }
  }, [])

  const seedDemoReports = async () => {
    if (!isFirebaseConfigured || process.env.NODE_ENV === 'production') return

    setSeeding(true)
    setSeedMessage('')
    setError('')

    try {
      const result = await seedDemoIssuesIfNeeded()
      setSeedMessage(
        result.skipped
          ? 'Demo reports already exist in Firestore.'
          : `Inserted ${result.inserted} demo reports into Firestore.`
      )
      const refreshed = await getIssues()
      setIssues(refreshed.length >= 6 ? refreshed : [...refreshed, ...getMockIssues()])
      setSource(refreshed.length >= 6 ? 'live' : 'live-demo')
    } catch (seedError) {
      const message =
        seedError instanceof Error ? seedError.message : 'Could not seed demo reports'
      setError(message)
      markFallbackMode(message, {
        service: 'firebase',
        operation: 'seed demo health reports',
      })
    } finally {
      setSeeding(false)
    }
  }

  const health = useMemo(() => getHealthScoreFromIssues(issues), [issues])

  const metrics: HealthMetric[] = [
    {
      name: 'Roads',
      score: health.roadsScore,
      trend: health.roadsScore >= 80 ? 'up' : 'down',
      change: health.roadsScore - 75,
      icon: <Wrench className="h-5 w-5" />,
      color: 'text-orange-400',
    },
    {
      name: 'Streetlights',
      score: health.streetlightsScore,
      trend: health.streetlightsScore >= 80 ? 'up' : 'stable',
      change: health.streetlightsScore - 80,
      icon: <Lightbulb className="h-5 w-5" />,
      color: 'text-yellow-400',
    },
    {
      name: 'Water',
      score: health.waterScore,
      trend: health.waterScore >= 80 ? 'up' : 'down',
      change: health.waterScore - 80,
      icon: <Droplets className="h-5 w-5" />,
      color: 'text-blue-400',
    },
    {
      name: 'Waste',
      score: health.wasteScore,
      trend: health.wasteScore >= 80 ? 'up' : 'down',
      change: health.wasteScore - 80,
      icon: <Trash2 className="h-5 w-5" />,
      color: 'text-red-400',
    },
  ]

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

  return (
    <AppShell>
      <motion.div
        variants={container}
        initial="hidden"
        animate="show"
        className="p-8 md:p-12 max-w-7xl mx-auto"
      >
        <motion.div variants={item} className="mb-12">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
            <div className="space-y-4">
              <p className="text-cyan-400 text-sm font-semibold">City Impact</p>
              <h1 className="text-6xl md:text-7xl font-bold text-white leading-tight">
                {health.overallHealthScore}<span className="text-cyan-400"> / 100</span>
              </h1>
              <h2 className="text-3xl font-bold text-white">Kolhapur Health Score</h2>
              <p className="text-lg text-slate-300">
                {source === 'live'
                  ? 'Computed from Firestore issue data.'
                  : source === 'live-demo'
                    ? 'Live Firestore data + demo seed data'
                  : source === 'fallback'
                    ? 'FALLBACK MODE - Firestore failed, safe demo data is shown.'
                    : 'MOCK MODE - not enough live Firestore data is available.'}
              </p>
            </div>

            <GlassCard className="p-8 flex flex-col items-center justify-center">
              <ConfidenceRing confidence={health.overallHealthScore} size="lg" />
              <div className="mt-6 text-center">
                <p className="text-sm text-slate-400 mb-2">Data Source</p>
                <p className="text-2xl font-bold text-green-400">
                  {source === 'live'
                    ? 'Firestore'
                    : source === 'live-demo'
                      ? 'Firestore + Demo'
                      : source === 'fallback'
                        ? 'Fallback'
                        : 'Mock'}
                </p>
              </div>
            </GlassCard>
          </div>
        </motion.div>

        {error && <ErrorState title="Health data fallback" description={error} />}
        {seedMessage && (
          <GlassCard className="mb-6 p-4">
            <p className="text-sm font-semibold text-green-300">{seedMessage}</p>
          </GlassCard>
        )}
        {process.env.NODE_ENV !== 'production' && isFirebaseConfigured && (
          <motion.div variants={item} className="mb-8">
            <button
              onClick={seedDemoReports}
              disabled={seeding}
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-300 hover:bg-slate-800/50 disabled:opacity-60"
            >
              {seeding ? 'Seeding demo reports...' : 'Seed Demo Reports'}
            </button>
          </motion.div>
        )}

        <motion.div variants={item} className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-12">
          {[
            { label: 'Total reported', value: String(health.totalReported), icon: AlertCircle },
            { label: 'Resolved count', value: String(health.resolvedCount), icon: CheckCircle2 },
            {
              label: 'Avg resolution estimate',
              value: health.averageResolutionEstimate > 0
                ? `${health.averageResolutionEstimate.toFixed(1)} days`
                : 'Not enough data',
              icon: TrendingUp,
            },
            { label: 'Critical open', value: String(health.criticalOpen), icon: AlertCircle },
          ].map((stat) => {
            const Icon = stat.icon
            return (
              <GlassCard key={stat.label} className="p-6">
                <Icon className="h-6 w-6 text-cyan-400 mb-3" />
                <p className="text-xs text-slate-400 mb-1">{stat.label}</p>
                <p className="text-2xl font-bold text-white">{stat.value}</p>
              </GlassCard>
            )
          })}
        </motion.div>

        <motion.div variants={item} className="mb-12">
          <GlassCard className="p-6 border-cyan-500/20 bg-cyan-500/10">
            <h2 className="text-lg font-bold text-white">
              Health Score Formula
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              Health Score is calculated from open issues, severity, category impact, community verification, and resolved reports.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-2 text-sm text-slate-300 md:grid-cols-2">
              <p>Base score: 100</p>
              <p>Critical unresolved issue: -15</p>
              <p>High unresolved issue: -10</p>
              <p>Medium unresolved issue: -5</p>
              <p>Resolved issue: +3</p>
              <p>Community verified resolution: +2</p>
            </div>
          </GlassCard>
        </motion.div>

        <motion.div variants={item} className="space-y-4">
          <h2 className="text-xl font-bold text-white">Infrastructure Categories</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {metrics.map((metric) => (
              <GlassCard key={metric.name} className="p-6">
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className={`${metric.color}`}>{metric.icon}</div>
                    <div className="flex items-center gap-1">
                      {metric.trend === 'up' ? (
                        <TrendingUp className="h-4 w-4 text-green-400" />
                      ) : metric.trend === 'down' ? (
                        <TrendingDown className="h-4 w-4 text-red-400" />
                      ) : (
                        <span className="text-xs text-slate-400">Stable</span>
                      )}
                      <span
                        className={`text-sm font-semibold ${
                          metric.trend === 'up'
                            ? 'text-green-400'
                            : metric.trend === 'down'
                              ? 'text-red-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {Math.abs(Math.round(metric.change))}%
                      </span>
                    </div>
                  </div>

                  <div>
                    <h3 className="font-semibold text-white mb-2">{metric.name}</h3>
                    <div className="w-full bg-slate-700/50 rounded-full h-2">
                      <div
                        className="bg-gradient-to-r from-purple-500 to-blue-500 h-2 rounded-full transition-all"
                        style={{ width: `${metric.score}%` }}
                      />
                    </div>
                    <p className="text-sm font-semibold text-white mt-2">
                      {metric.score} / 100
                    </p>
                  </div>
                </div>
              </GlassCard>
            ))}
          </div>
        </motion.div>

        <motion.div variants={item} className="space-y-4">
          <h2 className="text-xl font-bold text-white">Category Trend</h2>
          <GlassCard className="p-8">
            <div className="space-y-6">
              <div className="h-64 relative">
                <svg className="absolute inset-0 w-full h-full opacity-10">
                  <defs>
                    <pattern
                      id="grid"
                      width="40"
                      height="40"
                      patternUnits="userSpaceOnUse"
                    >
                      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="white" />
                    </pattern>
                  </defs>
                  <rect width="100%" height="100%" fill="url(#grid)" />
                </svg>

                <div className="absolute inset-0 flex items-end justify-around px-4">
                  {metrics.map((metric, index) => (
                    <div key={metric.name} className="flex flex-col items-center gap-2">
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: `${(metric.score / 100) * 200}px` }}
                        transition={{ delay: index * 0.05, duration: 0.5 }}
                        className="w-8 rounded-t bg-gradient-to-t from-purple-500 to-blue-500"
                      />
                      <span className="text-xs text-slate-400">{metric.name}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between text-sm text-slate-400">
                <span>Total: {health.totalReported}</span>
                <span>Resolved: {health.resolvedCount}</span>
                <span className="text-cyan-400 font-semibold">
                  Critical open: {health.criticalOpen}
                </span>
              </div>
            </div>
          </GlassCard>
        </motion.div>

        <motion.div variants={item} className="space-y-4">
          <h2 className="text-xl font-bold text-white">Key Insights</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              {
                title: 'Most Reported',
                content: `${health.totalReported} issues are currently included in the score calculation.`,
              },
              {
                title: 'Needs Attention',
                content: `${health.criticalOpen} critical open issues need priority review.`,
              },
              {
                title: 'Resolution Progress',
                content: `${health.resolvedCount} issues have been marked resolved.`,
              },
              {
                title: 'Data Confidence',
                content:
                  source === 'live'
                    ? 'Scores are computed from Firestore records.'
                    : source === 'live-demo'
                      ? 'Live Firestore data is combined with demo seed data because the dataset is still small.'
                    : 'Scores are labelled mock/fallback because live data is missing.',
              },
            ].map((insight) => (
              <GlassCard key={insight.title} className="p-4 bg-gradient-to-br from-slate-800/50 to-slate-900/50">
                <p className="font-semibold text-white mb-2">{insight.title}</p>
                <p className="text-sm text-slate-300">{insight.content}</p>
              </GlassCard>
            ))}
          </div>
        </motion.div>
      </motion.div>
    </AppShell>
  )
}
