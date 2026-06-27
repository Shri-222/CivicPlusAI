import { NextResponse } from 'next/server'
import { checkFirebaseHealth, getGeminiConfiguredStatus } from '@/lib/runtime/health-checks'
import { getRuntimeStatusFromHealth } from '@/lib/runtime/mode'

export const dynamic = 'force-dynamic'

export async function GET() {
  const [firebase] = await Promise.all([checkFirebaseHealth()])
  const gemini = getGeminiConfiguredStatus()
  const status = getRuntimeStatusFromHealth(gemini, firebase)

  return NextResponse.json(status, {
    headers: {
      'Cache-Control': 'no-store',
    },
  })
}
