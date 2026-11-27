import {
  Anchor,
  Breadcrumbs,
  Button,
  Group,
  Loader,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from '@mantine/core'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { type Item, useFolder, useRefreshLibrary } from '../api/lightroom'
import { Problem } from './Problem'

type Address = (id: string) => string

interface EntriesProps {
  title: string
  items: Item[]
  to: Address
  note?: (id: string) => ReactNode
}

function Entries({ title, items, to, note }: EntriesProps) {
  if (items.length === 0) return null
  return (
    <Stack gap="xs">
      <Title order={3}>{title}</Title>
      <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} component="ul" p={0} m={0}>
        {items.map((item) => (
          <li key={item.id} style={{ listStyle: 'none' }}>
            <Paper component={Link} to={to(item.id)} withBorder p="md" display="block" c="inherit">
              {item.name}
              {note?.(item.id)}
            </Paper>
          </li>
        ))}
      </SimpleGrid>
    </Stack>
  )
}

interface Props {
  folderId: string | undefined
  folderLink: Address
  albumLink: Address
  albumNote?: (id: string) => ReactNode
}

export function FolderBrowser({ folderId, folderLink, albumLink, albumNote }: Props) {
  const query = useFolder(folderId)
  const refresh = useRefreshLibrary(folderId)

  if (query.isPending) return <Loader aria-label="Reading your library" />
  if (!query.data) return <Problem error={query.error} retry={() => void query.refetch()} />

  const { folder, path } = query.data.pages[0]
  const folders = query.data.pages.flatMap((page) => page.folders)
  const albums = query.data.pages.flatMap((page) => page.albums)

  return (
    <Stack>
      <Group justify="space-between">
        <Breadcrumbs>
          {folder ? (
            <Anchor component={Link} to={folderLink('root')}>
              All folders
            </Anchor>
          ) : (
            <Text>All folders</Text>
          )}
          {path.map((item) => (
            <Anchor key={item.id} component={Link} to={folderLink(item.id)}>
              {item.name}
            </Anchor>
          ))}
          {folder && <Text aria-current="page">{folder.name}</Text>}
        </Breadcrumbs>
        <Button variant="default" loading={refresh.isPending} onClick={() => refresh.mutate()}>
          Refresh
        </Button>
      </Group>
      {refresh.isError && <Problem error={refresh.error} retry={() => refresh.mutate()} />}
      <Entries title="Folders" items={folders} to={folderLink} />
      <Entries title="Albums" items={albums} to={albumLink} note={albumNote} />
      {folders.length + albums.length === 0 && <Text>This folder is empty.</Text>}
      {query.isError && <Problem error={query.error} retry={() => void query.fetchNextPage()} />}
      {query.hasNextPage && (
        <Button
          variant="default"
          loading={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          Show more
        </Button>
      )}
    </Stack>
  )
}
