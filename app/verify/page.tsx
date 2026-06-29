'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import dynamic from 'next/dynamic'
import { useSearchParams } from 'next/navigation'
import { AppShell } from '@/components/app-shell'
import { GlassCard } from '@/components/glass-card'
import { StatusBadge } from '@/components/badges'
import { ConfidenceRing } from '@/components/confidence-ring'
import { ErrorState, LoadingState } from '@/components/states'
import { MapSkeleton } from '@/components/map/map-skeleton'
import { Award, CheckCircle2, Clock, Upload } from 'lucide-react'
import { isFirebaseConfigured } from '@/lib/firebase/client'
import {
  CivicIssue,
  addLocalVerification,
  addVerification,
  categoryLabels,
  civicPlaceholders,
  getIssueAfterImageSource,
  getIssueImageSource,
  getIssues,
  getLocalIssues,
  getMockIssues,
  updateIssue,
  updateLocalIssue,
} from '@/lib/firebase/issues'
import { ResolutionVerification } from '@/lib/gemini/schemas'
import {
  clearFallbackMode,
  getStoredModePreference,
  markFallbackMode,
} from '@/lib/runtime/mode'
import {
  CompressedImage,
  compressImageToDataUrl,
  getMimeTypeFromDataUrl,
} from '@/lib/images/compress-image'
import { recordGeminiUsage } from '@/lib/gemini/usage'

const IssueMap = dynamic(
  () => import('@/components/map/issue-map').then((module) => module.IssueMap),
  {
    ssr: false,
    loading: () => <MapSkeleton heightClassName="h-72 md:h-80" />,
  }
)

interface GeminiRouteResponse<T> {
  success: boolean
  data?: T
  mode: 'live' | 'mock' | 'fallback'
  modelUsed?: string
  error?: {
    type: string
    message: string
    retryAfterSeconds?: number
  }
}

function verificationNeedsReview(verification: ResolutionVerification) {
  return (
    verification.sameLocationLikely === false ||
    verification.sameIssueTypeLikely === false ||
    verification.confidence < 70 ||
    Boolean(verification.warning)
  )
}

function verificationCanResolve(verification: ResolutionVerification) {
  return (
    verification.resolved === true &&
    verification.sameLocationLikely === true &&
    verification.sameIssueTypeLikely === true &&
    verification.confidence >= 70
  )
}

function verificationStatusLabel(verification: ResolutionVerification) {
  if (verificationCanResolve(verification)) return 'Resolved'
  if (verificationNeedsReview(verification)) return 'Needs review'
  return 'Not resolved'
}

function verificationStatusClasses(verification: ResolutionVerification) {
  if (verificationCanResolve(verification)) {
    return 'border-green-500/30 bg-green-500/10 text-green-200'
  }
  if (verificationNeedsReview(verification)) {
    return 'border-amber-500/30 bg-amber-500/10 text-amber-200'
  }
  return 'border-red-500/30 bg-red-500/10 text-red-200'
}

async function imageToDataUrl(src: string) {
  if (src.startsWith('data:')) return src

  try {
    const response = await fetch(src)
    if (!response.ok) return null
    const blob = await response.blob()

    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = () => reject(new Error('Could not read image'))
      reader.readAsDataURL(blob)
    })
  } catch {
    return null
  }
}

