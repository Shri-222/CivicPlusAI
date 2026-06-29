'use client'

import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { AppShell } from '@/components/app-shell'
import { GlassCard } from '@/components/glass-card'
import { UploadBox } from '@/components/upload-box'
import { ErrorState } from '@/components/states'
import { StatusBadge } from '@/components/badges'
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  LocateFixed,
  MapPin,
  Pencil,
} from 'lucide-react'
import { isFirebaseConfigured } from '@/lib/firebase/client'
import {
  CivicIssue,
  CivicIssueInput,
  IssueCategory,
  IssueLocation,
  applyCommunityActionToIssue,
  categoryLabels,
  createIssue,
  createLocalIssue,
  getCategoryFromLabel,
  getDepartmentForCategory,
  getIssueSupportCount,
  getIssueTitle,
  getIssues,
  getLocalIssues,
  getMockIssues,
  incrementIssueCommunityCounter,
  saveLocalIssue,
  updateIssue,
  updateLocalIssue,
} from '@/lib/firebase/issues'
import { calculateDistanceMeters } from '@/lib/geo/distance'
import {
  RuntimeStatus,
  clearFallbackMode,
  getStoredModePreference,
  markFallbackMode,
} from '@/lib/runtime/mode'
import { AIAnalysis } from '@/lib/gemini/schemas'
import {
  CompressedImage,
  compressImageToDataUrl,
} from '@/lib/images/compress-image'
import {
  createGeminiAnalysisCacheKey,
  getCachedGeminiAnalysis,
  setCachedGeminiAnalysis,
} from '@/lib/gemini/cache'
import { recordGeminiUsage } from '@/lib/gemini/usage'
import { MapSkeleton } from '@/components/map/map-skeleton'

const LocationPicker = dynamic(
  () =>
    import('@/components/map/location-picker').then(
      (module) => module.LocationPicker
    ),
  {
    ssr: false,
    loading: () => <MapSkeleton heightClassName="h-72" />,
  }
)

const categoryOptions = [
  'Pothole',
  'Streetlight',
  'Water Leak',
  'Garbage',
  'Infrastructure',
  'Traffic',
]

interface DuplicateCandidate {
  issue: CivicIssue
  distanceMeters: number
  kind: 'duplicate' | 'possible'
}

const relatedCategories: Record<IssueCategory, IssueCategory[]> = {
  pothole: ['traffic', 'infrastructure'],
  streetlight: ['infrastructure'],
  water: ['infrastructure'],
  waste: ['other'],
  infrastructure: ['pothole', 'streetlight', 'water', 'traffic', 'other'],
  traffic: ['pothole', 'infrastructure'],
  other: ['waste', 'infrastructure'],
}

function isUnresolvedIssue(issue: CivicIssue) {
  return issue.status !== 'resolved' && issue.status !== 'rejected'
}

function categoriesAreRelated(
  firstCategory: IssueCategory,
  secondCategory: IssueCategory
) {
  return (
    firstCategory === secondCategory ||
    relatedCategories[firstCategory].includes(secondCategory)
  )
}

function findDuplicateCandidate(
  issues: CivicIssue[],
  selectedCategory: IssueCategory,
  selectedLocation: IssueLocation
): DuplicateCandidate | null {
  if (
    typeof selectedLocation.lat !== 'number' ||
    typeof selectedLocation.lng !== 'number'
  ) {
    return null
  }

  const candidates = issues
    .filter((issue) => {
      return (
        isUnresolvedIssue(issue) &&
        typeof issue.location.lat === 'number' &&
        typeof issue.location.lng === 'number'
      )
    })
    .map((issue) => {
      const distanceMeters = calculateDistanceMeters(
        selectedLocation.lat as number,
        selectedLocation.lng as number,
        issue.location.lat as number,
        issue.location.lng as number
      )
      const sameCategory = issue.category === selectedCategory
      const relatedCategory = categoriesAreRelated(selectedCategory, issue.category)

      if (sameCategory && distanceMeters < 150) {
        return { issue, distanceMeters, kind: 'duplicate' as const }
      }

      if (relatedCategory && distanceMeters < 300) {
        return { issue, distanceMeters, kind: 'possible' as const }
      }

      return null
    })
    .filter((candidate): candidate is DuplicateCandidate => Boolean(candidate))
    .sort((first, second) => {
      if (first.kind !== second.kind) {
        return first.kind === 'duplicate' ? -1 : 1
      }
      return first.distanceMeters - second.distanceMeters
    })

  return candidates[0] || null
}

