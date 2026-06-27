'use client'

import {
  CivicIssue as StoredCivicIssue,
  IssueCategory,
  createIssue,
  getHealthScoreFromIssues,
  getIssueById as getStoredIssueById,
  getIssues,
  updateIssueStatus as updateStoredIssueStatus,
} from '@/lib/firebase/issues'

export interface CivicIssue {
  id: string
  userId: string
  title: string
  description: string
  category: string
  severity: 'low' | 'medium' | 'high' | 'critical'
  latitude: number
  longitude: number
  imageUrl?: string
  imageDataUrl?: string
  createdAt: Date
  status: 'reported' | 'analyzing' | 'verified' | 'resolved' | 'needs_review'
  reportedBy: string
}

export interface UserProfile {
  id: string
  email: string
  displayName: string
  avatar?: string
  reportsSubmitted: number
  createdAt: Date
}

function toServiceIssue(issue: StoredCivicIssue): CivicIssue {
  return {
    id: issue.id,
    userId: 'anonymous',
    title: issue.title,
    description: issue.description,
    category: issue.category,
    severity: issue.severity,
    latitude: issue.location.lat || 0,
    longitude: issue.location.lng || 0,
    imageUrl: issue.imageUrl,
    imageDataUrl: issue.imageDataUrl,
    createdAt: new Date(issue.createdAt),
    status: issue.status === 'in_progress' || issue.status === 'rejected'
      ? 'verified'
      : issue.status,
    reportedBy: 'CivicPulse AI',
  }
}

export async function submitCivicIssue(
  issue: Omit<CivicIssue, 'id' | 'createdAt'>
): Promise<string> {
  const category = issue.category as IssueCategory

  return createIssue({
    title: issue.title,
    description: issue.description,
    category,
    severity: issue.severity,
    status: issue.status,
    department: 'Municipal Services Department',
    urgency: 'Pending Gemini analysis',
    confidence: 0,
    estimatedImpact: 'Pending Gemini analysis',
    riskSummary: 'Gemini analysis is pending.',
    witnessReport: [],
    suggestedActions: [],
    location: {
      lat: issue.latitude,
      lng: issue.longitude,
      address: 'Location provided by coordinates',
      source: 'browser',
    },
    imageUrl: issue.imageUrl,
    imageDataUrl: issue.imageDataUrl,
    upvotes: 0,
    verifications: 0,
    mode: 'live',
  })
}

export async function getIssuesByLocation(): Promise<CivicIssue[]> {
  const issues = await getIssues()
  return issues.map(toServiceIssue)
}

export async function getIssueById(issueId: string): Promise<CivicIssue | null> {
  const issue = await getStoredIssueById(issueId)
  return issue ? toServiceIssue(issue) : null
}

export async function updateIssueStatus(
  issueId: string,
  status: CivicIssue['status']
): Promise<void> {
  await updateStoredIssueStatus(issueId, status)
}

export async function uploadIssueImage(
  file: File,
  issueId: string
): Promise<string> {
  void file
  void issueId
  throw new Error(
    'Firebase Storage uploads are disabled for the free MVP. Use compressed image data URLs instead.'
  )
}

export async function getCurrentUser(): Promise<UserProfile | null> {
  return null
}

export async function getCityHealthScore(): Promise<{
  score: number
  trend: 'up' | 'down' | 'stable'
  categories: Record<string, number>
}> {
  const issues = await getIssues()
  const health = getHealthScoreFromIssues(issues)

  return {
    score: health.overallHealthScore,
    trend: health.overallHealthScore >= 75 ? 'up' : 'down',
    categories: {
      roads: health.roadsScore,
      water: health.waterScore,
      streetlights: health.streetlightsScore,
      waste: health.wasteScore,
    },
  }
}
