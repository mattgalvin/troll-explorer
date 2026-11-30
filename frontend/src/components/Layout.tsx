import { Alert, Anchor, Button, Text } from '@mantine/core'
import { type Account, useSignOut } from '../api/account'
import { Frame, NavLink } from './Frame'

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
    <Frame
      links={
        account ? (
          <OwnerMenu account={account} />
        ) : (
          // A full page load: the server redirects to Google
          <Anchor href="/auth/google/start" style={{ whiteSpace: 'nowrap' }}>
            Sign in
          </Anchor>
        )
      }
      notice={
        unavailable && (
          <Alert color="red" title="The server is unavailable" mb="md">
            Check that the application is running, then reload the page.
          </Alert>
        )
      }
    />
  )
}
