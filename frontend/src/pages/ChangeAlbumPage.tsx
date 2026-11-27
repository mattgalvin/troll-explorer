import { Anchor, Button, Group, Loader, Stack, Text, Title } from '@mantine/core'
import { Link, useNavigate, useParams } from 'react-router'
import type { Account } from '../api/account'
import { useChangeAlbum, useVisit, type VisitPage } from '../api/trolls'
import { AlbumChooser } from '../components/AlbumChooser'
import { SaveFailure } from '../components/SaveFailure'

function Confirm({ visit, albumId }: { visit: VisitPage; albumId: string }) {
  const navigate = useNavigate()
  const change = useChangeAlbum(visit.id)
  const count = visit.photos.length
  const back = `/visits/${visit.id}/edit`
  return (
    <Stack>
      <Text>
        {count === 0
          ? 'Use this album for the visit?'
          : `Changing the album removes the ${count} selected ${count === 1 ? 'photo' : 'photos'} and captions from this visit. Lightroom is not changed.`}
      </Text>
      <SaveFailure error={change.error} title="The album was not changed" />
      <Group>
        <Button
          loading={change.isPending}
          onClick={() => change.mutate(albumId, { onSuccess: () => void navigate(back) })}
        >
          Change album
        </Button>
        <Button component={Link} to={back} variant="default">
          Cancel
        </Button>
      </Group>
    </Stack>
  )
}

export function ChangeAlbumPage({ account }: { account: Account }) {
  const { visitId = '', folderId, albumId } = useParams()
  const visit = useVisit(visitId)

  if (visit.isPending) return <Loader aria-label="Loading the visit" />
  if (!visit.data) return <Text role="alert">The visit could not be loaded.</Text>
  const base = `/visits/${visit.data.id}/album`

  return (
    <Stack>
      <Anchor component={Link} to={`/visits/${visit.data.id}/edit`}>
        Back to the visit
      </Anchor>
      <Title order={1}>Change album: {visit.data.troll_name}</Title>
      {albumId ? (
        <Confirm visit={visit.data} albumId={albumId} />
      ) : (
        <AlbumChooser
          account={account}
          folderId={folderId}
          folderLink={(id) => `${base}/folders/${encodeURIComponent(id)}`}
          albumLink={(id) => `${base}/confirm/${encodeURIComponent(id)}`}
        />
      )}
    </Stack>
  )
}
