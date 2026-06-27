import { NextResponse } from 'next/server'
import { checkGeminiHealth, getRetryAfterSeconds } from '@/lib/runtime/health-checks'

export const dynamic = 'force-dynamic'

export async function GET() {
  const status = await checkGeminiHealth()
  const retryAfterSeconds = status.error
    ? getRetryAfterSeconds(status.error)
    : undefined

  return NextResponse.json(
    {
      configured: status.configured,
      model: status.model || 'unknown',
      modelUsed: status.model || 'unknown',
      healthy: status.healthy,
      error: status.error,
      retryAfterSeconds,
      timestamp: new Date().toISOString(),
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  )
}
