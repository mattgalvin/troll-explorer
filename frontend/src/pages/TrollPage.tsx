import { Alert, Anchor, Button, Group, Loader, Stack, Text, Title } from '@mantine/core'
import { useState } from 'react'
import Markdown from 'react-markdown'
import { Link, useNavigate, useParams } from 'react-router'
import { describePhoto, directionsUrl } from '../api/describe'
import {
  type Troll,
  useDeleteTroll,
  useMissingPhotos,
  useSetTrollLocation,
  useTroll,
  type Visit,
} from '../api/trolls'
import { ConfirmDelete } from '../components/ConfirmDelete'
import { PhotoRows, PhotoTile } from '../components/PhotoRows'
import { LocationMap } from '../components/LocationMap'
import { PhotoViewer } from '../components/PhotoViewer'
import { PublishControls } from '../components/PublishControls'
import { TrollLocationAction } from '../components/TrollLocationAction'

function VisitSection({ troll, visit }: { troll: Troll; visit: Visit }) {
  const place = useSetTrollLocation(troll.id)
  const [viewed, setViewed] = useState<number | null>(null)
  const label = (index: number) =>
    describePhoto(visit.photos[index].captured_at, index + 1) +
    (visit.photos[index].is_cover ? ' (cover)' : '')
  const missing = useMissingPhotos(visit.id)
  const gone = new Set(
    missing.data ?? visit.photos.filter((p) => !p.available).map((p) => p.asset_id),
  )
  return (
    <Stack>
      <Group>
        <Title order={2}>{visit.title ?? 'Visit'}</Title>
        <Button component={Link} to={`/visits/${visit.id}/edit`} variant="default">
          Edit visit
        </Button>
      </Group>
      <PublishControls visitId={visit.id} state={visit.state} photoCount={visit.photos.length} />
      <Text>Visited {visit.visit_date}</Text>
      {/* react-markdown ignores raw HTML; images are left out so a story cannot load other sites */}
      {visit.story && <Markdown disallowedElements={['img']}>{visit.story}</Markdown>}
      {gone.size > 0 && (
        <Alert color="yellow" title="Some photos are missing">
          {gone.size} of this visit's photos can no longer be found in Lightroom. Edit the visit to
          remove them.
        </Alert>
      )}
      <PhotoRows>
        {visit.photos.map((photo, index) => {
          return (
            <PhotoTile
              key={photo.id}
              assetId={photo.asset_id}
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
          )
        })}
      </PhotoRows>
      <PhotoViewer
        photos={visit.photos.map((photo, index) => ({
          assetId: photo.asset_id,
          label: label(index),
          caption: photo.caption,
          width: photo.width,
          height: photo.height,
        }))}
        index={viewed}
        onIndex={setViewed}
        actions={(index) => (
          <Group>
            <TrollLocationAction
              photo={visit.photos[index]}
              label={label(index)}
              troll={troll}
              onSet={place.mutate}
              pending={place.isPending}
              size="compact-md"
            />
            {place.isError && (
              <Text c="red" size="sm" role="alert">
                The troll was not moved. Try again.
              </Text>
            )}
          </Group>
        )}
        onClose={() => setViewed(null)}
      />
    </Stack>
  )
}

/** Only offered once the troll has no visit. */
function Unvisited({ troll }: { troll: Troll }) {
  const navigate = useNavigate()
  const remove = useDeleteTroll(troll.id)
  return (
    <Stack align="flex-start">
      <Text>You have not recorded a visit to this troll.</Text>
      <Group>
        <Button component={Link} to={`/trolls/${troll.id}/visit`}>
          Add visit
        </Button>
        <ConfirmDelete
          label="Delete troll"
          explanation={`${troll.name} is removed from your trolls. Nothing in Lightroom changes.`}
          pending={remove.isPending}
          error={remove.error}
          onConfirm={() => remove.mutate(undefined, { onSuccess: () => void navigate('/trolls') })}
        />
      </Group>
    </Stack>
  )
}

export function TrollPage() {
  const { trollId = '' } = useParams()
  const query = useTroll(trollId)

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
      <Group justify="space-between">
        <Title order={1}>{troll.name}</Title>
        <Button component={Link} to={`/trolls/${troll.id}/edit`} variant="default">
          Edit troll
        </Button>
      </Group>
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
      <Group>
        <Text size="sm" c="dimmed">
          {troll.latitude}, {troll.longitude}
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
      {troll.visits.length === 0 && <Unvisited troll={troll} />}
      {troll.visits.map((visit) => (
        <VisitSection key={visit.id} troll={troll} visit={visit} />
      ))}
    </Stack>
  )
}
