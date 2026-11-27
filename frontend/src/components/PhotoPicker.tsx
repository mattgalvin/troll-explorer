import { Badge, Button, Card, Checkbox, Group, SimpleGrid, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { describePhoto } from '../api/describe'
import type { Photo } from '../api/lightroom'
import { LightroomImage } from './LightroomImage'
import { PhotoViewer, type Viewed } from './PhotoViewer'

interface Props {
  photos: Photo[]
  /** In the order they were selected */
  selected: string[]
  cover: string | null
  onSelect: (selected: string[]) => void
  onCover: (id: string) => void
}

export function PhotoPicker({ photos, selected, cover, onSelect, onCover }: Props) {
  const [viewed, setViewed] = useState<Viewed | null>(null)
  const toggle = (id: string) =>
    onSelect(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id])

  if (photos.length === 0) return <Text>This album has no photos.</Text>

  return (
    <Stack gap="xs">
      <Text role="status" size="sm">
        {selected.length} of {photos.length} photos selected
      </Text>
      <SimpleGrid cols={{ base: 2, sm: 3, md: 4 }} spacing="xs">
        {photos.map((photo, index) => {
          const label = describePhoto(photo.captured_at, index + 1)
          const chosen = selected.includes(photo.id)
          return (
            <Card
              key={photo.id}
              withBorder
              padding="xs"
              style={chosen ? { borderColor: 'var(--mantine-primary-color-filled)' } : undefined}
            >
              <Card.Section>
                <LightroomImage
                  assetId={photo.id}
                  size="thumbnail2x"
                  alt={label}
                  height={160}
                  onClick={() => toggle(photo.id)}
                />
              </Card.Section>
              <Stack gap={6} mt="xs">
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
                    onClick={() => setViewed({ assetId: photo.id, label })}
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
            </Card>
          )
        })}
      </SimpleGrid>
      <PhotoViewer photo={viewed} onClose={() => setViewed(null)} />
    </Stack>
  )
}
