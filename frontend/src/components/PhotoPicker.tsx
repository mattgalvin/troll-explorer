import { Badge, Button, Checkbox, Group, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { describePhoto } from '../api/describe'
import type { Photo } from '../api/lightroom'
import { PhotoRows, PhotoTile } from './PhotoRows'
import { PhotoViewer } from './PhotoViewer'

interface Props {
  photos: Photo[]
  /** In the order they were selected */
  selected: string[]
  cover: string | null
  onSelect: (selected: string[]) => void
  onCover: (id: string) => void
}

export function PhotoPicker({ photos, selected, cover, onSelect, onCover }: Props) {
  const [viewed, setViewed] = useState<number | null>(null)
  const toggle = (id: string) =>
    onSelect(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id])

  if (photos.length === 0) return <Text>This album has no photos.</Text>

  return (
    <Stack gap="xs">
      <Text role="status" size="sm">
        {selected.length} of {photos.length} photos selected
      </Text>
      <PhotoRows>
        {photos.map((photo, index) => {
          const label = describePhoto(photo.captured_at, index + 1)
          const chosen = selected.includes(photo.id)
          return (
            <PhotoTile
              key={photo.id}
              assetId={photo.id}
              size="thumbnail2x"
              alt={label}
              width={photo.width}
              height={photo.height}
              rowHeight={240}
              selected={chosen}
              onClick={() => toggle(photo.id)}
            >
              <Stack gap={6} mt={6} mb="xs">
                <Checkbox
                  checked={chosen}
                  onChange={() => toggle(photo.id)}
                  label="Include"
                  aria-label={`Include ${label}`}
                />
                <Group gap={6}>
                  <Button
                    size="compact-xs"
                    variant="default"
                    aria-label={`View ${label}`}
                    onClick={() => setViewed(index)}
                  >
                    View
                  </Button>
                  {photo.id === cover && <Badge>Cover</Badge>}
                  {chosen && photo.id !== cover && (
                    <Button
                      size="compact-xs"
                      variant="subtle"
                      aria-label={`Make ${label} the cover`}
                      onClick={() => onCover(photo.id)}
                    >
                      Make cover
                    </Button>
                  )}
                </Group>
              </Stack>
            </PhotoTile>
          )
        })}
      </PhotoRows>
      <PhotoViewer
        photos={photos.map((photo, index) => ({
          assetId: photo.id,
          label: describePhoto(photo.captured_at, index + 1),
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
