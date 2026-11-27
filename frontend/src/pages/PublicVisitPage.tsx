import { Alert, Anchor, Button, Loader, Stack } from '@mantine/core'
import { Link, useParams } from 'react-router'
import { ApiError } from '../api/client'
import { publicImageUrl, usePublicVisit } from '../api/public'
import { ImageSource } from '../components/ImageSource'
import { PublicVisitView } from '../components/PublicVisitView'

export function PublicVisitPage() {
  const { visitId = '' } = useParams()
  const query = usePublicVisit(visitId)
  const missing = query.error instanceof ApiError && query.error.status === 404

  return (
    <Stack>
      <Anchor component={Link} to="/">
        All visits
      </Anchor>
      {query.isPending ? (
        <Loader aria-label="Loading the visit" />
      ) : missing ? (
        <Alert color="yellow" title="Visit not found">
          It may have been removed or is no longer published.
        </Alert>
      ) : !query.data ? (
        <Alert color="red" title="The visit could not be loaded">
          <Button size="compact-sm" variant="default" onClick={() => void query.refetch()}>
            Try again
          </Button>
        </Alert>
      ) : (
        <ImageSource.Provider value={publicImageUrl}>
          <PublicVisitView key={query.data.id} visit={query.data} />
        </ImageSource.Provider>
      )}
    </Stack>
  )
}
