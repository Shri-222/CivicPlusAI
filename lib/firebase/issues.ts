'use client'

import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  orderBy,
  query,
  updateDoc,
} from 'firebase/firestore'
import { db } from './client'

export type IssueCategory =
  | 'pothole'
  | 'streetlight'
  | 'water'
  | 'waste'
  | 'infrastructure'
  | 'traffic'
  | 'other'

export type IssueSeverity = 'low' | 'medium' | 'high' | 'critical'

export type IssueStatus =
  | 'reported'
  | 'analyzing'
  | 'verified'
  | 'in_progress'
  | 'resolved'
  | 'needs_review'
  | 'rejected'

export type CommunityAction =
  | 'confirmations'
  | 'stillUnresolvedVotes'
  | 'fixedVotes'

export interface IssueLocation {
  lat: number | null
  lng: number | null
  address: string
  source?: 'browser' | 'manual' | 'map' | 'approximate' | 'seed' | 'unknown'
}

export interface IssueVerification {
  sameLocationLikely: boolean
  sameIssueTypeLikely: boolean
  resolved: boolean
  confidence: number
  improvementScore: number
  analysis: string
  warning?: string
  afterImageUrl?: string
  afterImageDataUrl?: string
  afterImageMimeType?: string
  afterImageSizeBytes?: number
  verifiedAt?: string
  createdAt: string
  mode?: 'live' | 'mock' | 'fallback'
}

export interface CivicIssue {
  id: string
  title: string
  description: string
  category: IssueCategory
  severity: IssueSeverity
  status: IssueStatus
  department: string
  urgency: string
  confidence: number
  estimatedImpact: string
  riskSummary: string
  witnessReport: string[]
  suggestedActions: string[]
  location: IssueLocation
  imageUrl?: string
  imagePreview?: string
  imageDataUrl?: string
  imageMimeType?: string
  imageSizeBytes?: number
  analysisCacheKey?: string
  afterImageUrl?: string
  afterImageDataUrl?: string
  afterImageMimeType?: string
  afterImageSizeBytes?: number
  upvotes: number
  confirmations: number
  stillUnresolvedVotes: number
  fixedVotes: number
  verifications: number
  createdAt: string
  updatedAt: string
  resolvedAt?: string
  mode?: 'live' | 'mock' | 'fallback'
  fallbackReason?: string
  analysisSource?: 'live' | 'cached' | 'demo' | 'fallback'
  verification?: IssueVerification
}

export type CivicIssueInput = Omit<
  CivicIssue,
  | 'id'
  | 'createdAt'
  | 'updatedAt'
  | 'confirmations'
  | 'stillUnresolvedVotes'
  | 'fixedVotes'
> &
  Partial<
    Pick<
      CivicIssue,
      'confirmations' | 'stillUnresolvedVotes' | 'fixedVotes'
    >
  >

const LOCAL_ISSUES_KEY = 'civicpulse.local.issues'

export const categoryLabels: Record<IssueCategory, string> = {
  pothole: 'Pothole',
  streetlight: 'Broken Streetlight',
  water: 'Water Leakage',
  waste: 'Garbage Overflow',
  infrastructure: 'Infrastructure',
  traffic: 'Traffic',
  other: 'Other',
}

export const civicPlaceholders: Record<IssueCategory | 'repaired', string> = {
  pothole: '/civic-pothole.svg',
  streetlight: '/civic-streetlight.svg',
  water: '/civic-water-leakage.svg',
  waste: '/civic-garbage-overflow.svg',
  infrastructure: '/civic-repaired-road.svg',
  traffic: '/civic-repaired-road.svg',
  other: '/civic-pothole.svg',
  repaired: '/civic-repaired-road.svg',
}

