'use client'

import { AIAnalysis } from '@/lib/gemini/schemas'

const GEMINI_ANALYSIS_CACHE_KEY = 'civicpulse.gemini.analysis.cache'
const MAX_CACHE_ITEMS = 20

export interface GeminiAnalysisCacheInput {
  imageDataUrl: string
  description: string
  category: string
  locationAddress: string
}

interface CachedAnalysis {
  analysis: AIAnalysis
  createdAt: string
}

function stableHash(value: string) {
  let hash = 0x811c9dc5
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

function normalize(value: string) {
  return value.trim().replace(/\s+/g, ' ').toLowerCase()
}

export function createGeminiAnalysisCacheKey(input: GeminiAnalysisCacheInput) {
  return stableHash(
    JSON.stringify({
      imageDataUrl: input.imageDataUrl,
      description: normalize(input.description),
      category: normalize(input.category),
      locationAddress: normalize(input.locationAddress),
    })
  )
}

function readCache(): Record<string, CachedAnalysis> {
  if (typeof window === 'undefined') return {}

  try {
    const stored = window.localStorage.getItem(GEMINI_ANALYSIS_CACHE_KEY)
    return stored ? (JSON.parse(stored) as Record<string, CachedAnalysis>) : {}
  } catch {
    return {}
  }
}

function writeCache(cache: Record<string, CachedAnalysis>) {
  if (typeof window === 'undefined') return

  const entries = Object.entries(cache)
    .sort(
      ([, left], [, right]) =>
        new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()
    )
    .slice(0, MAX_CACHE_ITEMS)

  window.localStorage.setItem(
    GEMINI_ANALYSIS_CACHE_KEY,
    JSON.stringify(Object.fromEntries(entries))
  )
}

export function getCachedGeminiAnalysis(cacheKey: string) {
  return readCache()[cacheKey]?.analysis || null
}

export function setCachedGeminiAnalysis(cacheKey: string, analysis: AIAnalysis) {
  writeCache({
    ...readCache(),
    [cacheKey]: {
      analysis,
      createdAt: new Date().toISOString(),
    },
  })
}
