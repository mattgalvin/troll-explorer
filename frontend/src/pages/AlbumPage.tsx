import { Anchor, Button, Loader, Modal, SimpleGrid, Stack, Text, Title } from '@mantine/core'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { type Photo, useAlbumPhotos } from '../api/lightroom'
import { LightroomImage } from '../components/LightroomImage'
import { Problem } from '../components/Problem'

/** Capture times have no reliable time zone, so only the calendar date is shown. */
function describe(photo: Photo, number: number) {
  const date = photo.captured_at?.slice(0, 10)
  return date ? `Photo ${number}, taken ${date}` : `Photo ${number}`
}

export function AlbumPage() {
  const { albumId = '' } = useParams()
  const query = useAlbumPhotos(albumId)
  const [open, setOpen] = useState<{ photo: Photo; label: string } | null>(null)

  if (query.isPending) return <Loader aria-label="Reading the album" />
  if (!query.data) {
    return (
      <Stack align="flex-start">
        <Anchor component={Link} to="/lightroom">
          Back to Lightroom
        </Anchor>
        <Problem error={query.error} retry={() => void query.refetch()} />
      </Stack>
    )
  }
  const { album, folder_id: folderId } = query.data.pages[0]
  const photos = query.data.pages.flatMap((page) => page.photos)
  const back = folderId ? `/lightroom/folders/${encodeURIComponent(folderId)}` : '/lightroom'

  return (
    <Stack>
      <Anchor component={Link} to={back}>
        Back to folder
      </Anchor>
      <Title order={1}>{album.name}</Title>
      {photos.length === 0 && !query.hasNextPage && <Text>This album has no photos.</Text>}
      <SimpleGrid cols={{ base: 2, sm: 3, md: 4 }} spacing="xs">
        {photos.map((photo, index) => {
          const label = describe(photo, index + 1)
          return (
            <LightroomImage
              key={photo.id}
              assetId={photo.id}
              size="thumbnail2x"
              alt={label}
              height={180}
              onClick={() => setOpen({ photo, label })}
            />
          )
        })}
      </SimpleGrid>
      {query.isError && <Problem error={query.error} retry={() => void query.fetchNextPage()} />}
      {query.hasNextPage && (
        <Button
          variant="default"
          loading={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          Show more photos
        </Button>
      )}
      <Modal
        opened={open !== null}
        onClose={() => setOpen(null)}
        size="xl"
        title={open?.label}
        closeButtonProps={{ 'aria-label': 'Close' }}
      >
        {open && (
          <LightroomImage
            key={open.photo.id}
            assetId={open.photo.id}
            size="1280"
            alt={open.label}
            height="70vh"
            fit="contain"
          />
        )}
      </Modal>
    </Stack>
  )
}
