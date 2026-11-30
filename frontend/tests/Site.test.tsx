import { MantineProvider } from '@mantine/core'
import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { createQueryClient } from '../src/api/queryClient'
import type { MapTroll } from '../src/components/TrollMap'
import { SiteRoutes } from '../src/site/SiteApp'
import { filterGallery, PAGE_SIZE, type SiteGallery, siteSource } from '../src/site/source'
import { json, type Routes } from './render'

// The maps have their own tests
vi.mock('../src/components/LocationMap', () => ({
  LocationMap: () => <div data-testid="location" />,
}))
vi.mock('../src/components/TrollMap', () => ({
  TrollMap: ({ trolls }: { trolls: MapTroll[] }) => (
    <div data-testid="map">{trolls.map((t) => `${t.href}|${t.cover?.asset_id}`).join(';')}</div>
  ),
}))

const BASE = '/troll-explorer/'
const source = siteSource(BASE)

const entry = (id: string, country: string | null, troll: string) => ({
  id,
  visit_date: '2026-05-01',
  title: null,
  troll_name: `Troll ${troll}`,
  troll_id: troll,
  country,
  region: null,
  cover: { id: `photo-${id}`, width: 600, height: 400 },
})
const gallery = (visits: SiteGallery['visits']): SiteGallery => ({
  visits,
  countries: ['Denmark', 'Norway'],
  trolls: [
    { id: 't1', name: 'Troll t1' },
    { id: 't2', name: 'Troll t2' },
  ],
})
const visit = {
  id: 'v1',
  visit_date: '2026-05-01',
  title: null,
  story: 'We walked.',
  author: null,
  troll: {
    id: 't1',
    name: 'Troll t1',
    latitude: 55,
    longitude: 12,
    description: null,
    country: 'Denmark',
    region: null,
    year_built: null,
    official_url: null,
    status: 'unknown',
  },
  photos: [
    {
      id: 'photo-v1',
      caption: null,
      is_cover: true,
      width: 600,
      height: 400,
      latitude: null,
      longitude: null,
    },
  ],
}

/** The static site at a path, with only the listed files present. */
function show(path: string, files: Routes) {
  const fetch = vi.fn(async (input: string) => {
    const file = files[input]
    return file ? file() : new Response('<!doctype html>', { status: 404 })
  })
  vi.stubGlobal('fetch', fetch)
  render(
    <MantineProvider>
      <QueryClientProvider client={createQueryClient({ queries: { retry: false } })}>
        <MemoryRouter basename={BASE} initialEntries={[`${BASE}${path}`]}>
          <SiteRoutes source={source} />
        </MemoryRouter>
      </QueryClientProvider>
    </MantineProvider>,
  )
  return fetch
}