function VerifyPageContent() {
  const searchParams = useSearchParams()
  const issueId = searchParams.get('issueId')
  const [issues, setIssues] = useState<CivicIssue[]>([])
  const [selectedIssue, setSelectedIssue] = useState<CivicIssue | null>(null)
  const [uploadedAfter, setUploadedAfter] = useState<{
    file: File
    preview: string
    compressed: CompressedImage
  } | null>(null)
  const [afterImageDataUrl, setAfterImageDataUrl] = useState('')
  const [verification, setVerification] = useState<ResolutionVerification | null>(null)
  const [loading, setLoading] = useState(true)
  const [verifying, setVerifying] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [source, setSource] = useState<'live' | 'mock' | 'fallback'>('mock')
  const [sameLocationConfirmed, setSameLocationConfirmed] = useState(false)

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
              operation: 'load verification issues',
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

        const unresolved = loadedIssues.filter((issue) => issue.status !== 'resolved')
        const selected =
          loadedIssues.find((issue) => issue.id === issueId) ||
          unresolved[0] ||
          loadedIssues[0] ||
          null

        if (!mounted) return

        setIssues(issueId ? loadedIssues : unresolved)
        setSelectedIssue(selected)
        setSource(dataSource)
      } finally {
        if (mounted) setLoading(false)
      }
    }

    void loadIssues()

    return () => {
      mounted = false
    }
  }, [issueId])

  const stats = useMemo(() => {
    const all = issueId ? issues : [...issues]
    const verified = all.filter((issue) => issue.status === 'resolved').length
    const pending = all.filter((issue) => issue.status !== 'resolved').length
    const verifiedScores = all
      .map((issue) => issue.verification?.improvementScore)
      .filter((score): score is number => typeof score === 'number')
    const improvement =
      verifiedScores.length > 0
        ? Math.round(
            verifiedScores.reduce((sum, score) => sum + score, 0) /
              verifiedScores.length
          )
        : 0

    return { verified, pending, improvement }
  }, [issueId, issues])

  const resetVerificationState = (issue: CivicIssue) => {
    setSelectedIssue(issue)
    setUploadedAfter(null)
    setAfterImageDataUrl('')
    setVerification(null)
    setSameLocationConfirmed(false)
    setError('')
  }

  const handleAfterUpload = async (file: File) => {
    setError('')

    try {
      const compressed = await compressImageToDataUrl(file)
      setUploadedAfter({
        file,
        preview: compressed.dataUrl,
        compressed,
      })
      setVerification(null)
      setAfterImageDataUrl('')
      setSameLocationConfirmed(false)
    } catch (uploadError) {
      const message =
        uploadError instanceof Error
          ? uploadError.message
          : 'Could not compress the after photo.'
      setError(message)
    }
  }

  const handleVerifyResolution = async () => {
    if (!selectedIssue || !uploadedAfter) {
      setError('Select an issue and upload an after photo first.')
      return
    }

    if (!sameLocationConfirmed) {
      setError('Confirm the after-photo is from the same location before verification.')
      return
    }

    setVerifying(true)
    setError('')

    try {
      const beforeImage = getIssueImageSource(selectedIssue)
      const beforeImageDataUrl = beforeImage.startsWith('http')
        ? undefined
        : beforeImage.startsWith('data:')
          ? beforeImage
          : await imageToDataUrl(beforeImage)
      const beforeMimeType = beforeImageDataUrl
        ? getMimeTypeFromDataUrl(beforeImageDataUrl)
        : selectedIssue.imageMimeType || 'image/jpeg'

      const modePreference = getStoredModePreference()
      if (modePreference === 'safe-demo' || modePreference === 'mock') {
        const demoResult: ResolutionVerification = {
          sameLocationLikely: true,
          sameIssueTypeLikely: true,
          resolved: true,
          confidence: 88,
          improvementScore: 82,
          analysis:
            'Safe Demo Mode verification indicates the after photo appears improved. No Gemini quota was used.',
          warning: undefined,
          mockMode: true,
          runtimeMode: 'mock',
        }
        recordGeminiUsage({
          route: '/api/ai/verify-resolution',
          countedCall: false,
          lastMode: 'mock',
          lastResult: 'demo',
        })
        setVerification(demoResult)
        setAfterImageDataUrl(uploadedAfter.compressed.dataUrl)
        await persistVerificationResult(
          demoResult,
          uploadedAfter.compressed.dataUrl,
          uploadedAfter.compressed
        )
        return
      }

      const response = await fetch('/api/ai/verify-resolution', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          beforeImageUrl: beforeImage.startsWith('http') ? beforeImage : undefined,
          beforeImageDataUrl: beforeImageDataUrl || undefined,
          beforeMimeType,
          afterImageDataUrl: uploadedAfter.compressed.dataUrl,
          afterMimeType: uploadedAfter.compressed.mimeType,
          issueLocation: `${selectedIssue.location.address} (${selectedIssue.location.lat ?? 'unknown'}, ${selectedIssue.location.lng ?? 'unknown'})`,
          modePreference,
          allowFallback: modePreference !== 'live',
        }),
      })

      const payload = (await response.json()) as GeminiRouteResponse<ResolutionVerification>
      recordGeminiUsage({
        route: '/api/ai/verify-resolution',
        countedCall:
          payload.error?.type !== 'LOCAL_GEMINI_BUDGET_EXCEEDED',
        lastModelUsed: payload.modelUsed,
        lastMode: payload.mode,
        lastResult:
          payload.error?.type === 'LOCAL_GEMINI_BUDGET_EXCEEDED'
            ? 'blocked'
            : payload.mode === 'live'
              ? 'live'
              : payload.mode === 'mock'
                ? 'demo'
                : 'fallback',
        lastError: payload.error?.message,
      })

      if (!response.ok) {
        throw new Error(payload.error?.message || 'Verification route failed')
      }

      if (!payload.success || !payload.data) {
        throw new Error(payload.error?.message || 'Gemini verification failed')
      }
      const result = payload.data
      if (payload.mode === 'fallback') {
        markFallbackMode(payload.error?.message || 'Gemini verification failed', {
          service: 'gemini',
          operation: 'verify resolution',
          retryAfterSeconds: payload.error?.retryAfterSeconds,
        })
      } else {
        clearFallbackMode()
      }

      setVerification(result)
      setAfterImageDataUrl(uploadedAfter.compressed.dataUrl)
      await persistVerificationResult(
        result,
        uploadedAfter.compressed.dataUrl,
        uploadedAfter.compressed
      )
    } catch (verifyError) {
      const message =
        verifyError instanceof Error ? verifyError.message : 'Verification failed'
      setError(message)
      recordGeminiUsage({
        route: '/api/ai/verify-resolution',
        countedCall: false,
        lastMode: 'fallback',
        lastResult: 'fallback',
        lastError: message,
      })
      markFallbackMode(message, {
        service: 'gemini',
        operation: 'verify resolution',
      })
    } finally {
      setVerifying(false)
    }
  }

  const updateSelectedIssue = (updatedIssue: CivicIssue | null) => {
    if (!updatedIssue) return

    setSelectedIssue(updatedIssue)
    setIssues((current) =>
      current.map((issue) => (issue.id === updatedIssue.id ? updatedIssue : issue))
    )
  }

  const updateSelectedIssueStatus = async (
    status: CivicIssue['status'],
    resolvedAt?: string
  ) => {
    if (!selectedIssue) return
    setSaving(true)
    setError('')

    try {
      const canWriteFirebase =
        isFirebaseConfigured &&
        !selectedIssue.id.startsWith('local-') &&
        !selectedIssue.id.startsWith('mock-')

      if (canWriteFirebase) {
        await updateIssue(selectedIssue.id, { status, resolvedAt })
        clearFallbackMode()
        updateSelectedIssue({ ...selectedIssue, status, resolvedAt })
      } else {
        updateSelectedIssue(updateLocalIssue(selectedIssue.id, { status, resolvedAt }))
      }
    } catch (saveError) {
      const message =
        saveError instanceof Error ? saveError.message : 'Could not update repair status'
      setError(message)
      markFallbackMode(message, {
        service: 'firebase',
        operation: 'update verification status',
      })
    } finally {
      setSaving(false)
    }
  }

  const persistVerificationResult = async (
    result: ResolutionVerification,
    afterDataUrl: string,
    afterImage?: CompressedImage
  ) => {
    if (!selectedIssue) return

    const createdAt = new Date().toISOString()
    const verificationPayload = {
      sameLocationLikely: result.sameLocationLikely,
      sameIssueTypeLikely: result.sameIssueTypeLikely,
      resolved: verificationCanResolve(result),
      confidence: result.confidence,
      improvementScore: result.improvementScore,
      analysis: result.analysis,
      warning: result.warning,
      verifiedAt: createdAt,
      afterImageDataUrl: afterDataUrl,
      afterImageMimeType: afterImage?.mimeType,
      afterImageSizeBytes: afterImage?.sizeBytes,
      mode: result.runtimeMode,
    }
    const nextStatus = verificationNeedsReview(result)
      ? 'needs_review'
      : selectedIssue.status
    const canWriteFirebase =
      isFirebaseConfigured &&
      !selectedIssue.id.startsWith('local-') &&
      !selectedIssue.id.startsWith('mock-')

    if (canWriteFirebase) {
      await addVerification(selectedIssue.id, verificationPayload)
      if (nextStatus === 'needs_review') {
        await updateIssue(selectedIssue.id, { status: nextStatus })
      }
      clearFallbackMode()
    } else {
      addLocalVerification(selectedIssue.id, verificationPayload)
      if (nextStatus === 'needs_review') {
        updateLocalIssue(selectedIssue.id, { status: nextStatus })
      }
    }

    updateSelectedIssue({
      ...selectedIssue,
      status: nextStatus,
      afterImageDataUrl: verificationPayload.afterImageDataUrl,
      afterImageMimeType: verificationPayload.afterImageMimeType,
      afterImageSizeBytes: verificationPayload.afterImageSizeBytes,
      verifications: selectedIssue.verifications + 1,
      verification: {
        ...verificationPayload,
        createdAt,
      },
    })
  }

  const handleConfirmResolution = async () => {
    if (!selectedIssue || !verification) return
    if (!verificationCanResolve(verification)) {
      setError('Confirm Resolution is available only when Gemini marks the repair resolved at the same location.')
      return
    }

    await updateSelectedIssueStatus('resolved', new Date().toISOString())
  }

  const handleNeedsReview = async () => {
    await updateSelectedIssueStatus('needs_review')
  }

  const handleReportIncomplete = async () => {
    if (!selectedIssue) return
    const nextStatus = selectedIssue.status === 'analyzing' ? 'verified' : 'in_progress'
    await updateSelectedIssueStatus(nextStatus)
  }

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

  const beforeImage = selectedIssue
    ? getIssueImageSource(selectedIssue)
    : civicPlaceholders.pothole
  const storedVerification = selectedIssue?.verification || null
  const activeVerification = verification || storedVerification
  const showingCachedVerification = !verification && Boolean(storedVerification)
  const activeAfterImage =
    afterImageDataUrl ||
    uploadedAfter?.preview ||
    (selectedIssue ? getIssueAfterImageSource(selectedIssue) : civicPlaceholders.repaired)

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
            <h1 className="text-3xl font-bold text-white">
              Resolution Verification
            </h1>
            <p className="text-slate-400">
              Upload after photos to verify repairs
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

        {error && <ErrorState title="Verification issue" description={error} />}

        <motion.div variants={item} className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              label: 'Verified Resolutions',
              value: stats.verified,
              icon: CheckCircle2,
              color: 'text-green-400',
            },
            {
              label: 'Pending Verification',
              value: stats.pending,
              icon: Clock,
              color: 'text-yellow-400',
            },
            {
              label: 'Avg Improvement',
              value: stats.improvement ? `${stats.improvement}%` : 'Pending',
              icon: Award,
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

        <motion.div
          variants={item}
          className="grid grid-cols-1 lg:grid-cols-3 gap-6"
        >
          <div className="space-y-4">
            <h3 className="font-semibold text-white">Issues</h3>
            <div className="space-y-3 max-h-96 overflow-y-auto">
              {issues.map((issue) => (
                <GlassCard
                  key={issue.id}
                  onClick={() => resetVerificationState(issue)}
                  interactive
                  className={`p-4 cursor-pointer ${
                    selectedIssue?.id === issue.id
                      ? 'border-purple-500/50 bg-purple-500/20'
                      : ''
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="font-semibold text-white text-sm">
                        {issue.title}
                      </h4>
                      <StatusBadge status={issue.status} />
                    </div>
                    <p className="text-xs text-slate-400">{issue.location.address}</p>
                    <p className="text-xs text-slate-500">
                      {categoryLabels[issue.category]}
                    </p>
                  </div>
                </GlassCard>
              ))}
            </div>
          </div>

          {selectedIssue && (
            <div className="lg:col-span-2 space-y-6">
              <div className="space-y-4">
                <h3 className="font-semibold text-white">
                  {selectedIssue.title}
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-lg border border-slate-700 bg-slate-800/30 p-4 text-sm">
                  <div>
                    <p className="text-xs text-slate-400">Category</p>
                    <p className="font-semibold text-white">
                      {categoryLabels[selectedIssue.category]}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">Reported address</p>
                    <p className="font-semibold text-white">
                      {selectedIssue.location.address}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">Coordinates</p>
                    {typeof selectedIssue.location.lat === 'number' &&
                    typeof selectedIssue.location.lng === 'number' ? (
                      <p className="font-semibold text-white">
                        {selectedIssue.location.lat.toFixed(5)},{' '}
                        {selectedIssue.location.lng.toFixed(5)}
                      </p>
                    ) : (
                      <p className="font-semibold text-yellow-300">
                        Exact location unavailable
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <GlassCard className="p-4">
                    <div className="space-y-3">
                      <p className="text-xs text-slate-400 font-semibold">
                        BEFORE
                      </p>
                      <div className="w-full aspect-video bg-slate-800/50 rounded-lg overflow-hidden flex items-center justify-center">
                        <img
                          src={beforeImage}
                          alt="Original issue"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <p className="text-xs text-slate-400">
                        Reported {new Date(selectedIssue.createdAt).toLocaleDateString()}
                      </p>
                      <p className="text-xs text-slate-400">
                        Location: {selectedIssue.location.address}
                      </p>
                      {typeof selectedIssue.location.lat === 'number' &&
                        typeof selectedIssue.location.lng === 'number' && (
                          <p className="text-[10px] text-slate-500">
                            {selectedIssue.location.lat.toFixed(5)}, {selectedIssue.location.lng.toFixed(5)}
                          </p>
                        )}
                    </div>
                  </GlassCard>

                  <GlassCard className="p-4">
                    <div className="space-y-3">
                      <p className="text-xs text-slate-400 font-semibold">
                        AFTER
                      </p>
                      <div className="w-full aspect-video bg-slate-800/50 rounded-lg overflow-hidden flex items-center justify-center">
                        {uploadedAfter || storedVerification ? (
                          <img
                            src={activeAfterImage}
                            alt="After repair"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="text-center text-sm text-slate-400 p-6">
                            Upload an after photo to run Gemini verification.
                          </div>
                        )}
                      </div>
                      <p className="text-xs text-slate-400">
                        {uploadedAfter ? 'After photo ready' : 'Awaiting after photo'}
                      </p>
                    </div>
                  </GlassCard>
                </div>

                <GlassCard className="p-3">
                  {typeof selectedIssue.location.lat === 'number' &&
                  typeof selectedIssue.location.lng === 'number' ? (
                    <IssueMap
                      issues={[selectedIssue]}
                      selectedIssueId={selectedIssue.id}
                      onSelectIssue={() => undefined}
                      heightClassName="h-72 md:h-80"
                    />
                  ) : (
                    <div className="space-y-3">
                      <IssueMap
                        issues={[selectedIssue]}
                        selectedIssueId={selectedIssue.id}
                        onSelectIssue={() => undefined}
                        heightClassName="h-72 md:h-80"
                      />
                      <p className="text-xs font-semibold text-yellow-300">
                        Exact location unavailable. The map uses an approximate city fallback only for display.
                      </p>
                    </div>
                  )}
                </GlassCard>
              </div>

              <GlassCard
                className="p-8 border-2 border-dashed border-purple-500/50 cursor-pointer hover:bg-purple-500/5 transition-all"
                onClick={() => document.getElementById('afterUpload')?.click()}
              >
                <input
                  id="afterUpload"
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    if (file) handleAfterUpload(file)
                  }}
                />

                <div className="flex flex-col items-center justify-center gap-3">
                  <Upload className="h-8 w-8 text-purple-400" />
                  <div className="text-center">
                    <p className="font-semibold text-white">
                      Upload After Photo
                    </p>
                    <p className="text-sm text-slate-400">
                      Drag and drop or click to select
                    </p>
                  </div>
                </div>
              </GlassCard>

              {uploadedAfter && !verification && (
                <label className="flex items-start gap-3 rounded-lg border border-slate-700 bg-slate-800/40 p-4 text-sm text-slate-300">
                  <input
                    type="checkbox"
                    checked={sameLocationConfirmed}
                    onChange={(event) => setSameLocationConfirmed(event.target.checked)}
                    className="mt-1"
                  />
                  <span>
                    I confirm this after-photo is from the same location.
                  </span>
                </label>
              )}

              {uploadedAfter && !verification && (
                <button
                  onClick={handleVerifyResolution}
                  disabled={verifying || !sameLocationConfirmed}
                  className="w-full px-6 py-3 rounded-lg bg-gradient-to-r from-purple-600 to-blue-600 text-white font-semibold hover:shadow-lg hover:shadow-purple-500/50 transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {verifying
                    ? 'Verifying with Gemini...'
                    : storedVerification
                      ? 'Run New Verification'
                      : 'Verify with Gemini'}
                </button>
              )}

              {!uploadedAfter && !verification && (
                <button
                  disabled
                  className="w-full px-6 py-3 rounded-lg bg-slate-800/60 text-slate-500 font-semibold flex items-center justify-center gap-2 cursor-not-allowed"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Upload an after-photo to verify
                </button>
              )}

              {uploadedAfter && !sameLocationConfirmed && !verification && (
                <p className="text-xs font-semibold text-yellow-300">
                  Confirm the after-photo location to enable Gemini verification.
                </p>
              )}

              {activeVerification && (
                <GlassCard className={`p-6 ${verificationStatusClasses(activeVerification)}`}>
                  <div className="space-y-4">
                    <div className="flex items-start gap-3">
                      <CheckCircle2 className="h-6 w-6 text-cyan-400 flex-shrink-0" />
                      <div>
                        <h3 className="font-semibold text-cyan-300 mb-1">
                          {showingCachedVerification
                            ? 'Cached Gemini Verification Result'
                            : 'Gemini Verification Result'}
                        </h3>
                        <p className="text-sm text-cyan-100">
                          {showingCachedVerification
                            ? 'Showing the saved verification. Upload a new after-photo and click Run New Verification to call Gemini again.'
                            : 'New verification result saved for this issue.'}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 rounded-lg border border-cyan-500/20 bg-slate-950/30 p-4 text-sm md:grid-cols-3">
                      <div>
                        <p className="text-xs text-slate-400">Same location likely</p>
                        <p className="font-semibold text-white">
                          {activeVerification.sameLocationLikely === false ? 'No' : 'Yes'}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-400">Same issue type likely</p>
                        <p className="font-semibold text-white">
                          {activeVerification.sameIssueTypeLikely === false ? 'No' : 'Yes'}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-400">Repair detected</p>
                        <p className="font-semibold text-white">
                          {activeVerification.resolved ? 'Yes' : 'No'}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-400">Confidence</p>
                        <p className="font-semibold text-white">
                          {activeVerification.confidence}%
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-400">Improvement score</p>
                        <p className="font-semibold text-white">
                          {activeVerification.improvementScore}%
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-400">Final decision</p>
                        <p className="font-semibold text-white">
                          {verificationStatusLabel(activeVerification)}
                        </p>
                      </div>
                    </div>

                    {activeVerification.confidence < 70 && (
                      <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm font-semibold text-amber-200">
                        Low confidence - manual review recommended.
                      </p>
                    )}

                    {(activeVerification.sameLocationLikely === false ||
                      activeVerification.sameIssueTypeLikely === false ||
                      activeVerification.warning) && (
                      <ErrorState
                        title="Needs manual review"
                        description={
                          activeVerification.warning ||
                          'Gemini thinks the after-photo may be unrelated, so this issue will not be marked resolved automatically.'
                        }
                      />
                    )}

                    <div className="grid grid-cols-2 gap-4 pt-4 border-t border-cyan-500/20">
                      <div>
                        <p className="text-xs text-slate-400 mb-2">
                          Confidence
                        </p>
                        <ConfidenceRing
                          confidence={activeVerification.confidence}
                          size="sm"
                        />
                      </div>
                      <div>
                        <p className="text-xs text-slate-400 mb-2">
                          Improvement Score
                        </p>
                        <ConfidenceRing
                          confidence={activeVerification.improvementScore}
                          size="sm"
                        />
                      </div>
                    </div>

                    <p className="text-sm text-slate-300 leading-relaxed">
                      {activeVerification.analysis}
                    </p>

                    {verification && (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        {verification.sameLocationLikely !== false ? (
                          <>
                            <button
                              onClick={handleConfirmResolution}
                              disabled={saving || !verificationCanResolve(verification)}
                              className="px-5 py-3 rounded-lg bg-gradient-to-r from-green-600 to-emerald-600 text-white font-semibold disabled:opacity-60"
                            >
                              Confirm Resolution
                            </button>
                            <button
                              onClick={handleNeedsReview}
                              disabled={saving}
                              className="px-5 py-3 rounded-lg border border-amber-500/40 text-amber-200 font-semibold hover:bg-amber-500/10 disabled:opacity-60"
                            >
                              Mark Needs Review
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={handleNeedsReview}
                            disabled={saving}
                            className="md:col-span-3 px-5 py-3 rounded-lg border border-amber-500/40 text-amber-200 font-semibold hover:bg-amber-500/10 disabled:opacity-60"
                          >
                            Mark Needs Review
                          </button>
                        )}
                        <button
                          onClick={handleReportIncomplete}
                          disabled={saving || verification.sameLocationLikely === false}
                          className="px-5 py-3 rounded-lg border border-slate-700 text-slate-300 font-semibold hover:bg-slate-800/50 disabled:opacity-60"
                        >
                          Report Incomplete
                        </button>
                      </div>
                    )}
                  </div>
                </GlassCard>
              )}

              <GlassCard className="p-6">
                <h3 className="font-semibold text-white mb-4">Details</h3>
                <div className="space-y-3 text-sm">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Issue ID</span>
                    <span className="text-white font-semibold">{selectedIssue.id}</span>
                  </div>
                  <div className="flex justify-between border-t border-slate-700 pt-3">
                    <span className="text-slate-400">Title</span>
                    <span className="text-white font-semibold">
                      {selectedIssue.title}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-slate-700 pt-3">
                    <span className="text-slate-400">Status</span>
                    <StatusBadge status={selectedIssue.status} />
                  </div>
                </div>
              </GlassCard>
            </div>
          )}
        </motion.div>
      </motion.div>
    </AppShell>
  )
}

export default function VerifyPage() {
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
      <VerifyPageContent />
    </Suspense>
  )
}
