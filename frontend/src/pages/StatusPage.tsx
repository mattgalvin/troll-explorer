import { Alert, Container, Loader, Stack, Text, Title } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { fetchHealth } from '../api/health'

export function StatusPage() {
  const health = useQuery({ queryKey: ['health'], queryFn: fetchHealth })

  return (
    <Container size="sm" py="xl">
      <Stack>
        <Title order={1}>Troll Explorer</Title>
        {health.isPending ? (
          <Loader aria-label="Checking the back end" />
        ) : health.data?.status === 'ok' ? (
          <Alert color="green" title="Back end is healthy">
            The database is reachable.
          </Alert>
        ) : (
          <Alert color="red" title="Back end is unavailable">
            Check that the API server is running, then reload the page.
          </Alert>
        )}
        <Text c="dimmed" size="sm">
          An unofficial personal project about the trolls of artist Thomas Dambo.
        </Text>
      </Stack>
    </Container>
  )
}
