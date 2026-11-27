import { Alert, Loader, Stack, Title } from '@mantine/core'
import { useParams, useSearchParams } from 'react-router'
import type { Account } from '../api/account'
import { useConnection } from '../api/lightroom'
import { ConnectionPanel } from '../components/ConnectionPanel'
import { FolderBrowser } from '../components/FolderBrowser'
import { Problem } from '../components/Problem'

const problems: Record<string, string> = {
  cancelled: 'The Adobe sign-in was cancelled.',
  expired: 'The Adobe sign-in took too long or was already used. Try again.',
  failed: 'Adobe did not complete the connection. Try again.',
  not_configured: 'Lightroom is not set up yet.',
}

export function LightroomPage({ account }: { account: Account }) {
  const { folderId } = useParams()
  const [params] = useSearchParams()
  const connection = useConnection()
  const problem = problems[params.get('error') ?? '']

  return (
    <Stack>
      <Title order={1}>Lightroom</Title>
      {problem && (
        <Alert color="red" title="Not connected">
          {problem}
        </Alert>
      )}
      {connection.isPending ? (
        <Loader aria-label="Checking the connection" />
      ) : !connection.data ? (
        <Problem error={connection.error} retry={() => void connection.refetch()} />
      ) : (
        <>
          <ConnectionPanel account={account} connection={connection.data} />
          {connection.data.status === 'connected' && (
            <FolderBrowser
              folderId={folderId}
              folderLink={(id) => `/lightroom/folders/${encodeURIComponent(id)}`}
              albumLink={(id) => `/lightroom/albums/${encodeURIComponent(id)}`}
            />
          )}
        </>
      )}
    </Stack>
  )
}
