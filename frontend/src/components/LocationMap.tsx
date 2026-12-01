import 'leaflet/dist/leaflet.css'
import './map.css'
import { Box, Center, Loader } from '@mantine/core'
import {
  divIcon,
  latLngBounds,
  type Marker as LeafletMarker,
  type Path as LeafletPath,
} from 'leaflet'
import { useEffect } from 'react'
import {
  CircleMarker,
  MapContainer,
  Marker,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from 'react-leaflet'
import type { Point } from '../api/location'
import { useMapSettings } from '../public/source'

interface Props {
  value: Point | null
  /** Without this the map only shows the place */
  onChange?: (point: Point) => void
  label: string
  /** Where photos were taken, shown as dots; the map starts zoomed to include them */
  photos?: (Point & { label: string })[]
  /** In pixels, or "fill" to take the height left in a column */
  height?: number | 'fill'
}

const LEAST_FILL = 300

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

/** Leaflet notices the window changing size, but not the space it has been given. */
function FollowSize() {
  const map = useMap()
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize())
    observer.observe(map.getContainer())
    return () => observer.disconnect()
  }, [map])
  return null
}

export function LocationMap({ value, onChange, label, photos = [], height = 360 }: Props) {
  const settings = useMapSettings()
  const fill = height === 'fill'
  const space = fill ? { flex: 1, minHeight: LEAST_FILL } : { height }
  if (!settings.data) {
    return (
      <Center style={space}>
        <Loader aria-label="Loading the map" />
      </Center>
    )
  }
  return (
    // "isolation" keeps Leaflet's layers below menus and dialogs
    <Box
      style={{ ...space, position: 'relative', isolation: 'isolate' }}
      role="group"
      aria-label={label}
    >
      <MapContainer
        {...(value && photos.length > 0
          ? {
              bounds: latLngBounds(
                [value, ...photos].map((p) => [p.latitude, p.longitude] as [number, number]),
              ),
              boundsOptions: { padding: [30, 30] as [number, number], maxZoom: 16 },
            }
          : {
              center: (value ? [value.latitude, value.longitude] : [30, 0]) as [number, number],
              zoom: value ? 15 : 2,
            })}
        // Placed over its space when filling, which has no fixed height to take a share of
        style={fill ? { position: 'absolute', inset: 0 } : { height: '100%' }}
        scrollWheelZoom={false}
      >
        <TileLayer url={settings.data.map_tile_url} attribution={settings.data.map_attribution} />
        <Behaviour value={value} onChange={onChange} />
        <FollowSize />
        {photos.map((photo) => (
          <CircleMarker
            key={photo.label}
            center={[photo.latitude, photo.longitude]}
            radius={5}
            pathOptions={{ color: '#1c7ed6', fillOpacity: 0.8 }}
            // The dot can take keyboard focus, so it needs a name of its own
            eventHandlers={{
              add: (event) => {
                const dot = (event.target as LeafletPath).getElement()
                dot?.setAttribute('role', 'img')
                dot?.setAttribute('aria-label', `Where taken: ${photo.label}`)
              },
            }}
          >
            <Tooltip>{photo.label}</Tooltip>
          </CircleMarker>
        ))}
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
