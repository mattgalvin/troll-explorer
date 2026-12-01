import { Alert, Anchor, Button, Divider, Menu, Text } from '@mantine/core'
import { Link, useLocation } from 'react-router'
import { type Account, useSignOut } from '../api/account'
import { Frame } from './Frame'

const OWNER_PAGES = [
  { to: '/trolls', label: 'Manage trolls' },
  { to: '/map', label: 'My map' },
  { to: '/visits', label: 'Visits' },
  { to: '/lightroom', label: 'Lightroom' },
]

// Pages under these, such as a visit's editing page, still belong to the menu
const OWNER_AREAS = ['/trolls', '/map', '/visits', '/lightroom']

const within = (path: string, page: string) => path === page || path.startsWith(`${page}/`)

/** The owner's pages and sign-out, set apart from the pages everyone can see. */
function OwnerMenu({ account }: { account: Account }) {
  const signOut = useSignOut(account)
  const { pathname } = useLocation()
  const inOwnerArea = OWNER_AREAS.some((area) => within(pathname, area))
  return (
    <>
      <Divider orientation="vertical" h={24} style={{ alignSelf: 'center' }} aria-hidden="true" />
      {/* Without the placeholder, which is not allowed in a menu, focus goes to the first item */}
      <Menu position="bottom-end" width={180} withInitialFocusPlaceholder={false}>
        <Menu.Target>
          <Button
            variant={inOwnerArea ? 'light' : 'subtle'}
            size="compact-md"
            style={{ flexShrink: 0 }}
            loading={signOut.isPending}
            rightSection={<span aria-hidden="true">▾</span>}
          >
            Manage
          </Button>
        </Menu.Target>
        <Menu.Dropdown>
          {OWNER_PAGES.map(({ to, label }) => {
            const current = within(pathname, to)
            return (
              <Menu.Item
                key={to}
                component={Link}
                to={to}
                aria-current={current ? 'page' : undefined}
                bg={current ? 'var(--mantine-primary-color-light)' : undefined}
                c={current ? 'var(--mantine-primary-color-light-color)' : undefined}
              >
                {label}
              </Menu.Item>
            )
          })}
          <Menu.Divider />
          <Menu.Item onClick={() => signOut.mutate()}>Sign out</Menu.Item>
        </Menu.Dropdown>
      </Menu>
      {/* Outside the menu, which has closed by the time signing out fails */}
      {signOut.isError && (
        <Text c="red" size="sm" role="alert" style={{ whiteSpace: 'nowrap' }}>
          Sign-out failed. Try again.
        </Text>
      )}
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
