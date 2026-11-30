import { MantineProvider } from '@mantine/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../src/App'
import { emptyGallery } from './render'

const owner = { email: 'owner@example.com', csrf_token: 'token-1' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

type Handler = (path: string, init?: RequestInit) => Response

function show(path: string, handler: Handler) {
  const fetch = vi.fn(async (input: string, init?: RequestInit) =>
    input.startsWith('/api/public/') ? json(emptyGallery) : handler(input, init),
  )
  vi.stubGlobal('fetch', fetch)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  // Mantine's test setting has no transitions, so an opened menu can be used at once
  render(
    <MantineProvider env="test">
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
    expect(screen.queryByRole('button', { name: 'Manage' })).not.toBeInTheDocument()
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

  it('says when the server is unavailable', async () => {
    show('/', () => json({}, 502))
    expect(await screen.findByText('The server is unavailable')).toBeInTheDocument()
  })
})

describe('signed in', () => {
  const signedIn: Handler = () => json(owner)
  const openMenu = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Manage' }))
    return screen.findAllByRole('menuitem')
  }

  it('keeps the owner pages in the Manage menu', async () => {
    show('/', signedIn)
    await screen.findByRole('button', { name: 'Manage' })
    expect(screen.getByRole('link', { name: 'Gallery' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: 'Map' })).toHaveAttribute('href', '/gallery/map')
    expect(screen.queryByRole('menuitem')).not.toBeInTheDocument()
    await openMenu()
    const items = screen.getAllByRole('menuitem')
    expect(items.map((item) => [item.textContent, item.getAttribute('href')])).toEqual([
      ['Add troll', '/trolls/new'],
      ['My map', '/map'],
      ['Visits', '/visits'],
      ['Lightroom', '/lightroom'],
      ['Sign out', null],
    ])
    expect(items.filter((item) => item.hasAttribute('aria-current'))).toEqual([])
  })

  it('marks the current page in the menu', async () => {
    show('/visits', (path) =>
      path.startsWith('/api/visits') ? json({ visits: [], countries: [] }) : json(owner),
    )
    await openMenu()
    expect(screen.getByRole('menuitem', { name: 'Visits' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('menuitem', { name: 'My map' })).not.toHaveAttribute('aria-current')
  })

  it('signs out with the CSRF token', async () => {
    const fetch = show('/', (path) =>
      path === '/auth/logout' ? new Response(null, { status: 204 }) : json(owner),
    )
    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }))
    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith(
      '/auth/logout',
      expect.objectContaining({ method: 'POST', headers: { 'X-CSRF-Token': 'token-1' } }),
    )
  })

  it('says when signing out fails', async () => {
    show('/', (path) => (path === '/auth/logout' ? json({}, 500) : json(owner)))
    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Sign-out failed')
  })

  it('returns to sign-in when the session has ended', async () => {
    show('/', (path) => (path === '/auth/logout' ? json({}, 401) : json(owner)))
    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }))
    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeInTheDocument()
  })
})
