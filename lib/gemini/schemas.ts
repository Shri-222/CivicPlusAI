import { z } from 'zod'

export const AIAnalysisSchema = z.object({
  category: z.enum(['pothole', 'streetlight', 'water', 'waste', 'infrastructure', 'traffic', 'other']),
  severity: z.enum(['low', 'medium', 'high', 'critical']),
  confidence: z.number().min(0).max(100),
  department: z.string(),
  urgency: z.string(),
  estimatedImpact: z.string(),
  riskSummary: z.string(),
  witnessReport: z.array(z.string()),
  suggestedActions: z.array(z.string()),
  mockMode: z.boolean().optional(),
  fallbackMode: z.boolean().optional(),
  runtimeMode: z.enum(['live', 'mock', 'fallback']).optional(),
  errorMessage: z.string().optional(),
})

export type AIAnalysis = z.infer<typeof AIAnalysisSchema>

export const ComplaintSchema = z.object({
  subject: z.string(),
  body: z.string(),
  department: z.string(),
  summary: z.string(),
  language: z.enum(['en', 'mr']),
  mockMode: z.boolean().optional(),
  fallbackMode: z.boolean().optional(),
  runtimeMode: z.enum(['live', 'mock', 'fallback']).optional(),
  errorMessage: z.string().optional(),
})

export type Complaint = z.infer<typeof ComplaintSchema>

export const ResolutionVerificationSchema = z.object({
  sameLocationLikely: z.boolean(),
  sameIssueTypeLikely: z.boolean(),
  resolved: z.boolean(),
  confidence: z.number().min(0).max(100),
  improvementScore: z.number().min(0).max(100),
  analysis: z.string(),
  warning: z.string().optional(),
  mockMode: z.boolean().optional(),
  fallbackMode: z.boolean().optional(),
  runtimeMode: z.enum(['live', 'mock', 'fallback']).optional(),
  errorMessage: z.string().optional(),
})

export type ResolutionVerification = z.infer<typeof ResolutionVerificationSchema>
