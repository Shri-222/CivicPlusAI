'use client'

import { useEffect, useMemo } from 'react'
import { divIcon } from 'leaflet'
import {
  MapContainer,
  Marker,
  Popup,
  TileLayer,
  useMap,
} from 'react-leaflet'
import { CivicIssue } from '@/lib/firebase/issues'

interface IssueMapProps {
  issues: CivicIssue[]
  selectedIssueId?: string
  onSelectIssue: (issue: CivicIssue) => void
  heightClassName?: string
}

const safeCenters = [
  [16.70499, 74.24325],
  [16.7082, 74.251],
  [16.6995, 74.2385],
  [18.5204, 73.8567],
  [18.5089, 73.831],
  [18.5314, 73.8446],
] as const

function issuePosition(issue: CivicIssue, index: number) {
  if (typeof issue.location.lat === 'number' && typeof issue.location.lng === 'number') {
    return {
      lat: issue.location.lat,
      lng: issue.location.lng,
      approximate: false,
    }
  }

  const fallback = safeCenters[index % safeCenters.length]
  return {
    lat: fallback[0],
    lng: fallback[1],
    approximate: true,
  }
}

function markerColor(issue: CivicIssue, selected: boolean, approximate: boolean) {
  if (selected) return '#a78bfa'
  if (issue.status === 'resolved') return '#22c55e'
  if (issue.status === 'needs_review' || issue.status === 'rejected') return '#f59e0b'
  if (approximate) return '#94a3b8'
  if (issue.severity === 'critical') return '#ef4444'
  if (issue.severity === 'high') return '#f97316'
  if (issue.severity === 'medium') return '#eab308'
  return '#10b981'
}

function createMarker(color: string, selected: boolean) {
  const size = selected ? 24 : 18
  return divIcon({
    className: '',
    html: `<div class="civic-map-pin" style="width:${size}px;height:${size}px;background:${color};"></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  })
}

function FitSelected({
  lat,
  lng,
}: {
  lat: number | null
  lng: number | null
}) {
  const map = useMap()

  useEffect(() => {
    if (typeof lat === 'number' && typeof lng === 'number') {
      map.setView([lat, lng], Math.max(map.getZoom(), 14), { animate: true })
    }
  }, [lat, lng, map])

  return null
}

function ResizeMap() {
  const map = useMap()

  useEffect(() => {
    const invalidate = () => map.invalidateSize()
    const timer = window.setTimeout(invalidate, 100)
    const container = map.getContainer()
    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(invalidate)
        : null

    observer?.observe(container)
    window.addEventListener('resize', invalidate)

    return () => {
      window.clearTimeout(timer)
      observer?.disconnect()
      window.removeEventListener('resize', invalidate)
    }
  }, [map])

  return null
}

export function IssueMap({
  issues,
  selectedIssueId,
  onSelectIssue,
  heightClassName = 'h-[500px]',
}: IssueMapProps) {
  const plottedIssues = useMemo(
    () =>
      issues.map((issue, index) => ({
        issue,
        ...issuePosition(issue, index),
      })),
    [issues]
  )
  const selected = plottedIssues.find(({ issue }) => issue.id === selectedIssueId)
  const center = selected
    ? [selected.lat, selected.lng]
    : plottedIssues[0]
      ? [plottedIssues[0].lat, plottedIssues[0].lng]
      : [16.70499, 74.24325]

  return (
    <div
      className={`${heightClassName} min-h-72 overflow-hidden rounded-lg border border-slate-700 civic-leaflet-map`}
    >
      <MapContainer
        center={center as [number, number]}
        zoom={13}
        scrollWheelZoom
        className="h-full min-h-72"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <ResizeMap />
        {selected && <FitSelected lat={selected.lat} lng={selected.lng} />}
        {plottedIssues.map(({ issue, lat, lng, approximate }) => {
          const isSelected = issue.id === selectedIssueId
          return (
            <Marker
              key={issue.id}
              position={[lat, lng]}
              icon={createMarker(markerColor(issue, isSelected, approximate), isSelected)}
              eventHandlers={{
                click: () => onSelectIssue(issue),
              }}
            >
              <Popup>
                <div className="space-y-1 text-slate-900">
                  <p className="font-semibold">{issue.title}</p>
                  <p>{issue.location.address}</p>
                  {approximate && <p className="font-semibold">Approximate location</p>}
                </div>
              </Popup>
            </Marker>
          )
        })}
      </MapContainer>
    </div>
  )
}

export function isApproximateIssueLocation(issue: CivicIssue) {
  return typeof issue.location.lat !== 'number' || typeof issue.location.lng !== 'number'
}