export function getCategoryFromLabel(label: string): IssueCategory {
  const normalized = label.toLowerCase()
  if (normalized.includes('pothole')) return 'pothole'
  if (normalized.includes('streetlight')) return 'streetlight'
  if (normalized.includes('water')) return 'water'
  if (normalized.includes('garbage') || normalized.includes('waste')) {
    return 'waste'
  }
  if (normalized.includes('traffic')) return 'traffic'
  if (normalized.includes('infrastructure')) return 'infrastructure'
  return 'other'
}

export function getDepartmentForCategory(category: IssueCategory) {
  const departments: Record<IssueCategory, string> = {
    pothole: 'Road Maintenance Department',
    streetlight: 'Street Lighting Department',
    water: 'Water Supply Department',
    waste: 'Solid Waste Management Department',
    infrastructure: 'Public Works Department',
    traffic: 'Traffic Management Department',
    other: 'Municipal Services Department',
  }

  return departments[category]
}

export function getIssueTitle(category: IssueCategory, address: string) {
  const place = address.trim() || 'Reported location'
  return `${categoryLabels[category]} - ${place}`
}

function nowIso() {
  return new Date().toISOString()
}

function requireDb() {
  if (!db) {
    throw new Error('Firebase Firestore is not configured')
  }
  return db
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as T
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, item]) => item !== undefined)
        .map(([key, item]) => [key, stripUndefined(item)])
    ) as T
  }

  return value
}

function normalizeIssue(id: string, data: Partial<CivicIssue>): CivicIssue {
  const category = data.category || 'other'
  const location = data.location || {
    lat: null,
    lng: null,
    address: 'Location not provided',
    source: 'unknown',
  }
  const createdAt = typeof data.createdAt === 'string' ? data.createdAt : nowIso()
  const verification = data.verification
    ? {
        ...data.verification,
        sameLocationLikely: data.verification.sameLocationLikely ?? true,
        sameIssueTypeLikely: data.verification.sameIssueTypeLikely ?? true,
      }
    : undefined

  return {
    id,
    title: data.title || getIssueTitle(category, location.address),
    description: data.description || 'No additional details provided.',
    category,
    severity: data.severity || 'medium',
    status: data.status || 'reported',
    department: data.department || getDepartmentForCategory(category),
    urgency: data.urgency || 'Municipal review required',
    confidence: Number(data.confidence || 0),
    estimatedImpact: data.estimatedImpact || 'Impact pending AI analysis',
    riskSummary: data.riskSummary || 'AI analysis is pending.',
    witnessReport: Array.isArray(data.witnessReport) ? data.witnessReport : [],
    suggestedActions: Array.isArray(data.suggestedActions)
      ? data.suggestedActions
      : [],
    location,
    imageUrl: data.imageUrl,
    imagePreview: data.imagePreview,
    imageDataUrl: data.imageDataUrl || data.imagePreview,
    imageMimeType: data.imageMimeType,
    imageSizeBytes: data.imageSizeBytes,
    analysisCacheKey: data.analysisCacheKey,
    afterImageUrl: data.afterImageUrl,
    afterImageDataUrl:
      data.afterImageDataUrl || verification?.afterImageDataUrl,
    afterImageMimeType:
      data.afterImageMimeType || verification?.afterImageMimeType,
    afterImageSizeBytes:
      data.afterImageSizeBytes || verification?.afterImageSizeBytes,
    upvotes: Number(data.upvotes || 0),
    confirmations: Number(data.confirmations || 0),
    stillUnresolvedVotes: Number(data.stillUnresolvedVotes || 0),
    fixedVotes: Number(data.fixedVotes || 0),
    verifications: Number(data.verifications || 0),
    createdAt,
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : createdAt,
    resolvedAt: data.resolvedAt,
    mode: data.mode,
    fallbackReason: data.fallbackReason,
    analysisSource: data.analysisSource,
    verification,
  }
}

export function getIssueImageSource(issue: CivicIssue) {
  return (
    issue.imageDataUrl ||
    issue.imageUrl ||
    issue.imagePreview ||
    civicPlaceholders[issue.category]
  )
}

export function getIssueEvidenceSource(issue: CivicIssue) {
  return issue.imageDataUrl || issue.imageUrl || issue.imagePreview || ''
}

