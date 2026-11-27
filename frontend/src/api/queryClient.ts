import { type DefaultOptions, QueryCache, QueryClient } from '@tanstack/react-query'
import { ApiError } from './client'

export function createQueryClient(defaults?: DefaultOptions) {
  const client: QueryClient = new QueryClient({
    defaultOptions: defaults,
    queryCache: new QueryCache({
      onError: (error) => {
        if (!(error instanceof ApiError)) return
        // The session ended: show the signed-out application
        if (error.status === 401) client.setQueryData(['account'], null)
        // The Lightroom connection changed: read its state again
        if (error.status === 409) void client.invalidateQueries({ queryKey: ['lightroom-state'] })
      },
    }),
  })
  return client
}
