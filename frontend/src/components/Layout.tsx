import { Alert, Anchor, AppShell, Button, Container, Group, Text } from '@mantine/core'
import { Link, Outlet } from 'react-router'
import { type Account, useSignOut } from '../api/account'

function OwnerMenu({ account }: { account: Account }) {
  const signOut = useSignOut(account)
  return (
    <Group gap="md">
      <Anchor component={Link} to="/trolls/new">
        Add troll
      </Anchor>
      <Anchor component={Link} to="/map">
        Map
      </Anchor>
      <Anchor component={Link} to="/visits">
        Visits
      </Anchor>
      <Anchor component={Link} to="/lightroom">
        Lightroom
      </Anchor>
      <Anchor component={Link} to="/settings">
        Settings
      </Anchor>
      {signOut.isError && (
        <Text c="red" size="sm" role="alert">
          Sign-out failed. Try again.
        </Text>
      )}
      <Button variant="default" loading={signOut.isPending} onClick={() => signOut.mutate()}>
        Sign out
      </Button>
    </Group>
  )
}

export function Layout({
  account,
  unavailable,
}: {
  account: Account | null
  unavailable: boolean
}) {
  return (
    <AppShell header={{ height: 60 }} padding="md">
      <AppShell.Header>
        <Container size="lg" h="100%">
          <Group h="100%" justify="space-between" wrap="nowrap">
            <Anchor component={Link} to="/" fw={700} size="lg">
              Troll Explorer
            </Anchor>
            {account && <OwnerMenu account={account} />}
          </Group>
        </Container>
      </AppShell.Header>
      <AppShell.Main>
        <Container size="lg">
          {unavailable && (
            <Alert color="red" title="The server is unavailable" mb="md">
              Check that the application is running, then reload the page.
            </Alert>
          )}
          <Outlet />
          <Text c="dimmed" size="sm" mt="xl">
            An unofficial personal project about the trolls of artist{' '}
            <Anchor href="https://www.thomasdambo.com/" target="_blank" rel="noreferrer" inherit>
              Thomas Dambo
            </Anchor>
            .
          </Text>
        </Container>
      </AppShell.Main>
    </AppShell>
  )
}