export function getIssueAfterImageSource(issue: CivicIssue) {
  return (
    issue.afterImageDataUrl ||
    issue.afterImageUrl ||
    issue.verification?.afterImageDataUrl ||
    issue.verification?.afterImageUrl ||
    civicPlaceholders.repaired
  )
}

export function getIssueSupportCount(issue: CivicIssue) {
  return Math.max(issue.confirmations || 0, issue.upvotes || 0)
}

export function applyCommunityActionToIssue(
  issue: CivicIssue,
  action: CommunityAction
): CivicIssue {
  const supportCount = getIssueSupportCount(issue)

  if (action === 'confirmations') {
    return normalizeIssue(issue.id, {
      ...issue,
      confirmations: supportCount + 1,
      upvotes: Math.max(issue.upvotes || 0, supportCount) + 1,
      updatedAt: nowIso(),
    })
  }

  return normalizeIssue(issue.id, {
    ...issue,
    [action]: Number(issue[action] || 0) + 1,
    updatedAt: nowIso(),
  })
}

export async function createIssue(issue: CivicIssueInput): Promise<string> {
  try {
    const firestore = requireDb()
    const timestamp = nowIso()
    const docRef = await addDoc(collection(firestore, 'issues'), stripUndefined({
      ...issue,
      createdAt: timestamp,
      updatedAt: timestamp,
    }))
    return docRef.id
  } catch (error) {
    console.error('[CivicPulse] Error creating issue:', error)
    throw error
  }
}

export async function getIssues(): Promise<CivicIssue[]> {
  try {
    const firestore = requireDb()
    const issuesQuery = query(
      collection(firestore, 'issues'),
      orderBy('createdAt', 'desc')
    )
    const snapshot = await getDocs(issuesQuery)
    return snapshot.docs.map((issueDoc) =>
      normalizeIssue(issueDoc.id, issueDoc.data() as Partial<CivicIssue>)
    )
  } catch (error) {
    console.error('[CivicPulse] Error fetching issues:', error)
    throw error
  }
}

export async function getIssueById(issueId: string): Promise<CivicIssue | null> {
  try {
    const firestore = requireDb()
    const docRef = doc(firestore, 'issues', issueId)
    const snapshot = await getDoc(docRef)
    if (!snapshot.exists()) return null

    return normalizeIssue(snapshot.id, snapshot.data() as Partial<CivicIssue>)
  } catch (error) {
    console.error('[CivicPulse] Error fetching issue:', error)
    throw error
  }
}

export async function updateIssue(
  issueId: string,
  updates: Partial<CivicIssueInput>
): Promise<void> {
  try {
    const firestore = requireDb()
    const docRef = doc(firestore, 'issues', issueId)
    await updateDoc(docRef, stripUndefined({
      ...updates,
      updatedAt: nowIso(),
    }))
  } catch (error) {
    console.error('[CivicPulse] Error updating issue:', error)
    throw error
  }
}

export async function updateIssueStatus(
  issueId: string,
  status: IssueStatus
): Promise<void> {
  const updates: Partial<CivicIssueInput> = { status }
  if (status === 'resolved') {
    updates.resolvedAt = nowIso()
  }
  return updateIssue(issueId, updates)
}

export async function incrementIssueCommunityCounter(
  issueId: string,
  action: CommunityAction
): Promise<void> {
  try {
    const firestore = requireDb()
    const docRef = doc(firestore, 'issues', issueId)
    const updates =
      action === 'confirmations'
        ? {
            confirmations: increment(1),
            upvotes: increment(1),
            updatedAt: nowIso(),
          }
        : {
            [action]: increment(1),
            updatedAt: nowIso(),
          }

    await updateDoc(docRef, updates)
  } catch (error) {
    console.error('[CivicPulse] Error updating community counter:', error)
    throw error
  }
}

