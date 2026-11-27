import { Alert, Button, Group, Stack, Text } from '@mantine/core'
import type { Account } from '../api/account'
import { type Connection, useDisconnect } from '../api/lightroom'

export function ConnectionPanel({
  account,
  connection,
}: {
  account: Account
  connection: Connection
}) {
  const disconnect = useDisconnect(account)

  if (!connection.configured) {
    return (
      <Alert color="yellow" title="Lightroom is not set up">
        Add the Adobe settings to the .env file and restart. See the README.
      </Alert>
    )
  }
  // A full page load: the server redirects to Adobe
  const connect = (label: string) => (
    <Button component="a" href="/api/lightroom/connect">
      {label}
    </Button>
  )
  if (connection.status === 'disconnected') {
    return (
      <Stack align="flex-start">
        <Text>Connect your Adobe account to browse your albums and photos.</Text>
        {connect('Connect Lightroom')}
      </Stack>
    )
  }
  const disconnectButton = (
    <Button variant="default" loading={disconnect.isPending} onClick={() => disconnect.mutate()}>
      Disconnect
    </Button>
  )
  return (
    <Stack align="flex-start" gap="xs">
      {connection.status === 'lapsed' ? (
        <>
          <Alert color="yellow" title="Lightroom authorisation has lapsed">
            Reconnect to browse and show your photos again.
          </Alert>
          <Group>
            {connect('Reconnect Lightroom')}
            {disconnectButton}
          </Group>
        </>
      ) : (
        <Group>
          <Text>Lightroom is connected.</Text>
          {disconnectButton}
        </Group>
      )}
      {disconnect.isError && (
        <Text c="red" size="sm" role="alert">
          Disconnecting failed. Try again.
        </Text>
      )}
    </Stack>
  )
}
