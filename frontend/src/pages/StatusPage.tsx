import { Alert, Loader, Stack, Title } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { fetchHealth } from '../api/health'

export function StatusPage() {
  const health = useQuery({ queryKey: ['health'], queryFn: fetchHealth })

  return (
    <Stack maw={480}>
      <Title order={1}>Status</Title>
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
    </Stack>
  )
}
