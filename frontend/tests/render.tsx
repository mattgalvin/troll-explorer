import { MantineProvider } from '@mantine/core'
import { QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { vi } from 'vitest'
import type { ReactNode } from 'react'
import { imageUrl } from '../src/api/lightroom'
import { serverSource } from '../src/api/public'
import { createQueryClient } from '../src/api/queryClient'
import { AppRoutes } from '../src/App'
import { ImageSource } from '../src/components/ImageSource'
import { PublicSourceContext } from '../src/public/source'

export const owner = { email: 'owner@example.com', csrf_token: 'token-1' }
export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

/** What the application provides around its pages, for components tested on their own. */
export function Sources({ children }: { children: ReactNode }) {
  return (
    <PublicSourceContext.Provider value={serverSource}>
      <ImageSource.Provider value={imageUrl}>{children}</ImageSource.Provider>
    </PublicSourceContext.Provider>
  )
}

/** A screen on which only the phone viewer's query matches. */
export function phoneScreen() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.startsWith('(max-width: 47.99em)'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
}

/** Answers every media query one way. Without this, the screen counts as narrow. */
export function wideScreen() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(min-width: 48em)',
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
}

export type Routes = Record<string, () => Response>

export const emptyGallery = {
  visits: [],
  total: 0,
  page: 1,
  pages: 1,
  countries: [],
  trolls: [],
}

/** Show the signed-in application at a path, answering only the listed requests. */
export function show(path: string, routes: Routes) {
  const fetch = vi.fn(async (input: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${input}`
    const answer = routes[key]
    if (answer) return answer()
    if (key === 'GET /api/me') return json(owner)
    if (key === 'GET /api/public/visits') return json(emptyGallery)
    throw new Error(`Unexpected request: ${key}`)
  })
  vi.stubGlobal('fetch', fetch)
  render(
    <MantineProvider>
      <QueryClientProvider client={createQueryClient({ queries: { retry: false } })}>
        <MemoryRouter initialEntries={[path]}>
          <AppRoutes />
        </MemoryRouter>
      </QueryClientProvider>
    </MantineProvider>,
  )
  return fetch
}
