import { Alert, Button, Loader, Stack, Text } from '@mantine/core'
import { Component, type ReactNode, Suspense } from 'react'
import { useLocation } from 'react-router'

interface Props {
  path: string
  children: ReactNode
}

class Failure extends Component<Props, { failed: boolean; path: string }> {
  state = { failed: false, path: this.props.path }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  // Another address gets another try
  static getDerivedStateFromProps({ path }: Props, state: { path: string }) {
    return path === state.path ? null : { failed: false, path }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <Alert color="red" title="This page could not be shown">
        <Stack align="flex-start">
          <Text size="sm">
            The site may have been updated, or the connection lost. Reload to try again.
          </Text>
          <Button onClick={() => window.location.reload()}>Reload</Button>
        </Stack>
      </Alert>
    )
  }
}

/**
 * Holds a page whose code is fetched when first opened: shows that it is loading, and says so
 * if it cannot be fetched, such as after the site has been published again.
 */
export function PageArea({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  return (
    <Failure path={pathname}>
      <Suspense fallback={<Loader aria-label="Loading the page" />}>{children}</Suspense>
    </Failure>
  )
}
