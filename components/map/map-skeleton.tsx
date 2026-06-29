interface MapSkeletonProps {
  heightClassName?: string
}

export function MapSkeleton({ heightClassName = 'h-96' }: MapSkeletonProps) {
  return (
    <div
      className={`${heightClassName} w-full animate-pulse rounded-lg border border-slate-800 bg-slate-900/70`}
      aria-label="Loading map"
    >
      <div className="h-full w-full bg-[linear-gradient(135deg,rgba(15,23,42,0.9),rgba(30,41,59,0.55)),repeating-linear-gradient(0deg,transparent,transparent_31px,rgba(148,163,184,0.08)_32px),repeating-linear-gradient(90deg,transparent,transparent_31px,rgba(148,163,184,0.08)_32px)]" />
    </div>
  )
}