/** The site may ask for nothing but its own files. */
function onlySiteFiles(fetch: ReturnType<typeof show>) {
  for (const [url] of fetch.mock.calls) expect(url).toMatch(/^\/troll-explorer\/data\//)
  for (const image of document.querySelectorAll('img')) {
    expect(image.getAttribute('src')).toMatch(/^\/troll-explorer\/images\//)
  }
}

const galleryFile = `${BASE}data/gallery.json`

describe('filtering the exported gallery', () => {
  const all = gallery(
    Array.from({ length: PAGE_SIZE + 2 }, (_, n) =>
      entry(`v${n}`, n === 0 ? 'Norway' : n === 1 ? null : 'denmark', n === 0 ? 't2' : 't1'),
    ),
  )
  const ids = (filters: Parameters<typeof filterGallery>[1]) =>
    filterGallery(all, filters).visits.map((v) => v.id)

  it('pages in the order exported', () => {
    expect(filterGallery(all, {})).toMatchObject({ total: PAGE_SIZE + 2, page: 1, pages: 2 })
    expect(ids({})).toHaveLength(PAGE_SIZE)
    expect(ids({ page: '2' })).toEqual([`v${PAGE_SIZE}`, `v${PAGE_SIZE + 1}`])
  })

  it('keeps the page number in range', () => {
    expect(filterGallery(all, { page: '99' }).page).toBe(2)
    for (const page of ['0', '-1', 'two', '']) {
      expect(filterGallery(all, { page }).page).toBe(1)
    }
  })

  it('filters by country, ignoring case, and by troll', () => {
    expect(ids({ country: 'NORWAY' })).toEqual(['v0'])
    expect(filterGallery(all, { country: 'Denmark' }).total).toBe(PAGE_SIZE)
    expect(ids({ troll: 't2' })).toEqual(['v0'])
    expect(ids({ troll: 't2', country: 'Denmark' })).toEqual([])
    expect(filterGallery(all, { country: 'Peru' })).toMatchObject({ page: 1, pages: 1 })
  })
})

describe('the static site', () => {
  it('shows the gallery from its files, with filters and no sign-in', async () => {
    const fetch = show('', {
      [galleryFile]: () =>
        json(gallery([entry('v1', 'Denmark', 't1'), entry('v2', 'Norway', 't2')])),
    })
    const link = await screen.findByRole('link', { name: 'Troll t1' })
    expect(link).toHaveAttribute('href', `${BASE}gallery/v1`)
    expect(screen.getByAltText('Cover photo of Troll t1')).toHaveAttribute(
      'src',
      `${BASE}images/photo-v1-640.jpg`,
    )
    expect(screen.getByText(/artworks by/)).toHaveTextContent('unofficial personal project')
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'Norway' } })
    expect(await screen.findByRole('link', { name: 'Troll t2' })).toBeInTheDocument()
    await vi.waitFor(() =>
      expect(screen.queryByRole('link', { name: 'Troll t1' })).not.toBeInTheDocument(),
    )
    onlySiteFiles(fetch)
  })

  it('ignores a sign-in error in the address', async () => {
    show('?error=failed', { [galleryFile]: () => json(gallery([])) })
    expect(await screen.findByText('No visits published yet.')).toBeInTheDocument()
    expect(screen.queryByText('Not signed in')).not.toBeInTheDocument()
  })

  it('shows a visit, using the large copy in the viewer', async () => {
    // GitHub Pages adds the final slash
    const fetch = show('gallery/v1/', { [`${BASE}data/visits/v1.json`]: () => json(visit) })
    expect(await screen.findByRole('heading', { name: 'Troll t1' })).toBeInTheDocument()
    expect(screen.getByAltText('Photo 1 of Troll t1')).toHaveAttribute(
      'src',
      `${BASE}images/photo-v1-640.jpg`,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Photo 1 of Troll t1' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog.querySelector('img')).toHaveAttribute('src', `${BASE}images/photo-v1-2048.jpg`)
    onlySiteFiles(fetch)
  })

  it('explains a visit that is no longer published', async () => {
    show('gallery/gone', {})
    expect(await screen.findByText('Visit not found')).toBeInTheDocument()
  })

  it('does not read other files for an odd visit address', async () => {
    const fetch = show('gallery/..%2Fconfig', {})
    expect(await screen.findByText('Visit not found')).toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('shows the map', async () => {
    const fetch = show('gallery/map/', {
      [`${BASE}data/map.json`]: () =>
        json([
          {
            id: 't1',
            name: 'Troll t1',
            latitude: 55,
            longitude: 12,
            visit_id: 'v1',
            visit_date: '2026-05-01',
            cover: { id: 'photo-v1', width: 1, height: 1 },
          },
        ]),
    })
    expect(await screen.findByTestId('map')).toHaveTextContent('/gallery/v1|photo-v1')
    onlySiteFiles(fetch)
  })

  it('has no owner pages', async () => {
    const fetch = show('visits', { [galleryFile]: () => json(gallery([])) })
    expect(await screen.findByRole('heading', { name: 'Troll visits' })).toBeInTheDocument()
    onlySiteFiles(fetch)
  })

  it('takes every size from the two copies', () => {
    const sizes = ['thumbnail2x', '640', '1280', '2048'] as const
    expect(sizes.map((size) => source.imageUrl('p', size).split('-').pop())).toEqual([
      '640.jpg',
      '640.jpg',
      '2048.jpg',
      '2048.jpg',
    ])
  })

  it('reads the map settings', async () => {
    const settings = { map_tile_url: 'https://tiles.example', map_attribution: 'Test' }
    vi.stubGlobal('fetch', async (input: string) => {
      expect(input).toBe(`${BASE}data/config.json`)
      return json(settings)
    })
    await expect(source.mapSettings()).resolves.toEqual(settings)
  })
})
