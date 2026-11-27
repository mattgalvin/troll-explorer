import { Anchor, Loader, Stack, Text, Title } from '@mantine/core'
import { Link, Navigate, useParams } from 'react-router'
import { useAlbumSummary } from '../api/trolls'
import { NewTrollForm } from '../components/NewTrollForm'
import { Problem } from '../components/Problem'

/** Step two: check the values filled in from the album, then save. */
export function ReviewTrollPage() {
  const { albumId = '' } = useParams()
  const summary = useAlbumSummary(albumId)

  if (summary.data?.troll_id != null) {
    return <Navigate to={`/trolls/${summary.data.troll_id}`} replace />
  }
  return (
    <Stack>
      <Anchor component={Link} to="/trolls/new">
        Choose a different album
      </Anchor>
      <Title order={1}>New troll</Title>
      {summary.isPending ? (
        <Stack align="flex-start">
          <Loader aria-label="Reading the album" />
          <Text>Reading the album. A large one can take a moment.</Text>
        </Stack>
      ) : !summary.data ? (
        <Problem error={summary.error} retry={() => void summary.refetch()} />
      ) : (
        <NewTrollForm key={summary.data.id} album={summary.data} />
      )}
    </Stack>
  )
}
