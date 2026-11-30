import { Anchor, Group, Stack, Text, Title } from '@mantine/core'
import { useState } from 'react'
import Markdown from 'react-markdown'
import { directionsUrl } from '../api/describe'
import type { PublicVisit } from '../public/source'
import { LocationMap } from './LocationMap'
import { PhotoRows, PhotoTile } from './PhotoRows'
import { PhotoViewer } from './PhotoViewer'

/** A visit as signed-out visitors see it. Also used for the owner's preview. */
export function PublicVisitView({ visit }: { visit: PublicVisit }) {
  const [viewed, setViewed] = useState<number | null>(null)
  const { troll, photos } = visit
  const place = [troll.region, troll.country].filter(Boolean).join(', ')
  const label = (index: number) => `Photo ${index + 1} of ${troll.name}`
  const located = photos.flatMap((photo, index) =>
    photo.latitude === null || photo.longitude === null
      ? []
      : [{ latitude: photo.latitude, longitude: photo.longitude, label: label(index) }],
  )

  return (
    <Stack>
      <div>
        <Title order={1}>{troll.name}</Title>
        {place && <Text size="lg">{place}</Text>}
        <Text c="dimmed">
          Visited {visit.visit_date}
          {visit.author ? ` by ${visit.author}` : ''}
        </Text>
      </div>
      {visit.title && <Title order={2}>{visit.title}</Title>}
      {/* react-markdown ignores raw HTML; images are left out so a story cannot load other sites */}
      {visit.story && <Markdown disallowedElements={['img']}>{visit.story}</Markdown>}
      <PhotoRows>
        {photos.map((photo, index) => (
          <PhotoTile
            key={photo.id}
            assetId={photo.id}
            size="640"
            alt={label(index)}
            width={photo.width}
            height={photo.height}
            rowHeight={240}
            onClick={() => setViewed(index)}
          >
            {photo.caption && (
              <Text size="sm" mt={4} mb="xs">
                {photo.caption}
              </Text>
            )}
          </PhotoTile>
        ))}
      </PhotoRows>
      <PhotoViewer
        photos={photos.map((photo, index) => ({
          assetId: photo.id,
          label: label(index),
          caption: photo.caption,
          width: photo.width,
          height: photo.height,
        }))}
        index={viewed}
        onIndex={setViewed}
        onClose={() => setViewed(null)}
      />

      <Title order={2}>The troll</Title>
      {troll.description && <Text style={{ whiteSpace: 'pre-wrap' }}>{troll.description}</Text>}
      <Group gap="lg">
        <Text>By Thomas Dambo</Text>
        {troll.year_built && <Text>Built {troll.year_built}</Text>}
        {troll.status !== 'unknown' && <Text tt="capitalize">{troll.status}</Text>}
        {troll.official_url && /^https?:\/\//i.test(troll.official_url) && (
          <Anchor href={troll.official_url} target="_blank" rel="noreferrer">
            Official page
          </Anchor>
        )}
      </Group>
      <LocationMap label={`Location of ${troll.name}`} value={troll} photos={located} />
      <Group>
        <Text size="sm" c="dimmed">
          Troll: {troll.latitude}, {troll.longitude}
          {located.length > 0 ? '. Dots show where photos were taken.' : ''}
        </Text>
        <Anchor
          size="sm"
          href={directionsUrl(troll.latitude, troll.longitude)}
          target="_blank"
          rel="noreferrer"
        >
          Directions
        </Anchor>
      </Group>
    </Stack>
  )
}
