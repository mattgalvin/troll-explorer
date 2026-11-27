import { Anchor, Button, Group, Loader, Stack, Text, Title } from '@mantine/core'
import { useForm } from '@mantine/form'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import type { Account } from '../api/account'
import {
  type AlbumSummary,
  type Troll,
  useAddVisit,
  useAlbumSummary,
  useTroll,
} from '../api/trolls'
import { AlbumChooser } from '../components/AlbumChooser'
import { dateRule } from '../components/formValues'
import { PhotoPicker } from '../components/PhotoPicker'
import { Problem } from '../components/Problem'
import { SaveFailure } from '../components/SaveFailure'
import { DateInput, StoryInputs } from '../components/TrollInputs'
import { usePhotoChoice } from '../components/usePhotoChoice'

function VisitForm({ troll, album }: { troll: Troll; album: AlbumSummary }) {
  const navigate = useNavigate()
  const add = useAddVisit(troll.id)
  const photos = usePhotoChoice()
  const form = useForm({
    initialValues: { visit_date: album.visit_date ?? '', title: '', story: '' },
    validate: { visit_date: dateRule },
  })

  return (
    <form
      noValidate
      onSubmit={form.onSubmit((values) =>
        add.mutate(
          {
            ...values,
            album_id: album.id,
            photo_ids: photos.selected,
            cover_photo_id: photos.cover,
          },
          { onSuccess: () => void navigate(`/trolls/${troll.id}`) },
        ),
      )}
    >
      <Stack>
        <Text>Album: {album.name}</Text>
        <DateInput form={form} />
        <Title order={2}>Photos</Title>
        <PhotoPicker photos={album.photos} {...photos} />
        <Title order={2}>Your visit (optional)</Title>
        <StoryInputs form={form} />
        <SaveFailure error={add.error} title="The visit was not saved" />
        <Group>
          <Button type="submit" loading={add.isPending}>
            Save draft visit
          </Button>
          <Button component={Link} to={`/trolls/${troll.id}`} variant="default">
            Cancel
          </Button>
        </Group>
      </Stack>
    </form>
  )
}

function Review({ troll, albumId }: { troll: Troll; albumId: string }) {
  const summary = useAlbumSummary(albumId)
  if (summary.isPending) return <Loader aria-label="Reading the album" />
  if (!summary.data) {
    return <Problem error={summary.error} retry={() => void summary.refetch()} />
  }
  if (summary.data.troll_id != null) {
    return <Navigate to={`/trolls/${summary.data.troll_id}`} replace />
  }
  return <VisitForm key={albumId} troll={troll} album={summary.data} />
}

/** A visit for a troll that has none: choose an album, then review. */
export function AddVisitPage({ account }: { account: Account }) {
  const { trollId = '', folderId, albumId } = useParams()
  const troll = useTroll(trollId)

  if (troll.isPending) return <Loader aria-label="Loading the troll" />
  if (!troll.data) return <Text role="alert">The troll could not be loaded.</Text>
  if (troll.data.visits.length > 0) return <Navigate to={`/trolls/${trollId}`} replace />
  const base = `/trolls/${troll.data.id}/visit`

  return (
    <Stack>
      <Anchor component={Link} to={albumId ? base : `/trolls/${troll.data.id}`}>
        {albumId ? 'Choose a different album' : 'Back to the troll'}
      </Anchor>
      <Title order={1}>Add visit: {troll.data.name}</Title>
      {albumId ? (
        <Review troll={troll.data} albumId={albumId} />
      ) : (
        <>
          <Text>Choose the Lightroom album with the photos of this visit.</Text>
          <AlbumChooser
            account={account}
            folderId={folderId}
            folderLink={(id) => `${base}/folders/${encodeURIComponent(id)}`}
            albumLink={(id) => `${base}/albums/${encodeURIComponent(id)}`}
          />
        </>
      )}
    </Stack>
  )
}