export async function addVerification(
  issueId: string,
  verification: Omit<IssueVerification, 'createdAt'>
): Promise<void> {
  try {
    const firestore = requireDb()
    const issue = await getIssueById(issueId)
    const createdAt = nowIso()

    await addDoc(collection(firestore, 'verifications'), stripUndefined({
      issueId,
      ...verification,
      createdAt,
    }))

    await updateIssue(issueId, {
      verifications: (issue?.verifications || 0) + 1,
      afterImageUrl: verification.afterImageUrl,
      afterImageDataUrl: verification.afterImageDataUrl,
      afterImageMimeType: verification.afterImageMimeType,
      afterImageSizeBytes: verification.afterImageSizeBytes,
      verification: { ...verification, createdAt },
      status: issue?.status || 'verified',
      resolvedAt: issue?.resolvedAt,
    })
  } catch (error) {
    console.error('[CivicPulse] Error adding verification:', error)
    throw error
  }
}

export function getLocalIssues(): CivicIssue[] {
  if (typeof window === 'undefined') return []

  try {
    const stored = window.localStorage.getItem(LOCAL_ISSUES_KEY)
    if (!stored) return []
    const issues = JSON.parse(stored) as CivicIssue[]
    return issues.map((issue) => normalizeIssue(issue.id, issue))
  } catch {
    return []
  }
}

export function getLocalIssueById(issueId: string): CivicIssue | null {
  return getLocalIssues().find((issue) => issue.id === issueId) || null
}

export function saveLocalIssue(issue: CivicIssue) {
  if (typeof window === 'undefined') return

  const issues = getLocalIssues()
  const existingIndex = issues.findIndex((item) => item.id === issue.id)
  const normalized = normalizeIssue(issue.id, issue)

  if (existingIndex >= 0) {
    issues[existingIndex] = normalized
  } else {
    issues.unshift(normalized)
  }

  window.localStorage.setItem(LOCAL_ISSUES_KEY, JSON.stringify(issues))
}

