import {
  Badge,
  Button,
  Card,
  Group,
  Loader,
  Radio,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core'
import { useState } from 'react'
import { describePhoto } from '../api/describe'
import {
  useAlbumSummary,
  useMissingPhotos,
  useSavePhotos,
  useSetTrollLocation,
  type VisitPage,
  type VisitPhoto,
} from '../api/trolls'
import { PhotoRows, PhotoThumb, PhotoTile } from './PhotoRows'
import { Problem } from './Problem'
import { SaveFailure } from './SaveFailure'
import { TrollLocationAction } from './TrollLocationAction'

interface Chosen {
  asset_id: string
  caption: string
  captured_at: string | null
}

type Details = Pick<VisitPhoto, 'width' | 'height' | 'latitude' | 'longitude'>

/** Captions, order, cover, removal and additions for a visit's photos, saved together. */
export function PhotoEditor({ visit }: { visit: VisitPage }) {
  const album = useAlbumSummary(visit.album_id)
  const missing = useMissingPhotos(visit.id)
  const save = useSavePhotos(visit.id)
  const place = useSetTrollLocation(visit.troll_id)
  const [photos, setPhotos] = useState<Chosen[]>(() =>
    visit.photos.map((p) => ({
      asset_id: p.asset_id,
      caption: p.caption ?? '',
      captured_at: p.captured_at,
    })),
  )
  const [chosenCover, setCover] = useState(visit.photos.find((p) => p.is_cover)?.asset_id ?? null)
  const [changed, setChanged] = useState(false)

  const cover = photos.some((p) => p.asset_id === chosenCover)
    ? chosenCover
    : (photos[0]?.asset_id ?? null)
  const gone = new Set(
    missing.data ?? visit.photos.filter((p) => !p.available).map((p) => p.asset_id),
  )
  // The album is current; the visit's own record covers photos that have left it
  const details = new Map<string, Details>([
    ...visit.photos.map((p) => [p.asset_id, p] as const),
    ...(album.data?.photos ?? []).map((p) => [p.id, p] as const),
  ])
  const troll = { latitude: visit.troll_latitude, longitude: visit.troll_longitude }
  const inAlbum = album.data && new Set(album.data.photos.map((p) => p.id))
  const additions = (album.data?.photos ?? []).filter(
    (p) => !photos.some((chosen) => chosen.asset_id === p.id),
  )

  const edit = (next: Chosen[]) => {
    setPhotos(next)
    setChanged(true)
    save.reset()
  }
  const move = (from: number, by: number) => {
    const next = [...photos]
    const [photo] = next.splice(from, 1)
    next.splice(from + by, 0, photo)
    edit(next)
  }

  return (
    <Stack>
      <Title order={2}>Photos</Title>
      {missing.isError && (
        <Text size="sm" c="dimmed">
          Lightroom could not be asked whether every photo is still there.
        </Text>
      )}
      {photos.length === 0 && <Text>No photos selected.</Text>}
      <Stack component="ol" p={0} m={0} gap="xs">
        {photos.map((photo, index) => {
          const label = describePhoto(photo.captured_at, index + 1)
          return (
            <Card key={photo.asset_id} component="li" withBorder style={{ listStyle: 'none' }}>
              <Group align="flex-start" wrap="nowrap">
                <PhotoThumb
                  assetId={photo.asset_id}
                  alt={label}
                  height={120}
                  photoWidth={details.get(photo.asset_id)?.width}
                  photoHeight={details.get(photo.asset_id)?.height}
                />
                <Stack gap={6} flex={1}>
                  {gone.has(photo.asset_id) ? (
                    <Badge color="red">Not available in Lightroom</Badge>
                  ) : (
                    inAlbum &&
                    !inAlbum.has(photo.asset_id) && (
                      <Badge color="yellow">No longer in this album</Badge>
                    )
                  )}
                  <TextInput
                    label={`Caption for photo ${index + 1}`}
                    maxLength={500}
                    value={photo.caption}
                    onChange={(event) => {
                      const caption = event.currentTarget.value
                      edit(photos.map((p, i) => (i === index ? { ...p, caption } : p)))
                    }}
                  />
                  <Group gap="xs">
                    <Radio
                      name="cover"
                      label="Cover"
                      aria-label={`Photo ${index + 1} is the cover`}
                      checked={photo.asset_id === cover}
                      onChange={() => {
                        setCover(photo.asset_id)
                        setChanged(true)
                        save.reset()
                      }}
                    />
                    <Button
                      size="compact-sm"
                      variant="default"
                      disabled={index === 0}
                      aria-label={`Move photo ${index + 1} up`}
                      onClick={() => move(index, -1)}
                    >
                      Up
                    </Button>
                    <Button
                      size="compact-sm"
                      variant="default"
                      disabled={index === photos.length - 1}
                      aria-label={`Move photo ${index + 1} down`}
                      onClick={() => move(index, 1)}
                    >
                      Down
                    </Button>
                    <TrollLocationAction
                      photo={details.get(photo.asset_id)}
                      label={`photo ${index + 1}`}
                      troll={troll}
                      onSet={place.mutate}
                      pending={place.isPending}
                      size="compact-sm"
                    />
                    <Button
                      size="compact-sm"
                      variant="subtle"
                      color="red"
                      aria-label={`Remove photo ${index + 1}`}
                      onClick={() => edit(photos.filter((_, i) => i !== index))}
                    >
                      Remove
                    </Button>
                  </Group>
                </Stack>
              </Group>
            </Card>
          )
        })}
      </Stack>

      <SaveFailure error={place.error} title="The troll was not moved" />
      <Text role="status" size="sm">
        {place.isSuccess ? 'Troll location saved' : ''}
      </Text>
      <SaveFailure error={save.error} title="The photos were not saved" />
      <Group>
        <Button
          loading={save.isPending}
          disabled={!changed}
          onClick={() =>
            save.mutate(
              {
                photos: photos.map(({ asset_id, caption }) => ({ asset_id, caption })),
                cover_asset_id: cover,
              },
              { onSuccess: () => setChanged(false) },
            )
          }
        >
          Save photos
        </Button>
        <Text role="status" size="sm">
          {save.isSuccess && !changed ? 'Photos saved' : changed ? 'Unsaved photo changes' : ''}
        </Text>
      </Group>

      <Title order={3}>Add from the album</Title>
      {album.isPending ? (
        <Loader aria-label="Reading the album" />
      ) : !album.data ? (
        <Problem error={album.error} retry={() => void album.refetch()} />
      ) : additions.length === 0 ? (
        <Text>Every photo in the album is already on this visit.</Text>
      ) : (
        <PhotoRows>
          {additions.map((photo, index) => {
            const label = `album ${describePhoto(photo.captured_at, index + 1)}`
            return (
              <PhotoTile
                key={photo.id}
                assetId={photo.id}
                size="thumbnail2x"
                alt={label}
                width={photo.width}
                height={photo.height}
                rowHeight={160}
              >
                <Button
                  mt={6}
                  mb="xs"
                  size="compact-sm"
                  variant="default"
                  aria-label={`Add ${label}`}
                  onClick={() =>
                    edit([
                      ...photos,
                      { asset_id: photo.id, caption: '', captured_at: photo.captured_at },
                    ])
                  }
                >
                  Add
                </Button>
              </PhotoTile>
            )
          })}
        </PhotoRows>
      )}
    </Stack>
  )
}
