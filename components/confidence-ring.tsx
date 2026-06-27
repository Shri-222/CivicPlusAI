'use client'

interface ConfidenceRingProps {
  confidence: number // 0-100
  size?: 'sm' | 'md' | 'lg'
}

export function ConfidenceRing({
  confidence,
  size = 'md',
}: ConfidenceRingProps) {
  const sizeMap = {
    sm: { outer: 60, inner: 54, text: 'text-sm' },
    md: { outer: 100, inner: 90, text: 'text-xl' },
    lg: { outer: 140, inner: 128, text: 'text-3xl' },
  }

  const { outer, inner, text } = sizeMap[size]
  const circumference = 2 * Math.PI * (outer / 2 - 8)
  const strokeDashoffset =
    circumference - (confidence / 100) * circumference

  const getColor = (conf: number) => {
    if (conf >= 85) return '#10b981' // green
    if (conf >= 70) return '#3b82f6' // blue
    if (conf >= 50) return '#f59e0b' // amber
    return '#ef4444' // red
  }

  return (
    <div className="flex items-center justify-center">
      <svg
        width={outer}
        height={outer}
        viewBox={`0 0 ${outer} ${outer}`}
        className="transform -rotate-90"
      >
        {/* Background circle */}
        <circle
          cx={outer / 2}
          cy={outer / 2}
          r={outer / 2 - 8}
          fill="none"
          stroke="#334155"
          strokeWidth="3"
        />
        {/* Progress circle */}
        <circle
          cx={outer / 2}
          cy={outer / 2}
          r={outer / 2 - 8}
          fill="none"
          stroke={getColor(confidence)}
          strokeWidth="3"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 0.5s ease' }}
        />
      </svg>
      <div className="absolute flex flex-col items-center">
        <span className={`${text} font-bold text-white`}>{confidence}%</span>
        <span className="text-xs text-slate-400">Confidence</span>
      </div>
    </div>
  )
}
