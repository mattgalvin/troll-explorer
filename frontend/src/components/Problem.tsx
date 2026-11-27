import { Alert, Button, Stack, Text } from '@mantine/core'
import { ApiError } from '../api/client'

export function Problem({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <Alert color="red" title="Lightroom could not be read">
      <Stack align="flex-start" gap="xs">
        <Text size="sm">
          {error instanceof ApiError && error.code
            ? error.message
            : 'The request failed. Try again.'}
        </Text>
        <Button size="compact-sm" variant="default" onClick={retry}>
          Try again
        </Button>
      </Stack>
    </Alert>
  )
}
