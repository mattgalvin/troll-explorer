import { Anchor, AppShell, Container, Group, Text } from '@mantine/core'
import { type ReactNode, useRef } from 'react'
import { Link, Outlet } from 'react-router'
import { PageArea } from './PageArea'
import { useTitleFromHeading } from './useTitleFromHeading'

function NavLink({ to, children }: { to: string; children: string }) {
  return (
    <Anchor component={Link} to={to} style={{ whiteSpace: 'nowrap' }}>
      {children}
    </Anchor>
  )
}

interface Props {
  /** Further links, after the public ones */
  links?: ReactNode
  /** Shown above the page */
  notice?: ReactNode
}

/** The header and artist credit around every page, in the application and on the site. */
export function Frame({ links, notice }: Props) {
  const page = useRef<HTMLDivElement>(null)
  useTitleFromHeading(page)
  return (
    <AppShell header={{ height: 60 }} padding="md">
      <AppShell.Header>
        <Container size="lg" h="100%">
          <Group h="100%" justify="space-between" wrap="nowrap" gap="sm">
            <Anchor component={Link} to="/" fw={700} style={{ whiteSpace: 'nowrap' }}>
              Troll Explorer
            </Anchor>
            {/* Scrolls sideways rather than overflowing a narrow screen. A box that scrolls one
                way scrolls both, so the padding makes room for a button to move down as it is
                pressed, and for focus outlines, without scroll bars appearing. */}
            <Group component="nav" gap="sm" wrap="nowrap" p={4} style={{ overflowX: 'auto' }}>
              <NavLink to="/">Gallery</NavLink>
              <NavLink to="/gallery/map">Map</NavLink>
              {links}
            </Group>
          </Group>
        </Container>
      </AppShell.Header>
      <AppShell.Main>
        <Container ref={page} size="lg" px={0}>
          {notice}
          <PageArea>
            <Outlet />
          </PageArea>
          <Text c="dimmed" size="sm" mt="xl">
            The trolls are artworks by{' '}
            <Anchor
              href="https://www.thomasdambo.com/"
              target="_blank"
              rel="noreferrer"
              underline="always"
              inherit
            >
              Thomas Dambo
            </Anchor>
            . Troll Explorer is an unofficial personal project.
          </Text>
        </Container>
      </AppShell.Main>
    </AppShell>
  )
}