const analysisSteps = [
  'Compressing evidence image',
  'Preparing civic evidence',
  'Sending to Gemini',
  'Reading AI response',
  'Saving report',
]

function fallbackAnalysis(
  category: IssueCategory,
  description: string,
  reason: string,
  mode: 'mock' | 'fallback' = 'fallback'
): AIAnalysis {
  return {
    category,
    severity: category === 'streetlight' || category === 'waste' ? 'medium' : 'high',
    confidence: 65,
    department: getDepartmentForCategory(category),
    urgency: 'Municipal review required',
    estimatedImpact: 'Impact pending field verification',
    riskSummary:
      description || 'The submitted issue needs municipal review. AI fallback data is being used.',
    witnessReport: [
      'Issue image was received',
      'Citizen category and description were preserved',
      mode === 'mock'
        ? 'Manual or automatic mock analysis was used'
        : 'Fallback analysis was used because live processing failed',
    ],
    suggestedActions: ['Inspect the reported location', 'Update repair status'],
    mockMode: mode === 'mock',
    fallbackMode: mode === 'fallback',
    runtimeMode: mode,
    errorMessage: reason,
  }
}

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

async function getRuntimeStatus(): Promise<RuntimeStatus | null> {
  try {
    const response = await fetch('/api/runtime/mode', {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-store',
      },
    })
    if (!response.ok) return null
    return (await response.json()) as RuntimeStatus
  } catch {
    return null
  }
}

