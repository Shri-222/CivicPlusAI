'use client'

import { useEffect } from 'react'
import { divIcon } from 'leaflet'
import {
  MapContainer,
  Marker,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet'

export interface PickedLocation {
  lat: number
  lng: number
  address: string
  source: 'map'
}

interface LocationPickerProps {
  lat: number | null
  lng: number | null
  address?: string
  onChange: (location: PickedLocation) => void
}

const defaultCenter: [number, number] = [16.70499, 74.24325]

function markerIcon() {
  return divIcon({
    className: '',
    html: '<div class="civic-map-pin" style="width:18px;height:18px;background:#22d3ee;"></div>',
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  })
}

function formatMapAddress(lat: number, lng: number) {
  return `Map selected location (${lat.toFixed(5)}, ${lng.toFixed(5)})`
}

function PickerEvents({ onChange }: Pick<LocationPickerProps, 'onChange'>) {
  useMapEvents({
    click(event) {
      onChange({
        lat: event.latlng.lat,
        lng: event.latlng.lng,
        address: formatMapAddress(event.latlng.lat, event.latlng.lng),
        source: 'map',
      })
    },
  })

  return null
}

function Recenter({ lat, lng }: { lat: number | null; lng: number | null }) {
  const map = useMap()

  useEffect(() => {
    if (typeof lat === 'number' && typeof lng === 'number') {
      map.setView([lat, lng], Math.max(map.getZoom(), 15), { animate: true })
    }
  }, [lat, lng, map])

  return null
}

export function LocationPicker({
  lat,
  lng,
  address,
  onChange,
}: LocationPickerProps) {
  const center: [number, number] =
    typeof lat === 'number' && typeof lng === 'number'
      ? [lat, lng]
      : defaultCenter

  return (
    <div className="h-72 overflow-hidden rounded-lg border border-slate-700 civic-leaflet-map">
      <MapContainer center={center} zoom={14} scrollWheelZoom className="h-full">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <PickerEvents onChange={onChange} />
        <Recenter lat={lat} lng={lng} />
        {typeof lat === 'number' && typeof lng === 'number' && (
          <Marker position={[lat, lng]} icon={markerIcon()} title={address || 'Selected location'} />
        )}
      </MapContainer>
    </div>
  )
}