export function createLocalIssue(issue: CivicIssueInput) {
  const timestamp = nowIso()
  const localIssue = normalizeIssue(`local-${Date.now()}`, {
    ...issue,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  saveLocalIssue(localIssue)
  return localIssue
}

export function updateLocalIssue(
  issueId: string,
  updates: Partial<CivicIssueInput>
) {
  const issue = getLocalIssueById(issueId)
  if (!issue) return null

  const updatedIssue = normalizeIssue(issue.id, {
    ...issue,
    ...updates,
    updatedAt: nowIso(),
    resolvedAt:
      updates.status === 'resolved' ? nowIso() : updates.resolvedAt || issue.resolvedAt,
  })
  saveLocalIssue(updatedIssue)
  return updatedIssue
}

export function addLocalVerification(
  issueId: string,
  verification: Omit<IssueVerification, 'createdAt'>
) {
  const issue = getLocalIssueById(issueId)
  if (!issue) return null

  const createdAt = nowIso()
  return updateLocalIssue(issueId, {
    verifications: issue.verifications + 1,
    afterImageUrl: verification.afterImageUrl,
    afterImageDataUrl: verification.afterImageDataUrl,
    afterImageMimeType: verification.afterImageMimeType,
    afterImageSizeBytes: verification.afterImageSizeBytes,
    verification: { ...verification, createdAt },
    status: issue.status,
    resolvedAt: issue.resolvedAt,
  })
}

export function getMockIssues(): CivicIssue[] {
  const timestamp = nowIso()

  return [
    normalizeIssue('mock-pothole-1', {
      title: 'Pothole - MD Road',
      description: 'Large road surface damage reported near MD Road.',
      category: 'pothole',
      severity: 'high',
      status: 'verified',
      department: getDepartmentForCategory('pothole'),
      urgency: 'High Priority - 3-7 days',
      confidence: 92,
      estimatedImpact: '300+ people daily',
      riskSummary:
        'Large pothole on a main road may affect two-wheelers and cars. Urgent repair is recommended.',
      witnessReport: [
        'Road surface damage visible',
        'Affected area appears medium-to-large',
        'Two-wheeler risk is elevated',
      ],
      suggestedActions: ['Inspect road surface', 'Patch pothole', 'Review drainage'],
      location: {
        lat: 16.705,
        lng: 74.2433,
        address: 'MD Road, Kolhapur',
        source: 'unknown',
      },
      imageUrl: civicPlaceholders.pothole,
      upvotes: 8,
      verifications: 0,
      mode: 'mock',
      createdAt: timestamp,
      updatedAt: timestamp,
    }),
    normalizeIssue('mock-streetlight-1', {
      title: 'Broken Streetlight - Market Street',
      description: 'Streetlight is not working near the market entrance.',
      category: 'streetlight',
      severity: 'medium',
      status: 'in_progress',
      department: getDepartmentForCategory('streetlight'),
      urgency: 'Repair within 7 days',
      confidence: 86,
      estimatedImpact: '150 people daily',
      riskSummary:
        'Poor lighting can reduce night visibility and pedestrian safety.',
      witnessReport: ['Streetlight appears inactive', 'Night visibility impacted'],
      suggestedActions: ['Inspect electrical connection', 'Replace lamp unit'],
      location: {
        lat: 16.701,
        lng: 74.238,
        address: 'Market Street, Kolhapur',
        source: 'unknown',
      },
      imageUrl: civicPlaceholders.streetlight,
      upvotes: 5,
      verifications: 0,
      mode: 'mock',
      createdAt: timestamp,
      updatedAt: timestamp,
    }),
    normalizeIssue('mock-water-1', {
      title: 'Water Leakage - Lake Road',
      description: 'Continuous water leakage reported near Lake Road.',
      category: 'water',
      severity: 'high',
      status: 'resolved',
      department: getDepartmentForCategory('water'),
      urgency: 'High Priority - 48 hours',
      confidence: 89,
      estimatedImpact: '500 people daily',
      riskSummary:
        'Water leakage may waste supply and damage nearby road surface.',
      witnessReport: ['Water accumulation visible', 'Leakage path crosses road edge'],
      suggestedActions: ['Inspect pipeline', 'Repair leak', 'Restore road surface'],
      location: {
        lat: 16.7085,
        lng: 74.251,
        address: 'Lake Road, Kolhapur',
        source: 'unknown',
      },
      imageUrl: civicPlaceholders.water,
      afterImageUrl: civicPlaceholders.repaired,
      upvotes: 12,
      verifications: 1,
      mode: 'mock',
      createdAt: timestamp,
      updatedAt: timestamp,
      resolvedAt: timestamp,
    }),
    normalizeIssue('mock-waste-1', {
      title: 'Garbage Overflow - Downtown Area',
      description: 'Overflowing garbage bin reported in a busy public area.',
      category: 'waste',
      severity: 'low',
      status: 'reported',
      department: getDepartmentForCategory('waste'),
      urgency: 'Schedule cleanup',
      confidence: 78,
      estimatedImpact: '50 people daily',
      riskSummary:
        'Overflowing waste may create hygiene issues and blocked pedestrian space.',
      witnessReport: ['Garbage overflow visible', 'Public area affected'],
      suggestedActions: ['Dispatch cleanup crew', 'Increase pickup frequency'],
      location: {
        lat: 16.699,
        lng: 74.245,
        address: 'Downtown Area, Kolhapur',
        source: 'unknown',
      },
      imageUrl: civicPlaceholders.waste,
      upvotes: 3,
      verifications: 0,
      mode: 'mock',
      createdAt: timestamp,
      updatedAt: timestamp,
    }),
  ]
}

export async function seedDemoIssuesIfNeeded() {
  const existingIssues = await getIssues()
  const existingSeedCount = existingIssues.filter((issue) =>
    issue.title.startsWith('Demo Seed:')
  ).length

  if (existingSeedCount >= 6) {
    return { inserted: 0, skipped: true }
  }

  const seedIssues: CivicIssueInput[] = [
    {
      title: 'Demo Seed: Pothole - Rankala Road',
      description: 'Demo pothole report for health score and map testing.',
      category: 'pothole',
      severity: 'high',
      status: 'verified',
      department: getDepartmentForCategory('pothole'),
      urgency: 'High Priority - 3-7 days',
      confidence: 91,
      estimatedImpact: '320 people daily',
      riskSummary: 'Road damage affects two-wheelers and slow traffic near Rankala Road.',
      witnessReport: ['Road damage visible', 'Public route affected'],
      suggestedActions: ['Inspect road', 'Patch damaged section'],
      location: { lat: 16.7008, lng: 74.2258, address: 'Rankala Road, Kolhapur', source: 'seed' },
      imageUrl: civicPlaceholders.pothole,
      upvotes: 6,
      verifications: 0,
      mode: 'mock',
    },
    {
      title: 'Demo Seed: Streetlight - Tarabai Park',
      description: 'Demo streetlight report for health score and map testing.',
      category: 'streetlight',
      severity: 'medium',
      status: 'in_progress',
      department: getDepartmentForCategory('streetlight'),
      urgency: 'Repair within 7 days',
      confidence: 87,
      estimatedImpact: '180 people daily',
      riskSummary: 'Inactive lighting reduces pedestrian visibility after dark.',
      witnessReport: ['Streetlight outage reported', 'Pedestrian area affected'],
      suggestedActions: ['Inspect electrical line', 'Replace lamp unit'],
      location: { lat: 16.7163, lng: 74.2481, address: 'Tarabai Park, Kolhapur', source: 'seed' },
      imageUrl: civicPlaceholders.streetlight,
      upvotes: 4,
      verifications: 0,
      mode: 'mock',
    },
    {
      title: 'Demo Seed: Water Leak - Shivaji Peth',
      description: 'Demo water leak report for health score and map testing.',
      category: 'water',
      severity: 'critical',
      status: 'verified',
      department: getDepartmentForCategory('water'),
      urgency: 'Immediate inspection required',
      confidence: 93,
      estimatedImpact: '450 people daily',
      riskSummary: 'Pipeline leak may waste water and damage the nearby road edge.',
      witnessReport: ['Water accumulation visible', 'Leak path crosses public road'],
      suggestedActions: ['Inspect pipeline', 'Repair leak'],
      location: { lat: 16.6956, lng: 74.2338, address: 'Shivaji Peth, Kolhapur', source: 'seed' },
      imageUrl: civicPlaceholders.water,
      upvotes: 9,
      verifications: 0,
      mode: 'mock',
    },
    {
      title: 'Demo Seed: Garbage - Market Yard',
      description: 'Demo garbage overflow report for health score and map testing.',
      category: 'waste',
      severity: 'medium',
      status: 'reported',
      department: getDepartmentForCategory('waste'),
      urgency: 'Schedule cleanup',
      confidence: 84,
      estimatedImpact: '220 people daily',
      riskSummary: 'Overflowing bin creates hygiene risk in a busy market area.',
      witnessReport: ['Waste overflow visible', 'Market footpath affected'],
      suggestedActions: ['Dispatch cleanup crew', 'Increase pickup frequency'],
      location: { lat: 16.7042, lng: 74.2677, address: 'Market Yard, Kolhapur', source: 'seed' },
      imageUrl: civicPlaceholders.waste,
      upvotes: 5,
      verifications: 0,
      mode: 'mock',
    },
    {
      title: 'Demo Seed: Traffic - Pune Station Road',
      description: 'Demo traffic bottleneck report for health score and map testing.',
      category: 'traffic',
      severity: 'high',
      status: 'verified',
      department: getDepartmentForCategory('traffic'),
      urgency: 'Traffic review required',
      confidence: 82,
      estimatedImpact: '800 people daily',
      riskSummary: 'Repeated congestion slows public movement and may affect emergency access.',
      witnessReport: ['Congestion-prone corridor', 'High commuter movement'],
      suggestedActions: ['Review signal timing', 'Deploy traffic staff'],
      location: { lat: 18.5283, lng: 73.8744, address: 'Pune Station Road, Pune', source: 'seed' },
      imageUrl: civicPlaceholders.traffic,
      upvotes: 11,
      verifications: 0,
      mode: 'mock',
    },
    {
      title: 'Demo Seed: Infrastructure - FC Road Footpath',
      description: 'Demo broken footpath report for health score and map testing.',
      category: 'infrastructure',
      severity: 'medium',
      status: 'resolved',
      department: getDepartmentForCategory('infrastructure'),
      urgency: 'Public works review',
      confidence: 88,
      estimatedImpact: '350 people daily',
      riskSummary: 'Damaged footpath can affect pedestrian accessibility and safety.',
      witnessReport: ['Footpath damage reported', 'Pedestrian route affected'],
      suggestedActions: ['Inspect footpath', 'Replace damaged blocks'],
      location: { lat: 18.5201, lng: 73.8416, address: 'FC Road, Pune', source: 'seed' },
      imageUrl: civicPlaceholders.infrastructure,
      afterImageUrl: civicPlaceholders.repaired,
      upvotes: 7,
      verifications: 1,
      mode: 'mock',
    },
  ]

  const existingTitles = new Set(existingIssues.map((issue) => issue.title))
  const missingSeeds = seedIssues.filter((issue) => !existingTitles.has(issue.title))

  for (const issue of missingSeeds) {
    await createIssue(issue)
  }

  return { inserted: missingSeeds.length, skipped: missingSeeds.length === 0 }
}

export function getHealthScoreFromIssues(issues: CivicIssue[]) {
  const totalReported = issues.length
  const resolvedCount = issues.filter((issue) => issue.status === 'resolved').length
  const criticalOpen = issues.filter(
    (issue) => issue.severity === 'critical' && issue.status !== 'resolved'
  ).length

  const resolvedWithDates = issues.filter(
    (issue) => issue.status === 'resolved' && issue.createdAt && issue.updatedAt
  )
  const averageResolutionEstimate =
    resolvedWithDates.length > 0
      ? resolvedWithDates.reduce((sum, issue) => {
          const created = new Date(issue.createdAt).getTime()
          const resolved = new Date(issue.resolvedAt || issue.updatedAt).getTime()
          return sum + Math.max(1, (resolved - created) / 86400000)
        }, 0) / resolvedWithDates.length
      : 0

  const scoreForCategory = (categories: IssueCategory[]) => {
    const categoryIssues = issues.filter((issue) => categories.includes(issue.category))
    if (categoryIssues.length === 0) return 100

    const openPenalty = categoryIssues.reduce((sum, issue) => {
      if (issue.status === 'resolved') return sum
      const weight = {
        low: 0,
        medium: 5,
        high: 10,
        critical: 15,
      }[issue.severity]
      return sum + weight
    }, 0)

    const resolvedBonus = categoryIssues.filter(
      (issue) => issue.status === 'resolved'
    ).length * 3
    const verifiedResolutionBonus = categoryIssues.filter(
      (issue) => issue.status === 'resolved' && issue.verifications > 0
    ).length * 2

    return Math.max(
      0,
      Math.min(100, 100 + resolvedBonus + verifiedResolutionBonus - openPenalty)
    )
  }

  const roadsScore = scoreForCategory(['pothole', 'traffic', 'infrastructure'])
  const streetlightsScore = scoreForCategory(['streetlight'])
  const waterScore = scoreForCategory(['water'])
  const wasteScore = scoreForCategory(['waste'])
  const overallHealthScore = Math.round(
    (roadsScore + streetlightsScore + waterScore + wasteScore) / 4
  )

  return {
    totalReported,
    resolvedCount,
    criticalOpen,
    averageResolutionEstimate,
    roadsScore,
    streetlightsScore,
    waterScore,
    wasteScore,
    overallHealthScore,
  }
}