export default function Home() {
  const router = useRouter()
  const [uploadedImage, setUploadedImage] = useState<{
    file: File
    preview: string
    compressed: CompressedImage
  } | null>(null)
  const [category, setCategory] = useState<IssueCategory>('pothole')
  const [description, setDescription] = useState('')
  const [location, setLocation] = useState<IssueLocation>({
    lat: null,
    lng: null,
    address: '',
    source: 'unknown',
  })
  const [manualAddress, setManualAddress] = useState('')
  const [locationMessage, setLocationMessage] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isCompressingImage, setIsCompressingImage] = useState(false)
  const [progressIndex, setProgressIndex] = useState<number | null>(null)
  const [analysisStartedAt, setAnalysisStartedAt] = useState<number | null>(null)
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [usingCachedAnalysis, setUsingCachedAnalysis] = useState(false)
  const [showMapPicker, setShowMapPicker] = useState(false)
  const [checkingDuplicates, setCheckingDuplicates] = useState(false)
  const [duplicateCandidate, setDuplicateCandidate] =
    useState<DuplicateCandidate | null>(null)
  const [supportingDuplicate, setSupportingDuplicate] = useState(false)

  const selectedCategoryLabel = categoryLabels[category]

  const clearDuplicateWarning = () => {
    setDuplicateCandidate(null)
  }

  const requestCurrentLocation = () => {
    setError('')

    if (!navigator.geolocation) {
      setLocationMessage('Browser geolocation is unavailable. Enter location manually.')
      return
    }

    setLocationMessage('Requesting browser location permission...')
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude
        const lng = position.coords.longitude
        const address = `Current location (${lat.toFixed(5)}, ${lng.toFixed(5)})`
        setLocation({ lat, lng, address, source: 'browser' })
        setManualAddress(address)
        setLocationMessage('Current location captured. You can change it if needed.')
        clearDuplicateWarning()
      },
      (geoError) => {
        const denied =
          geoError.code === geoError.PERMISSION_DENIED
            ? 'Location permission denied.'
            : 'Could not read browser location.'
        setLocationMessage(`${denied} Enter location manually to continue.`)
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    )
  }

  useEffect(() => {
    if (!analysisStartedAt) {
      setElapsedSeconds(0)
      return
    }

    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - analysisStartedAt) / 1000))
    }, 1000)

    return () => window.clearInterval(timer)
  }, [analysisStartedAt])

  const handleImageUpload = async (file: File) => {
    setError('')
    setIsCompressingImage(true)

    try {
      const compressed = await compressImageToDataUrl(file)
      setUploadedImage({
        file,
        preview: compressed.dataUrl,
        compressed,
      })
      clearDuplicateWarning()
      requestCurrentLocation()
    } catch (compressError) {
      const message =
        compressError instanceof Error
          ? compressError.message
          : 'Could not compress the uploaded image.'
      setError(message)
      setUploadedImage(null)
    } finally {
      setIsCompressingImage(false)
    }
  }

  const buildIssueInput = (
    image: CompressedImage,
    mode: CivicIssueInput['mode'],
    analysisCacheKey?: string
  ) => {
    const address = manualAddress.trim() || location.address.trim()
    const issueLocation: IssueLocation = {
      lat: location.lat,
      lng: location.lng,
      address: address || 'Location not provided',
      source:
        location.source === 'map'
          ? 'map'
          : manualAddress.trim()
            ? 'manual'
            : location.source,
    }

    return {
      title: getIssueTitle(category, issueLocation.address),
      description: description.trim() || 'No additional details provided.',
      category,
      severity: 'medium',
      status: 'analyzing',
      department: getDepartmentForCategory(category),
      urgency: 'Pending Gemini analysis',
      confidence: 0,
      estimatedImpact: 'Pending Gemini analysis',
      riskSummary: 'Gemini analysis is pending.',
      witnessReport: [],
      suggestedActions: [],
      location: issueLocation,
      imageDataUrl: image.dataUrl,
      imageMimeType: image.mimeType,
      imageSizeBytes: image.sizeBytes,
      analysisCacheKey,
      upvotes: 0,
      confirmations: 0,
      stillUnresolvedVotes: 0,
      fixedVotes: 0,
      verifications: 0,
      mode,
    } satisfies CivicIssueInput
  }

  const loadIssuesForDuplicateCheck = async () => {
    const modePreference = getStoredModePreference()

    if (modePreference === 'mock' || modePreference === 'safe-demo') {
      return [...getLocalIssues(), ...getMockIssues()]
    }

    if (isFirebaseConfigured) {
      try {
        return await getIssues()
      } catch {
        return [...getLocalIssues(), ...getMockIssues()]
      }
    }

    return [...getLocalIssues(), ...getMockIssues()]
  }

  const checkForDuplicateReport = async () => {
    const issues = await loadIssuesForDuplicateCheck()
    return findDuplicateCandidate(issues, category, location)
  }

  const applyAnalysis = async (
    issueId: string,
    analysis: AIAnalysis,
    firebaseIssue: boolean,
    analysisSource?: CivicIssueInput['analysisSource']
  ) => {
    const updates: Partial<CivicIssueInput> = {
      category: analysis.category,
      severity: analysis.severity,
      status: 'verified',
      department: analysis.department,
      urgency: analysis.urgency,
      confidence: analysis.confidence,
      estimatedImpact: analysis.estimatedImpact,
      riskSummary: analysis.riskSummary,
      witnessReport: analysis.witnessReport,
      suggestedActions: analysis.suggestedActions,
      mode: analysis.runtimeMode || (analysis.mockMode ? 'mock' : 'live'),
      fallbackReason: analysis.errorMessage,
      analysisSource:
        analysisSource ||
        (analysis.fallbackMode ? 'fallback' : analysis.mockMode ? 'demo' : 'live'),
    }

    if (analysis.fallbackMode) {
      markFallbackMode(analysis.errorMessage || 'Gemini analysis failed', {
        service: 'gemini',
        operation: 'analyze issue',
      })
    } else if (firebaseIssue) {
      clearFallbackMode()
    }

    if (firebaseIssue) {
      await updateIssue(issueId, updates)
    } else {
      updateLocalIssue(issueId, updates)
    }
  }

  const handleAnalyze = async (options?: { skipDuplicateCheck?: boolean }) => {
    if (!uploadedImage) {
      setError('Upload an issue image before analysis.')
      return
    }

    const address = manualAddress.trim() || location.address.trim()
    if (!address) {
      setError('Use current location or enter a manual location.')
      return
    }

    if (!options?.skipDuplicateCheck) {
      setCheckingDuplicates(true)
      setError('')

      try {
        const duplicate = await checkForDuplicateReport()
        if (duplicate) {
          setDuplicateCandidate(duplicate)
          return
        }
      } catch {
        setDuplicateCandidate(null)
      } finally {
        setCheckingDuplicates(false)
      }
    }

    clearDuplicateWarning()
    setIsSubmitting(true)
    setProgressIndex(0)
    setAnalysisStartedAt(Date.now())
    setError('')
    setUsingCachedAnalysis(false)

    let issueId = ''
    let firebaseIssue = false
    const compressedImage = uploadedImage.compressed

    try {
      const modePreference = getStoredModePreference()
      const runtimeStatus = await getRuntimeStatus()
      const safeDemo = modePreference === 'safe-demo' || modePreference === 'mock'
      const manualLive = modePreference === 'live'
      const autoLive = runtimeStatus?.mode === 'live'
      const shouldUseLive = manualLive || (!safeDemo && autoLive)
      const cacheKey = createGeminiAnalysisCacheKey({
        imageDataUrl: compressedImage.dataUrl,
        description: description.trim() || selectedCategoryLabel,
        category,
        locationAddress: address,
      })

      if (safeDemo) {
        setProgressIndex(4)
        const issueInput = buildIssueInput(compressedImage, 'mock', cacheKey)

        try {
          if (isFirebaseConfigured) {
            issueId = await createIssue(issueInput)
            firebaseIssue = true
          } else {
            issueId = createLocalIssue(issueInput).id
          }
        } catch {
          issueId = createLocalIssue(issueInput).id
          firebaseIssue = false
        }

        recordGeminiUsage({
          route: '/api/ai/analyze-issue',
          countedCall: false,
          lastMode: 'mock',
          lastResult: 'demo',
        })
        await applyAnalysis(
          issueId,
          fallbackAnalysis(
            category,
            description,
            'Safe Demo Mode - no Gemini quota used',
            'mock'
          ),
          firebaseIssue,
          'demo'
        )
        router.push(`/analysis?issueId=${encodeURIComponent(issueId)}`)
        return
      }

      if (!shouldUseLive) {
        setProgressIndex(4)
        const reason = runtimeStatus?.description || 'Live services are not healthy'
        const localMode =
          runtimeStatus?.mode === 'fallback' ? 'fallback' : 'mock'

        if (localMode === 'fallback') {
          markFallbackMode(reason, {
            service: 'runtime',
            operation: 'runtime health check',
          })
        }

        const localIssue = createLocalIssue(
          buildIssueInput(compressedImage, localMode, cacheKey)
        )
        issueId = localIssue.id
        await applyAnalysis(
          issueId,
          fallbackAnalysis(category, description, reason, localMode),
          false,
          localMode === 'mock' ? 'demo' : 'fallback'
        )
        router.push(`/analysis?issueId=${encodeURIComponent(issueId)}`)
        return
      }

      if (!isFirebaseConfigured) {
        throw new Error('Manual Live selected, but Firestore config is missing.')
      }

      setProgressIndex(1)
      const issueInput = buildIssueInput(compressedImage, 'live', cacheKey)

      try {
        issueId = await createIssue(issueInput)
        firebaseIssue = true
        clearFallbackMode()
      } catch (firestoreError) {
        const message =
          firestoreError instanceof Error
            ? firestoreError.message
            : 'Firestore report creation failed'
        markFallbackMode(message, {
          service: 'firebase',
          operation: 'create civic report',
        })
        const localIssue = createLocalIssue(
          buildIssueInput(compressedImage, 'fallback', cacheKey)
        )
        issueId = localIssue.id
        firebaseIssue = false
      }

      let analysis: AIAnalysis
      let analysisSource: CivicIssueInput['analysisSource'] = 'live'
      const cachedAnalysis = getCachedGeminiAnalysis(cacheKey)

      if (cachedAnalysis) {
        setUsingCachedAnalysis(true)
        recordGeminiUsage({
          route: '/api/ai/analyze-issue',
          countedCall: false,
          lastMode: firebaseIssue ? 'live' : 'fallback',
          lastResult: 'cached',
        })
        setProgressIndex(4)
        await applyAnalysis(issueId, cachedAnalysis, firebaseIssue, 'cached')
        router.push(`/analysis?issueId=${encodeURIComponent(issueId)}`)
        return
      }

      try {
        setProgressIndex(2)
        const response = await fetch('/api/ai/analyze-issue', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageDataUrl: compressedImage.dataUrl,
            mimeType: compressedImage.mimeType,
            category,
            modePreference,
            allowFallback: !manualLive,
            description: description.trim() || selectedCategoryLabel,
            location: {
              lat: location.lat,
              lng: location.lng,
              address,
            },
          }),
        })

        const payload = (await response.json()) as GeminiRouteResponse<AIAnalysis>
        recordGeminiUsage({
          route: '/api/ai/analyze-issue',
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
          throw new Error(payload.error?.message || 'Gemini analysis route failed')
        }

        if (!payload.success || !payload.data) {
          throw new Error(payload.error?.message || 'Gemini analysis failed')
        }
        setProgressIndex(3)
        analysis = payload.data
        analysisSource =
          payload.mode === 'live'
            ? 'live'
            : payload.mode === 'mock'
              ? 'demo'
              : 'fallback'
        if (payload.mode === 'live') {
          setCachedGeminiAnalysis(cacheKey, analysis)
        }
        if (payload.mode === 'fallback') {
          markFallbackMode(payload.error?.message || 'Gemini analysis failed', {
            service: 'gemini',
            operation: 'analyze issue',
            retryAfterSeconds: payload.error?.retryAfterSeconds,
          })
        } else {
          clearFallbackMode()
        }
      } catch (analysisError) {
        const message =
          analysisError instanceof Error
            ? analysisError.message
            : 'Gemini analysis failed'
        if (manualLive) throw new Error(message)
        recordGeminiUsage({
          route: '/api/ai/analyze-issue',
          countedCall: false,
          lastMode: 'fallback',
          lastResult: 'fallback',
          lastError: message,
        })
        markFallbackMode(message, {
          service: 'gemini',
          operation: 'analyze issue',
        })
        analysis = fallbackAnalysis(category, description, message)
        analysisSource = 'fallback'
      }

      setProgressIndex(4)
      await applyAnalysis(issueId, analysis, firebaseIssue, analysisSource)
      router.push(`/analysis?issueId=${encodeURIComponent(issueId)}`)
    } catch (submitError) {
      const message =
        submitError instanceof Error
          ? submitError.message
          : 'Unable to submit report'
      setError(message)
    } finally {
      setIsSubmitting(false)
      setProgressIndex(null)
      setAnalysisStartedAt(null)
    }
  }

  const handleSupportExistingReport = async () => {
    if (!duplicateCandidate) return

    setSupportingDuplicate(true)
    setError('')

    const existingIssue = duplicateCandidate.issue
    const updatedIssue = applyCommunityActionToIssue(existingIssue, 'confirmations')

    try {
      const canWriteFirebase =
        isFirebaseConfigured &&
        !existingIssue.id.startsWith('local-') &&
        !existingIssue.id.startsWith('mock-')

      if (canWriteFirebase) {
        await incrementIssueCommunityCounter(existingIssue.id, 'confirmations')
      } else {
        saveLocalIssue(updatedIssue)
      }
    } catch (supportError) {
      const message =
        supportError instanceof Error
          ? supportError.message
          : 'Could not update support counter'
      saveLocalIssue(updatedIssue)
      markFallbackMode(message, {
        service: 'firebase',
        operation: 'support existing report',
      })
    } finally {
      setSupportingDuplicate(false)
      router.push(`/analysis?issueId=${encodeURIComponent(existingIssue.id)}`)
    }
  }

  const container = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: {
        staggerChildren: 0.1,
      },
    },
  }

  const item = {
    hidden: { opacity: 0, y: 20 },
    show: { opacity: 1, y: 0 },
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
          <div className="flex items-center justify-between mb-6">
            <div>
              <p className="text-cyan-400 text-sm font-semibold mb-2 flex items-center gap-2">
                <span className="w-2 h-2 bg-cyan-400 rounded-full" />
                Live in Pune / Kolhapur
              </p>
              <h1 className="text-5xl md:text-6xl font-bold text-white mb-3 leading-tight">
                Your AI civic officer is on duty.
              </h1>
              <p className="text-lg text-slate-300 max-w-2xl">
                Snap a photo. Gemini analyzes severity, drafts an official complaint, and routes it to the right department.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <div className="px-3 py-1.5 rounded-full bg-gradient-to-r from-yellow-400/20 to-orange-500/20 border border-yellow-400/30 flex items-center gap-2">
              <span className="text-xs font-semibold bg-gradient-to-r from-yellow-400 to-orange-500 bg-clip-text text-transparent">Powered by Gemini</span>
            </div>
          </div>
        </motion.div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <motion.div variants={item} className="lg:col-span-2 space-y-6">
            {error && <ErrorState title="Report could not continue" description={error} />}

            {uploadedImage ? (
              <GlassCard className="p-8">
                <img
                  src={uploadedImage.preview}
                  alt="Uploaded issue"
                  className="w-full h-96 object-cover rounded-xl"
                />
                {process.env.NODE_ENV !== 'production' && (
                  <p className="mt-3 text-xs text-slate-400">
                    Compressed image: {(uploadedImage.compressed.sizeBytes / 1024).toFixed(0)} KB
                  </p>
                )}
              </GlassCard>
            ) : (
              <UploadBox onImageUpload={handleImageUpload} />
            )}

            {isCompressingImage && (
              <GlassCard className="p-4">
                <p className="text-sm font-semibold text-cyan-200">
                  Compressing evidence image
                </p>
                <p className="text-xs text-slate-400">
                  Preparing a free MVP image preview without Firebase Storage.
                </p>
              </GlassCard>
            )}

            <div className="space-y-3">
              <p className="text-sm font-semibold text-slate-300">Common Issues:</p>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                {categoryOptions.map((cat) => {
                  const value = getCategoryFromLabel(cat)
                  const active = category === value
                  return (
                    <button
                      key={cat}
                      onClick={() => {
                        setCategory(value)
                        clearDuplicateWarning()
                      }}
                      className={`px-4 py-2 rounded-lg text-sm font-medium border transition-all ${
                        active
                          ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-200'
                          : 'text-slate-300 border-slate-700 hover:border-cyan-500/50 hover:bg-cyan-500/10'
                      }`}
                    >
                      {cat}
                    </button>
                  )
                })}
              </div>
            </div>

            <GlassCard className="p-6">
              <label className="block text-sm font-semibold text-slate-300 mb-3">
                Additional Details (Optional)
              </label>
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Describe the issue, impact on citizens, or any specific details..."
                className="w-full px-4 py-3 rounded-lg bg-slate-800/50 border border-slate-700 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500/50 focus:bg-slate-800/70 transition-all resize-none"
                rows={3}
              />
            </GlassCard>

            <GlassCard className="p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 text-slate-300">
                  <MapPin className="h-5 w-5 text-cyan-400" />
                  <span className="min-w-0">
                    {manualAddress || location.address || 'Location not captured yet'}
                  </span>
                </div>
                <div className="flex shrink-0 flex-wrap justify-end gap-2">
                  <button
                    onClick={requestCurrentLocation}
                    className="px-3 py-2 rounded-lg border border-slate-700 text-slate-300 text-sm font-medium hover:bg-slate-800/50 transition-all inline-flex items-center gap-2"
                  >
                    <LocateFixed className="h-4 w-4" />
                    Use Current Location
                  </button>
                  <button
                    onClick={() => setShowMapPicker((current) => !current)}
                    className="px-3 py-2 rounded-lg border border-slate-700 text-slate-300 text-sm font-medium hover:bg-slate-800/50 transition-all inline-flex items-center gap-2"
                  >
                    <MapPin className="h-4 w-4" />
                    Select on Map
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-400 inline-flex items-center gap-2">
                  <Pencil className="h-3.5 w-3.5" />
                  Change Location
                </label>
                <input
                  value={manualAddress}
                  onChange={(event) => {
                    clearDuplicateWarning()
                    setManualAddress(event.target.value)
                    setLocation((current) => ({
                      ...current,
                      address: event.target.value,
                      source: current.source === 'map' ? 'map' : 'manual',
                    }))
                  }}
                  placeholder="Enter address or nearby landmark"
                  className="w-full px-4 py-3 rounded-lg bg-slate-800/50 border border-slate-700 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500/50"
                />
              </div>

              {locationMessage && (
                <p className="text-xs text-slate-400">{locationMessage}</p>
              )}

              {showMapPicker && (
                <div className="space-y-2">
                  <LocationPicker
                    lat={location.lat}
                    lng={location.lng}
                    address={manualAddress || location.address}
                    onChange={(selected) => {
                      clearDuplicateWarning()
                      setLocation(selected)
                      setManualAddress(selected.address)
                      setLocationMessage(
                        'Map location selected. You can edit the address label if needed.'
                      )
                    }}
                  />
                  <p className="text-xs text-slate-400">
                    Click the map to set the exact issue point. OpenStreetMap tiles are free and require no billing key.
                  </p>
                </div>
              )}
            </GlassCard>

            {duplicateCandidate && (
              <GlassCard className="p-6 border-amber-500/40 bg-amber-500/10">
                <div className="space-y-5">
                  <div className="flex items-start gap-3">
                    <AlertCircle className="mt-1 h-5 w-5 flex-shrink-0 text-amber-300" />
                    <div>
                      <h3 className="font-semibold text-amber-100">
                        Similar issue already reported nearby.
                      </h3>
                      <p className="text-sm text-amber-100/80">
                        {duplicateCandidate.kind === 'duplicate'
                          ? 'This looks like a duplicate report.'
                          : 'This may be related to an existing report.'}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 rounded-lg border border-amber-500/20 bg-slate-950/30 p-4 text-sm md:grid-cols-2">
                    <div>
                      <p className="text-xs text-slate-400">Issue</p>
                      <p className="font-semibold text-white">
                        {duplicateCandidate.issue.title}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Category</p>
                      <p className="font-semibold text-white">
                        {categoryLabels[duplicateCandidate.issue.category]}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Distance</p>
                      <p className="font-semibold text-white">
                        {Math.round(duplicateCandidate.distanceMeters)} meters away
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Status</p>
                      <StatusBadge status={duplicateCandidate.issue.status} />
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Community support</p>
                      <p className="font-semibold text-white">
                        {getIssueSupportCount(duplicateCandidate.issue)} confirmations
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Reported date</p>
                      <p className="font-semibold text-white">
                        {new Date(duplicateCandidate.issue.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <button
                      type="button"
                      onClick={handleSupportExistingReport}
                      disabled={supportingDuplicate}
                      className="rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-3 text-sm font-semibold text-slate-950 transition-all hover:shadow-lg hover:shadow-amber-500/20 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {supportingDuplicate
                        ? 'Supporting existing report...'
                        : 'Support existing report'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void handleAnalyze({ skipDuplicateCheck: true })
                      }}
                      disabled={isSubmitting}
                      className="rounded-lg border border-slate-700 px-5 py-3 text-sm font-semibold text-slate-200 transition-all hover:bg-slate-800/60 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      Continue as new report
                    </button>
                  </div>
                </div>
              </GlassCard>
            )}

            {uploadedImage && (
              <>
                {progressIndex !== null && (
                  <GlassCard className="p-4">
                    <div className="space-y-2">
                      {usingCachedAnalysis && (
                        <p className="text-xs font-semibold text-green-300">
                          Using cached Gemini analysis
                        </p>
                      )}
                      {analysisSteps.map((step, index) => (
                        <div
                          key={step}
                          className={`flex items-center gap-2 text-xs ${
                            index <= progressIndex
                              ? 'text-cyan-200'
                              : 'text-slate-500'
                          }`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${
                              index <= progressIndex
                                ? 'bg-cyan-400'
                                : 'bg-slate-700'
                            }`}
                          />
                          <span>{step}</span>
                        </div>
                      ))}
                      {elapsedSeconds > 8 && (
                        <p className="pt-2 text-xs text-slate-400">
                          Gemini is still analyzing. Elapsed time: {elapsedSeconds}s.
                        </p>
                      )}
                    </div>
                  </GlassCard>
                )}
                <button
                  onClick={() => {
                    void handleAnalyze()
                  }}
                  disabled={isSubmitting || checkingDuplicates}
                  className="w-full px-6 py-4 rounded-lg bg-gradient-to-r from-violet-600 to-cyan-600 text-white font-semibold hover:shadow-lg hover:shadow-violet-500/30 transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {checkingDuplicates
                    ? 'Checking nearby reports...'
                    : isSubmitting
                      ? 'Analyzing with Gemini AI...'
                      : 'Analyze with Gemini AI'}
                </button>

                <button
                  onClick={() => setUploadedImage(null)}
                  disabled={isSubmitting}
                  className="w-full px-6 py-3 rounded-lg border border-slate-700 text-slate-300 font-medium hover:bg-slate-800/50 transition-all disabled:opacity-60"
                >
                  Choose Different Image
                </button>
              </>
            )}
          </motion.div>

          <motion.div variants={item} className="space-y-6">
            <GlassCard className="p-6 bg-gradient-to-br from-violet-500/10 to-cyan-500/10 border border-cyan-500/20">
              <h3 className="font-semibold text-white mb-4">City Pulse</h3>
              <div className="space-y-3">
                <div>
                  <p className="text-xs text-slate-400 mb-1">Reported this week</p>
                  <p className="text-3xl font-bold text-cyan-400">24</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400 mb-1">Resolved this week</p>
                  <p className="text-3xl font-bold text-green-400">12</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400 mb-1">Avg resolution time</p>
                  <p className="text-3xl font-bold text-slate-300">3.2 days</p>
                </div>
              </div>
            </GlassCard>

            <GlassCard className="p-6">
              <h3 className="font-semibold text-white mb-4">Recent Reports</h3>
              <div className="space-y-3">
                {[
                  { issue: 'Pothole on MG Road', status: 'Resolved', icon: CheckCircle2 },
                  { issue: 'Broken streetlight', status: 'In Progress', icon: Clock },
                  { issue: 'Water leakage', status: 'High Priority', icon: AlertCircle },
                ].map((report) => {
                  const Icon = report.icon
                  return (
                    <div key={report.issue} className="flex items-center gap-3 pb-3 border-b border-slate-700/50 last:border-0 last:pb-0">
                      <Icon className="h-4 w-4 text-cyan-400 flex-shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-slate-300 truncate">{report.issue}</p>
                        <p className="text-xs text-slate-500">{report.status}</p>
                      </div>
                    </div>
                  )
                })}
              </div>
            </GlassCard>
          </motion.div>
        </div>
      </motion.div>
    </AppShell>
  )
}
