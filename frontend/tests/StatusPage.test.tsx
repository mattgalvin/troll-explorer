import { MantineProvider } from '@mantine/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { StatusPage } from '../src/pages/StatusPage'

function show(status: number, body: unknown) {
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body), { status }))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <MantineProvider>
      <QueryClientProvider client={client}>
        <StatusPage />
      </QueryClientProvider>
    </MantineProvider>,
  )
}

describe('StatusPage', () => {
  it('reports a healthy back end', async () => {
    show(200, { status: 'ok', database: 'ok' })
    expect(await screen.findByText('Back end is healthy')).toBeInTheDocument()
  })

  it.each([
    [503, { status: 'error', database: 'unavailable' }],
    [502, {}],
  ])('reports an unavailable back end on HTTP %i', async (status, body) => {
    show(status, body)
    expect(await screen.findByText('Back end is unavailable')).toBeInTheDocument()
  })
})
