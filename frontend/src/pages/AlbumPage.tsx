import { Anchor, Button, Loader, Stack, Text, Title } from '@mantine/core'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { describePhoto } from '../api/describe'
import { useAlbumPhotos } from '../api/lightroom'
import { PhotoRows, PhotoTile } from '../components/PhotoRows'
import { PhotoViewer } from '../components/PhotoViewer'
import { Problem } from '../components/Problem'

export function AlbumPage() {
  const { albumId = '' } = useParams()
  const query = useAlbumPhotos(albumId)
  const [open, setOpen] = useState<number | null>(null)
  const loaded = query.data?.pages.reduce((total, page) => total + page.photos.length, 0) ?? 0
  const { hasNextPage, isFetchingNextPage, isError, fetchNextPage } = query

  // Read the next page before the viewer reaches the end of those already read
  useEffect(() => {
    if (open !== null && open >= loaded - 2 && hasNextPage && !isFetchingNextPage && !isError) {
      void fetchNextPage()
    }
  }, [open, loaded, hasNextPage, isFetchingNextPage, isError, fetchNextPage])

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
      <PhotoRows>
        {photos.map((photo, index) => {
          const label = describePhoto(photo.captured_at, index + 1)
          return (
            <PhotoTile
              key={photo.id}
              assetId={photo.id}
              size="thumbnail2x"
              alt={label}
              width={photo.width}
              height={photo.height}
              onClick={() => setOpen(index)}
            />
          )
        })}
      </PhotoRows>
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
      <PhotoViewer
        photos={photos.map((photo, index) => ({
          assetId: photo.id,
          label: describePhoto(photo.captured_at, index + 1),
          width: photo.width,
          height: photo.height,
        }))}
        index={open}
        onIndex={setOpen}
        onClose={() => setOpen(null)}
      />
    </Stack>
  )
}
