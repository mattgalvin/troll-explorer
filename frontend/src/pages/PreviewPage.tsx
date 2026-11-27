import { Alert, Anchor, Loader, Stack, Text } from '@mantine/core'
import { Link, useParams } from 'react-router'
import { imageUrl } from '../api/lightroom'
import { usePreview } from '../api/public'
import { ImageSource } from '../components/ImageSource'
import { PublicVisitView } from '../components/PublicVisitView'
import { PublishControls } from '../components/PublishControls'

export function PreviewPage() {
  const { visitId = '' } = useParams()
  const query = usePreview(visitId)

  if (query.isPending) return <Loader aria-label="Loading the preview" />
  if (!query.data) return <Text role="alert">The preview could not be loaded.</Text>
  const { visit, state, assets } = query.data

  return (
    <Stack>
      <Anchor component={Link} to={`/visits/${visitId}/edit`}>
        Edit this visit
      </Anchor>
      <Alert title="Preview: this is what visitors will see">
        <PublishControls
          visitId={visitId}
          state={state}
          photoCount={visit.photos.length}
          showPreview={false}
        />
      </Alert>
      {/* Drafts are not public, so the owner's own image route is used */}
      <ImageSource.Provider value={(id, size) => imageUrl(assets[id], size)}>
        <PublicVisitView visit={visit} />
      </ImageSource.Provider>
    </Stack>
  )
}
