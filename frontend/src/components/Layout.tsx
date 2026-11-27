import { Alert, Anchor, AppShell, Button, Container, Group, Text } from '@mantine/core'
import { Link, Outlet } from 'react-router'
import { type Account, useSignOut } from '../api/account'

function NavLink({ to, children }: { to: string; children: string }) {
  return (
    <Anchor component={Link} to={to} style={{ whiteSpace: 'nowrap' }}>
      {children}
    </Anchor>
  )
}

function OwnerMenu({ account }: { account: Account }) {
  const signOut = useSignOut(account)
  return (
    <>
      <NavLink to="/trolls/new">Add troll</NavLink>
      <NavLink to="/map">My map</NavLink>
      <NavLink to="/visits">Visits</NavLink>
      <NavLink to="/lightroom">Lightroom</NavLink>
      <NavLink to="/settings">Settings</NavLink>
      {signOut.isError && (
        <Text c="red" size="sm" role="alert">
          Sign-out failed. Try again.
        </Text>
      )}
      <Button
        variant="default"
        style={{ flexShrink: 0 }}
        loading={signOut.isPending}
        onClick={() => signOut.mutate()}
      >
        Sign out
      </Button>
    </>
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
          <Group h="100%" justify="space-between" wrap="nowrap" gap="sm">
            <Anchor component={Link} to="/" fw={700} style={{ whiteSpace: 'nowrap' }}>
              Troll Explorer
            </Anchor>
            {/* Scrolls sideways rather than overflowing a narrow screen */}
            <Group component="nav" gap="sm" wrap="nowrap" style={{ overflowX: 'auto' }}>
              <NavLink to="/">Gallery</NavLink>
              <NavLink to="/gallery/map">Map</NavLink>
              {account ? (
                <OwnerMenu account={account} />
              ) : (
                // A full page load: the server redirects to Google
                <Anchor href="/auth/google/start" style={{ whiteSpace: 'nowrap' }}>
                  Sign in
                </Anchor>
              )}
            </Group>
          </Group>
        </Container>
      </AppShell.Header>
      <AppShell.Main>
        <Container size="lg" px={0}>
          {unavailable && (
            <Alert color="red" title="The server is unavailable" mb="md">
              Check that the application is running, then reload the page.
            </Alert>
          )}
          <Outlet />
          <Text c="dimmed" size="sm" mt="xl">
            The trolls are artworks by{' '}
            <Anchor href="https://www.thomasdambo.com/" target="_blank" rel="noreferrer" inherit>
              Thomas Dambo
            </Anchor>
            . Troll Explorer is an unofficial personal project.
          </Text>
        </Container>
      </AppShell.Main>
    </AppShell>
  )
}
