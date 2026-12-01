import 'leaflet/dist/leaflet.css'
import './map.css'
import { Anchor, Box, Center, Loader, Text } from '@mantine/core'
import { divIcon, latLngBounds } from 'leaflet'
import { useMemo, useState } from 'react'
import { MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import { Link } from 'react-router'
import Supercluster from 'supercluster'
import { directionsUrl } from '../api/describe'
import type { Cover } from '../api/trolls'
import { useMapSettings } from '../public/source'
import { LightroomImage } from './LightroomImage'
import { usePhotoShape } from './usePhotoShape'

const MAX_CLUSTER_ZOOM = 16

// Visited and unvisited differ in symbol and outline as well as colour
const pin = (visited: boolean) =>
  divIcon({
    className: visited ? 'troll-visited' : 'troll-unvisited',
    iconSize: [30, 42],
    iconAnchor: [15, 42],
    popupAnchor: [0, -38],
    html: `<svg width="30" height="42" viewBox="0 0 30 42" aria-hidden="true"><path d="M15 41C15 41 1 24 1 15a14 14 0 1 1 28 0c0 9-14 26-14 26Z" ${
      visited
        ? 'fill="#e8590c" stroke="#fff" stroke-width="2"/><path d="M8 15l5 5 9-10" fill="none" stroke="#fff" stroke-width="3.5"/>'
        : 'fill="#fff" stroke="#343a40" stroke-width="2" stroke-dasharray="4 3"/><text x="15" y="21" text-anchor="middle" font-size="17" font-weight="700" fill="#343a40">?</text>'
    }</svg>`,
  })
const icons = { visited: pin(true), unvisited: pin(false) }

const group = (count: number) =>
  divIcon({
    className: 'troll-group',
    iconSize: [38, 38],
    html: `<div style="width:38px;height:38px;border-radius:50%;background:#343a40;color:#fff;border:3px solid #fff;display:flex;align-items:center;justify-content:center;font-weight:700">${count}</div>`,
  })

export interface MapTroll {
  id: string | number
  name: string
  latitude: number
  longitude: number
  visited: boolean
  cover: Cover | null
  /** The page the popup links to */
  href: string
  note: string
}

function Clusters({ trolls }: { trolls: MapTroll[] }) {
  const map = useMap()
  const [zoom, setZoom] = useState(() => map.getZoom())
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) })

  const index = useMemo(() => {
    const built = new Supercluster<{ troll: MapTroll }>({
      radius: 50,
      maxZoom: MAX_CLUSTER_ZOOM,
    })
    return built.load(
      trolls.map((troll) => ({
        type: 'Feature',
        properties: { troll },
        geometry: { type: 'Point', coordinates: [troll.longitude, troll.latitude] },
      })),
    )
  }, [trolls])

  return index.getClusters([-180, -90, 180, 90], Math.round(zoom)).map((feature) => {
    const [longitude, latitude] = feature.geometry.coordinates
    if ('cluster' in feature.properties) {
      const { cluster_id: id, point_count: count } = feature.properties
      return (
        <Marker
          key={`group-${id}`}
          position={[latitude, longitude]}
          icon={group(count)}
          title={`${count} trolls. Select to zoom in.`}
          eventHandlers={{
            click: () => map.setView([latitude, longitude], index.getClusterExpansionZoom(id)),
          }}
        />
      )
    }
    const { troll } = feature.properties
    const state = troll.visited ? 'visited' : 'unvisited'
    return (
      <Marker
        key={troll.id}
        position={[latitude, longitude]}
        icon={icons[state]}
        title={`${troll.name} (${troll.visited ? 'visited' : 'not visited'})`}
      >
        <TrollPopup troll={troll} />
      </Marker>
    )
  })
}

function TrollPopup({ troll }: { troll: MapTroll }) {
  const shape = usePhotoShape(troll.cover?.width, troll.cover?.height)
  // As large as fits within 220 by 240, whichever way round the photo is
  const photoWidth = Math.round(Math.min(220, 240 * shape.ratio))
  const width = troll.cover ? Math.max(photoWidth, 160) : 160
  return (
    // A set width, so the popup is placed correctly before the photo arrives
    <Popup minWidth={width} maxWidth={width}>
      {troll.cover && (
        <Box w={photoWidth} mx="auto">
          <LightroomImage
            key={troll.cover.asset_id}
            assetId={troll.cover.asset_id}
            size="thumbnail2x"
            alt={`Cover photo of ${troll.name}`}
            ratio={shape.ratio}
            onShape={shape.onShape}
          />
        </Box>
      )}
      <Anchor component={Link} to={troll.href} fw={700}>
        {troll.name}
      </Anchor>
      <Text size="sm">{troll.note}</Text>
      <Anchor
        size="sm"
        href={directionsUrl(troll.latitude, troll.longitude)}
        target="_blank"
        rel="noreferrer"
      >
        Directions
      </Anchor>
    </Popup>
  )
}

/** All the given trolls, zoomed to fit them when first shown. */
export function TrollMap({ trolls, label }: { trolls: MapTroll[]; label: string }) {
  const settings = useMapSettings()
  const [bounds] = useState(() =>
    trolls.length ? latLngBounds(trolls.map((t) => [t.latitude, t.longitude])) : null,
  )
  if (!settings.data) {
    return (
      <Center h={480}>
        <Loader aria-label="Loading the map" />
      </Center>
    )
  }
  return (
    <Box h={480} style={{ isolation: 'isolate' }} role="group" aria-label={label}>
      <MapContainer
        {...(bounds
          ? { bounds, boundsOptions: { padding: [50, 50], maxZoom: 13 } }
          : { center: [30, 0] as [number, number], zoom: 2 })}
        style={{ height: '100%' }}
      >
        <TileLayer url={settings.data.map_tile_url} attribution={settings.data.map_attribution} />
        <Clusters trolls={trolls} />
      </MapContainer>
    </Box>
  )
}
