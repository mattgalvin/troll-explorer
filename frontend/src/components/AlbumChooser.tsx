import { Badge, Loader } from '@mantine/core'
import type { Account } from '../api/account'
import { useConnection } from '../api/lightroom'
import { useUsedAlbums } from '../api/trolls'
import { ConnectionPanel } from './ConnectionPanel'
import { FolderBrowser } from './FolderBrowser'
import { Problem } from './Problem'

interface Props {
  account: Account
  folderId: string | undefined
  folderLink: (id: string) => string
  /** Where an album that no troll uses leads */
  albumLink: (id: string) => string
}

/** Browse to an album. One that already has a troll is marked and opens that troll. */
export function AlbumChooser({ account, folderId, folderLink, albumLink }: Props) {
  const connection = useConnection()
  const used = useUsedAlbums()

  if (connection.isPending || used.isPending) return <Loader aria-label="Loading" />
  if (!connection.data) {
    return <Problem error={connection.error} retry={() => void connection.refetch()} />
  }
  if (connection.data.status !== 'connected') {
    return <ConnectionPanel account={account} connection={connection.data} />
  }
  if (!used.data) return <Problem error={used.error} retry={() => void used.refetch()} />
  const isUsed = (id: string) => Object.hasOwn(used.data, id)
  return (
    <FolderBrowser
      folderId={folderId}
      folderLink={folderLink}
      albumLink={(id) => (isUsed(id) ? `/trolls/${used.data[id]}` : albumLink(id))}
      albumNote={(id) => isUsed(id) && <Badge ml="xs">Added</Badge>}
    />
  )
}
