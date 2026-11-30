import { Stack, Text, Title } from '@mantine/core'
import { useState } from 'react'
import Markdown from 'react-markdown'
import type { PublicVisit } from '../public/source'
import { PhotoRows, PhotoTile } from './PhotoRows'
import { PhotoViewer } from './PhotoViewer'
import { TrollHeader } from './TrollHeader'

/** A visit as signed-out visitors see it. Also used for the owner's preview. */
export function PublicVisitView({ visit }: { visit: PublicVisit }) {
  const [viewed, setViewed] = useState<number | null>(null)
  const { troll, photos } = visit
  const label = (index: number) => `Photo ${index + 1} of ${troll.name}`
  const located = photos.flatMap((photo, index) =>
    photo.latitude === null || photo.longitude === null
      ? []
      : [{ latitude: photo.latitude, longitude: photo.longitude, label: label(index) }],
  )

  return (
    <Stack>
      <TrollHeader visit={visit} photos={located} />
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
    </Stack>
  )
}
