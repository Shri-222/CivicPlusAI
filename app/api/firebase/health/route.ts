import { NextResponse } from 'next/server'
import { checkFirebaseHealth } from '@/lib/runtime/health-checks'

export const dynamic = 'force-dynamic'

export async function GET() {
  const status = await checkFirebaseHealth()

  return NextResponse.json(
    {
      ...status,
      timestamp: new Date().toISOString(),
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  )
}
