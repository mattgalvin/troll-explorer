import 'leaflet/dist/leaflet.css'
import { Box, Center, Loader } from '@mantine/core'
import { divIcon, type Marker as LeafletMarker } from 'leaflet'
import { useEffect } from 'react'
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import { useMapSettings } from '../api/trolls'

export interface Point {
  latitude: number
  longitude: number
}

interface Props {
  value: Point | null
  /** Without this the map only shows the place */
  onChange?: (point: Point) => void
  label: string
}

// Leaflet's default marker images do not survive bundling, so the pin is drawn here
const pin = divIcon({
  className: '',
  iconSize: [30, 42],
  iconAnchor: [15, 42],
  html: '<svg width="30" height="42" viewBox="0 0 30 42" aria-hidden="true"><path d="M15 41C15 41 1 24 1 15a14 14 0 1 1 28 0c0 9-14 26-14 26Z" fill="#e8590c" stroke="#fff" stroke-width="2"/><circle cx="15" cy="15" r="5" fill="#fff"/></svg>',
})

const round = (value: number) => Math.round(value * 1e6) / 1e6

function Behaviour({ value, onChange }: Pick<Props, 'value' | 'onChange'>) {
  const map = useMap()
  useMapEvents({
    click: (event) => {
      const place = event.latlng.wrap()
      onChange?.({ latitude: round(place.lat), longitude: round(place.lng) })
    },
  })
  const latitude = value?.latitude
  const longitude = value?.longitude
  // Follow the pin when it is moved out of view, such as by typing coordinates
  useEffect(() => {
    if (latitude === undefined || longitude === undefined) return
    if (!map.getBounds().contains([latitude, longitude])) {
      map.setView([latitude, longitude], Math.max(map.getZoom(), 14))
    }
  }, [map, latitude, longitude])
  return null
}

export function LocationMap({ value, onChange, label }: Props) {
  const settings = useMapSettings()
  if (!settings.data) {
    return (
      <Center h={360}>
        <Loader aria-label="Loading the map" />
      </Center>
    )
  }
  return (
    // "isolation" keeps Leaflet's layers below menus and dialogs
    <Box h={360} style={{ isolation: 'isolate' }} role="group" aria-label={label}>
      <MapContainer
        center={value ? [value.latitude, value.longitude] : [30, 0]}
        zoom={value ? 15 : 2}
        style={{ height: '100%' }}
        scrollWheelZoom={false}
      >
        <TileLayer url={settings.data.map_tile_url} attribution={settings.data.map_attribution} />
        <Behaviour value={value} onChange={onChange} />
        {value && (
          <Marker
            position={[value.latitude, value.longitude]}
            icon={pin}
            title={label}
            draggable={onChange !== undefined}
            keyboard={onChange !== undefined}
            eventHandlers={{
              dragend: (event) => {
                const place = (event.target as LeafletMarker).getLatLng().wrap()
                onChange?.({ latitude: round(place.lat), longitude: round(place.lng) })
              },
            }}
          />
        )}
      </MapContainer>
    </Box>
  )
}
