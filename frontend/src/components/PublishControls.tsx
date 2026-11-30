import { Anchor, Badge, Button, Group, Modal, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router'
import { usePublish, useUnpublish } from '../api/trolls'
import { SaveFailure } from './SaveFailure'

interface Props {
  visitId: string
  state: string
  photoCount: number
  /** Not offered on the preview page itself */
  showPreview?: boolean
}

export function PublishControls({ visitId, state, photoCount, showPreview = true }: Props) {
  const publish = usePublish(visitId)
  const unpublish = useUnpublish(visitId)
  const [confirming, setConfirming] = useState(false)
  const published = state === 'published'

  return (
    <Stack gap="xs">
      <Group>
        <Badge variant="light">{published ? 'Published' : 'Draft'}</Badge>
        {showPreview && (
          <Button component={Link} to={`/visits/${visitId}/preview`} variant="default">
            Preview
          </Button>
        )}
        {published ? (
          <>
            <Anchor component={Link} to={`/gallery/${visitId}`}>
              Public page
            </Anchor>
            <Button
              variant="default"
              loading={unpublish.isPending}
              onClick={() => unpublish.mutate(undefined)}
            >
              Unpublish
            </Button>
          </>
        ) : (
          <Button disabled={photoCount === 0} onClick={() => setConfirming(true)}>
            Publish
          </Button>
        )}
      </Group>
      {published && (
        <Text size="sm" c="dimmed">
          Edits, and unpublishing, reach the website the next time you publish the site.
        </Text>
      )}
      {!published && photoCount === 0 && (
        <Text size="sm" c="dimmed">
          Add at least one photo to publish this visit.
        </Text>
      )}
      <SaveFailure error={unpublish.error} title="Still published" />
      <Modal
        opened={confirming && !published}
        onClose={() => setConfirming(false)}
        title="Publish this visit?"
        closeButtonProps={{ 'aria-label': 'Close' }}
      >
        <Stack>
          <Text>
            The visit joins the public pages here now, and the website the next time you publish the
            site. Anyone who can reach them will see the story, the photos and where each photo was
            taken.
          </Text>
          <SaveFailure error={publish.error} title="Not published" />
          <Group>
            <Button
              loading={publish.isPending}
              onClick={() => publish.mutate(undefined, { onSuccess: () => setConfirming(false) })}
            >
              Yes, publish
            </Button>
            <Button variant="default" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  )
}
