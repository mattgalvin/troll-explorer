import { Alert, Anchor, Badge, Group, Loader, SimpleGrid, Stack, Text, Title } from '@mantine/core'
import { useState } from 'react'
import Markdown from 'react-markdown'
import { useParams } from 'react-router'
import { describePhoto } from '../api/describe'
import { useTroll, type Visit } from '../api/trolls'
import { LightroomImage } from '../components/LightroomImage'
import { LocationMap } from '../components/LocationMap'
import { PhotoViewer, type Viewed } from '../components/PhotoViewer'

function VisitSection({ visit, onView }: { visit: Visit; onView: (photo: Viewed) => void }) {
  return (
    <Stack>
      <Group>
        <Title order={2}>{visit.title ?? 'Visit'}</Title>
        <Badge variant="light">{visit.state === 'draft' ? 'Draft' : 'Published'}</Badge>
      </Group>
      <Text>Visited {visit.visit_date}</Text>
      {/* react-markdown ignores raw HTML; images are left out so a story cannot load other sites */}
      {visit.story && <Markdown disallowedElements={['img']}>{visit.story}</Markdown>}
      <SimpleGrid cols={{ base: 2, sm: 3, md: 4 }} spacing="xs">
        {visit.photos.map((photo, index) => {
          const label =
            describePhoto(photo.captured_at, index + 1) + (photo.is_cover ? ' (cover)' : '')
          return (
            <LightroomImage
              key={photo.id}
              assetId={photo.asset_id}
              size="640"
              alt={label}
              height={180}
              onClick={() => onView({ assetId: photo.asset_id, label })}
            />
          )
        })}
      </SimpleGrid>
    </Stack>
  )
}

export function TrollPage() {
  const { trollId = '' } = useParams()
  const query = useTroll(trollId)
  const [viewed, setViewed] = useState<Viewed | null>(null)

  if (query.isPending) return <Loader aria-label="Loading the troll" />
  if (!query.data) {
    return (
      <Alert color="red" title="The troll could not be shown">
        It may not exist, or the server could not be reached.
      </Alert>
    )
  }
  const troll = query.data
  const place = [troll.region, troll.country].filter(Boolean).join(', ')

  return (
    <Stack>
      <Title order={1}>{troll.name}</Title>
      {place && <Text>{place}</Text>}
      <Group gap="lg">
        {troll.year_built && <Text>Built {troll.year_built}</Text>}
        {troll.status !== 'unknown' && <Text tt="capitalize">{troll.status}</Text>}
        {/* Only web addresses are linked */}
        {troll.official_url && /^https?:\/\//i.test(troll.official_url) && (
          <Anchor href={troll.official_url} target="_blank" rel="noreferrer">
            Official page
          </Anchor>
        )}
      </Group>
      {troll.description && <Text style={{ whiteSpace: 'pre-wrap' }}>{troll.description}</Text>}
      <LocationMap label={`Location of ${troll.name}`} value={troll} />
      <Text size="sm" c="dimmed">
        {troll.latitude}, {troll.longitude}
      </Text>
      {troll.visits.map((visit) => (
        <VisitSection key={visit.id} visit={visit} onView={setViewed} />
      ))}
      <PhotoViewer photo={viewed} onClose={() => setViewed(null)} />
    </Stack>
  )
}
