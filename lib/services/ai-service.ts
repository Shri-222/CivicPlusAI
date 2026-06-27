import { AIAnalysis, ResolutionVerification } from '@/lib/gemini/schemas'

export type IssueAnalysis = AIAnalysis

export interface ResolutionVerificationResult {
  sameLocationLikely: boolean
  sameIssueTypeLikely: boolean
  isResolved: boolean
  confidence: number
  improvementScore: number
  findings: string
  warning?: string
  mockMode?: boolean
  fallbackMode?: boolean
}

interface GeminiRouteResponse<T> {
  success: boolean
  data?: T
  error?: {
    message: string
  }
}

export async function analyzeIssue(
  imageData: string,
  details?: {
    description?: string
    category?: string
    location?: {
      lat: number | null
      lng: number | null
      address: string
    }
  }
): Promise<IssueAnalysis> {
  const response = await fetch('/api/ai/analyze-issue', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageDataUrl: imageData,
      description: details?.description || 'Citizen-submitted civic issue',
      category: details?.category,
      location: details?.location || {
        lat: null,
        lng: null,
        address: 'Location not provided',
      },
    }),
  })

  if (!response.ok) {
    throw new Error('Gemini analysis route failed')
  }

  const payload = (await response.json()) as GeminiRouteResponse<AIAnalysis>
  if (!payload.success || !payload.data) {
    throw new Error(payload.error?.message || 'Gemini analysis route failed')
  }

  return payload.data
}

export async function generateWitnessReport(
  analysis: IssueAnalysis
): Promise<string> {
  return [
    `Category: ${analysis.category}`,
    `Severity: ${analysis.severity}`,
    `Department: ${analysis.department}`,
    `Summary: ${analysis.riskSummary}`,
    ...analysis.witnessReport,
  ].join('\n')
}

export async function verifyResolution(
  beforeImage: string,
  afterImage: string
): Promise<ResolutionVerificationResult> {
  const response = await fetch('/api/ai/verify-resolution', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      beforeImageUrl: beforeImage.startsWith('http') ? beforeImage : undefined,
      beforeImageDataUrl: beforeImage.startsWith('http') ? undefined : beforeImage,
      afterImageUrl: afterImage.startsWith('http') ? afterImage : undefined,
      afterImageDataUrl: afterImage.startsWith('http') ? undefined : afterImage,
    }),
  })

  if (!response.ok) {
    throw new Error('Gemini verification route failed')
  }

  const payload =
    (await response.json()) as GeminiRouteResponse<ResolutionVerification>
  if (!payload.success || !payload.data) {
    throw new Error(payload.error?.message || 'Gemini verification route failed')
  }

  const result = payload.data

  return {
    isResolved: result.resolved,
    sameLocationLikely: result.sameLocationLikely,
    sameIssueTypeLikely: result.sameIssueTypeLikely,
    confidence: result.confidence,
    improvementScore: result.improvementScore,
    findings: result.analysis,
    warning: result.warning,
    mockMode: result.mockMode,
    fallbackMode: result.fallbackMode,
  }
}
