import { MantineProvider } from '@mantine/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../src/App'
import { emptyGallery } from './render'

const owner = { email: 'owner@example.com', display_name: null, csrf_token: 'token-1' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

type Handler = (path: string, init?: RequestInit) => Response

function show(path: string, handler: Handler) {
  const fetch = vi.fn(async (input: string, init?: RequestInit) =>
    input.startsWith('/api/public/') ? json(emptyGallery) : handler(input, init),
  )
  vi.stubGlobal('fetch', fetch)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <MantineProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[path]}>
          <AppRoutes />
        </MemoryRouter>
      </QueryClientProvider>
    </MantineProvider>,
  )
  return fetch
}

describe('signed out', () => {
  const signedOut: Handler = () => json({ detail: 'Sign in required' }, 401)

  it('offers Google sign-in', async () => {
    show('/', signedOut)
    const link = await screen.findByRole('link', { name: 'Sign in' })
    expect(link).toHaveAttribute('href', '/auth/google/start')
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument()
  })

  it('explains a refused account', async () => {
    show('/?error=not_allowed', signedOut)
    expect(await screen.findByText(/not allowed to sign in/)).toBeInTheDocument()
  })

  it('ignores an unknown error code', async () => {
    show('/?error=constructor_x', signedOut)
    await screen.findByRole('link', { name: 'Sign in' })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('does not show settings', async () => {
    show('/settings', signedOut)
    await screen.findByRole('link', { name: 'Sign in' })
    expect(screen.queryByLabelText('Public display name')).not.toBeInTheDocument()
  })

  it('says when the server is unavailable', async () => {
    show('/', () => json({}, 502))
    expect(await screen.findByText('The server is unavailable')).toBeInTheDocument()
  })
})

describe('signed in', () => {
  it('signs out with the CSRF token', async () => {
    const fetch = show('/', (path) =>
      path === '/auth/logout' ? new Response(null, { status: 204 }) : json(owner),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith(
      '/auth/logout',
      expect.objectContaining({ method: 'POST', headers: { 'X-CSRF-Token': 'token-1' } }),
    )
  })

  it('saves the display name', async () => {
    const fetch = show('/settings', (_, init) =>
      json(init?.method === 'PATCH' ? { ...owner, display_name: 'Troll Hunter' } : owner),
    )
    const field = await screen.findByLabelText('Public display name')
    fireEvent.change(field, { target: { value: ' Troll Hunter ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Saved')).toBeInTheDocument()
    await waitFor(() => expect(field).toHaveValue('Troll Hunter'))
    fireEvent.change(field, { target: { value: 'Another' } })
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith(
      '/api/me',
      expect.objectContaining({ method: 'PATCH', body: '{"display_name":" Troll Hunter "}' }),
    )
  })

  it('keeps the entry when saving fails', async () => {
    show('/settings', (_, init) => (init?.method === 'PATCH' ? json({}, 500) : json(owner)))
    const field = await screen.findByLabelText('Public display name')
    fireEvent.change(field, { target: { value: 'Keep me' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(/was not saved/)).toBeInTheDocument()
    expect(field).toHaveValue('Keep me')
  })

  it('returns to sign-in when the session has ended', async () => {
    show('/settings', (_, init) => (init?.method === 'PATCH' ? json({}, 401) : json(owner)))
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeInTheDocument()
  })
})
