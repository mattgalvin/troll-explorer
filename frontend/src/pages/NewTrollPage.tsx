import { Stack, Text, Title } from '@mantine/core'
import { useParams } from 'react-router'
import type { Account } from '../api/account'
import { AlbumChooser } from '../components/AlbumChooser'

/** Step one of adding a troll: choose its album. */
export function NewTrollPage({ account }: { account: Account }) {
  const { folderId } = useParams()
  return (
    <Stack>
      <Title order={1}>Add new troll</Title>
      <Text>Choose the Lightroom album with the photos of this troll.</Text>
      <AlbumChooser
        account={account}
        folderId={folderId}
        folderLink={(id) => `/trolls/new/folders/${encodeURIComponent(id)}`}
        albumLink={(id) => `/trolls/new/albums/${encodeURIComponent(id)}`}
      />
    </Stack>
  )
}
