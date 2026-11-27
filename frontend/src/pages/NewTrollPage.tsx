import { Badge, Loader, Stack, Text, Title } from '@mantine/core'
import { useParams } from 'react-router'
import type { Account } from '../api/account'
import { useConnection } from '../api/lightroom'
import { useUsedAlbums } from '../api/trolls'
import { ConnectionPanel } from '../components/ConnectionPanel'
import { FolderBrowser } from '../components/FolderBrowser'
import { Problem } from '../components/Problem'

/** Step one of adding a troll: choose its album. */
export function NewTrollPage({ account }: { account: Account }) {
  const { folderId } = useParams()
  const connection = useConnection()
  const used = useUsedAlbums()

  const content = () => {
    if (connection.isPending || used.isPending) return <Loader aria-label="Loading" />
    if (!connection.data) {
      return <Problem error={connection.error} retry={() => void connection.refetch()} />
    }
    if (connection.data.status !== 'connected') {
      return <ConnectionPanel account={account} connection={connection.data} />
    }
    if (!used.data) return <Problem error={used.error} retry={() => void used.refetch()} />
    return (
      <FolderBrowser
        folderId={folderId}
        folderLink={(id) => `/trolls/new/folders/${encodeURIComponent(id)}`}
        // An album that already has a troll opens that troll
        albumLink={(id) =>
          Object.hasOwn(used.data, id)
            ? `/trolls/${used.data[id]}`
            : `/trolls/new/albums/${encodeURIComponent(id)}`
        }
        albumNote={(id) => Object.hasOwn(used.data, id) && <Badge ml="xs">Added</Badge>}
      />
    )
  }

  return (
    <Stack>
      <Title order={1}>Add new troll</Title>
      <Text>Choose the Lightroom album with the photos of this troll.</Text>
      {content()}
    </Stack>
  )
}
