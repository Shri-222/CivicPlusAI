import { NextResponse } from 'next/server'
import { getFirebaseConfigStatus, hasGeminiKey } from '@/lib/runtime/mode'

export const dynamic = 'force-dynamic'

export async function GET() {
  return NextResponse.json(
    {
      ...getFirebaseConfigStatus(),
      geminiApiKey: hasGeminiKey(),
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  )
}
