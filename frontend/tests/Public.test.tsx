import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { MapTroll } from '../src/components/TrollMap'
import { emptyGallery, json, type Routes, show, wideScreen } from './render'

// The maps have their own tests
vi.mock('../src/components/LocationMap', () => ({
  LocationMap: ({ photos = [] }: { photos?: { label: string }[] }) => (
    <div data-testid="dots">{photos.map((p) => p.label).join(';')}</div>
  ),
}))
vi.mock('../src/components/TrollMap', () => ({
  TrollMap: ({ trolls }: { trolls: MapTroll[] }) => (
    <div data-testid="map">{trolls.map((t) => `${t.href}|${t.cover?.asset_id}`).join(';')}</div>
  ),
}))

const photo = (id: string, extra: object = {}) => ({
  id,
  caption: null,
  is_cover: false,
  width: 600,
  height: 400,
  latitude: 55,
  longitude: 12,
  ...extra,
})
const visit = {
  id: 'v1',
  visit_date: '2026-05-01',
  title: 'Spring walk',
  story: 'We **walked**. <b>raw</b>',
  troll: {
    id: 't1',
    name: 'Big Pete',
    latitude: 55,
    longitude: 12,
    description: 'A big troll',
    country: 'Denmark',
    region: null,
    year_built: 2019,
    official_url: 'javascript:alert(1)',
    status: 'active',
  },
  photos: [
    photo('pub1', { caption: 'By the tree' }),
    photo('pub2', { latitude: null, longitude: null }),
  ],
}
const gallery = {
  visits: [
    {
      id: 'v1',
      visit_date: '2026-05-01',
      title: null,
      troll_name: 'Big Pete',
      country: 'Denmark',
      region: null,
      cover: { id: 'pub1', width: 600, height: 400 },
    },
  ],
  total: 30,
  page: 1,
  pages: 2,
  countries: ['Denmark'],
  trolls: [{ id: 't1', name: 'Big Pete' }],
}

const signedOut: Routes = {
  'GET /api/me': () => json({ detail: 'Sign in required' }, 401),
}
const choose = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })

/** Signed-out pages must never ask for anything private. */
function onlyPublicRequests(fetch: ReturnType<typeof show>) {
  for (const [url] of fetch.mock.calls) {
    expect(url === '/api/me' || url.startsWith('/api/public/')).toBe(true)
  }
  for (const image of document.querySelectorAll('img')) {
    expect(image.getAttribute('src')).toMatch(/^\/api\/public\/images\//)
  }
}

describe('gallery', () => {
  it('shows published visits with public images, filters and pages', async () => {
    const fetch = show('/', {
      ...signedOut,
      'GET /api/public/visits': () => json(gallery),
      'GET /api/public/visits?page=2': () => json({ ...gallery, page: 2 }),
      'GET /api/public/visits?country=Denmark': () => json({ ...gallery, visits: [], pages: 1 }),
    })
    const link = await screen.findByRole('link', { name: 'Big Pete' })
    expect(link).toHaveAttribute('href', '/gallery/v1')
    expect(screen.getByAltText('Cover photo of Big Pete')).toHaveAttribute(
      'src',
      '/api/public/images/pub1/640',
    )
    expect(screen.getByText(/artworks by/)).toHaveTextContent('unofficial personal project')
    expect(screen.queryByRole('button', { name: 'Manage' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByText('Page 2 of 2')).toBeInTheDocument()
    choose('Country', 'Denmark') // returns to the first page
    expect(await screen.findByText('No visits match these filters.')).toBeInTheDocument()
    onlyPublicRequests(fetch)
  })

  it('says when nothing is published', async () => {
    show('/', { ...signedOut, 'GET /api/public/visits': () => json(emptyGallery) })
    expect(await screen.findByText('No visits published yet.')).toBeInTheDocument()
  })
})

describe('public visit', () => {
  it('shows the visit, its photo locations and a viewer', async () => {
    wideScreen()
    const fetch = show('/gallery/v1', {
      ...signedOut,
      'GET /api/public/visits/v1': () => json(visit),
    })
    expect(await screen.findByRole('heading', { name: 'Big Pete' })).toBeInTheDocument()
    expect(screen.getByText('Last visited 2026-05-01')).toBeInTheDocument()
    expect(screen.getByText('walked').tagName).toBe('STRONG')
    expect(document.querySelector('b')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Official page' })).not.toBeInTheDocument()
    expect(screen.getByTestId('dots')).toHaveTextContent(/^Photo 1 of Big Pete$/)
    fireEvent.click(screen.getByRole('button', { name: 'Photo 1 of Big Pete' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog.querySelector('img')?.getAttribute('src')).toContain('/api/public/images/pub1/')
    onlyPublicRequests(fetch)
  })

  it('keeps the text and map when images fail', async () => {
    wideScreen()
    show('/gallery/v1', { ...signedOut, 'GET /api/public/visits/v1': () => json(visit) })
    fireEvent.error(await screen.findByAltText('Photo 1 of Big Pete'))
    expect(screen.getByText('Image unavailable')).toBeInTheDocument()
    expect(screen.getByText('A big troll')).toBeInTheDocument()
    expect(screen.getByTestId('dots')).toBeInTheDocument()
  })

  it('keeps the troll in closed sections on a narrow screen', async () => {
    show('/gallery/v1', { ...signedOut, 'GET /api/public/visits/v1': () => json(visit) })
    const overview = await screen.findByRole('button', { name: 'Overview' })
    const location = screen.getByRole('button', { name: 'Location' })
    expect(screen.getByRole('heading', { name: 'Big Pete' })).toBeInTheDocument()
    expect(screen.queryByText('A big troll')).not.toBeInTheDocument()
    expect(screen.queryByTestId('dots')).not.toBeInTheDocument()
    fireEvent.click(overview)
    expect(screen.getByText('A big troll')).toBeInTheDocument()
    expect(screen.getByText('Last visited 2026-05-01')).toBeInTheDocument()
    fireEvent.click(location) // each opens on its own
    expect(screen.getByTestId('dots')).toBeInTheDocument()
    expect(screen.getByText('A big troll')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Directions' })).toBeInTheDocument()
    fireEvent.click(overview)
    expect(screen.queryByText('A big troll')).not.toBeInTheDocument()
  })

  it('explains a visit that is not published', async () => {
    show('/gallery/gone', {
      ...signedOut,
      'GET /api/public/visits/gone': () => json({ detail: 'Visit not found' }, 404),
    })
    expect(await screen.findByText('Visit not found')).toBeInTheDocument()
  })
})

describe('public map', () => {
  it('links each troll to its visit, with the public cover', async () => {
    const fetch = show('/gallery/map', {
      ...signedOut,
      'GET /api/public/map': () =>
        json([
          {
            id: 't1',
            name: 'Big Pete',
            latitude: 55,
            longitude: 12,
            visit_id: 'v1',
            visit_date: '2026-05-01',
            cover: { id: 'pub1', width: 1, height: 1 },
          },
        ]),
    })
    expect(await screen.findByTestId('map')).toHaveTextContent('/gallery/v1|pub1')
    onlyPublicRequests(fetch)
  })
})

describe('publishing', () => {
  const preview = { visit, state: 'draft', assets: { pub1: 'asset1', pub2: 'asset2' } }
  const visitPage = {
    id: 'v1',
    album_id: 'pete',
    visit_date: '2026-05-01',
    title: null,
    story: null,
    state: 'published',
    photos: [],
    troll_id: 7,
    troll_name: 'Big Pete',
  }

  const ownerPhoto = {
    id: 'pub1',
    asset_id: 'asset1',
    is_cover: true,
    captured_at: null,
    caption: null,
    available: true,
    width: 600,
    height: 400,
    latitude: null,
    longitude: null,
  }

  it('previews a draft with the owner images, then publishes after confirmation', async () => {
    let state = 'draft'
    const fetch = show('/visits/v1/preview', {
      'GET /api/visits/v1/preview': () => json({ ...preview, state }),
      'POST /api/visits/v1/publish': () => {
        state = 'published'
        return json(visitPage)
      },
    })
    expect(await screen.findByAltText('Photo 1 of Big Pete')).toHaveAttribute(
      'src',
      '/api/lightroom/assets/asset1/640',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('where each photo was taken')
    expect(fetch.mock.calls.some(([url]) => url.endsWith('/publish'))).toBe(false)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, publish' }))
    expect(await screen.findByRole('link', { name: 'Public page' })).toHaveAttribute(
      'href',
      '/gallery/v1',
    )
    expect(screen.getByRole('button', { name: 'Unpublish' })).toBeInTheDocument()
  })

  it('unpublishes', async () => {
    let state = 'published'
    const fetch = show('/visits/v1/preview', {
      'GET /api/visits/v1/preview': () => json({ ...preview, state }),
      'POST /api/visits/v1/unpublish': () => {
        state = 'draft'
        return json({ ...visitPage, state })
      },
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Unpublish' }))
    expect(await screen.findByRole('button', { name: 'Publish' })).toBeEnabled()
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: 'Public page' })).not.toBeInTheDocument(),
    )
    expect(fetch).toHaveBeenCalledWith('/api/visits/v1/unpublish', expect.anything())
  })

  /** The pages that offer publishing, each with the request it reads the state from. */
  const pages = [
    {
      name: 'troll page',
      path: '/trolls/7',
      read: 'GET /api/trolls/7',
      body: (state: string) => ({
        id: 7,
        name: 'Big Pete',
        latitude: 55,
        longitude: 12,
        status: 'unknown',
        visits: [{ ...visitPage, state, photos: [ownerPhoto] }],
      }),
    },
    {
      name: 'visit editing page',
      path: '/visits/v1/edit',
      read: 'GET /api/visits/v1',
      body: (state: string) => ({ ...visitPage, state, photos: [ownerPhoto] }),
    },
    {
      name: 'preview',
      path: '/visits/v1/preview',
      read: 'GET /api/visits/v1/preview',
      body: (state: string) => ({ ...preview, state }),
    },
  ]

  it.each(pages)('shows each change of state on the $name', async ({ path, read, body }) => {
    let state = 'draft'
    const change = (to: string) => () => {
      state = to
      return json({ ...visitPage, state, photos: [ownerPhoto] })
    }
    show(path, {
      [read]: () => json(body(state)),
      'POST /api/visits/v1/check-photos': () => json({ ...visitPage, photos: [ownerPhoto] }),
      'POST /api/visits/v1/publish': change('published'),
      'POST /api/visits/v1/unpublish': change('draft'),
    })
    // Twice over, as the first change must not leave the page unable to show the next
    for (let round = 0; round < 2; round++) {
      fireEvent.click(await screen.findByRole('button', { name: 'Publish' }))
      fireEvent.click(await screen.findByRole('button', { name: 'Yes, publish' }))
      fireEvent.click(await screen.findByRole('button', { name: 'Unpublish' }))
    }
    expect(await screen.findByRole('button', { name: 'Publish' })).toBeEnabled()
  })

  it('cannot publish a visit without photos', async () => {
    show('/visits/v1/preview', {
      'GET /api/visits/v1/preview': () =>
        json({ visit: { ...visit, photos: [] }, state: 'draft', assets: {} }),
    })
    expect(await screen.findByRole('button', { name: 'Publish' })).toBeDisabled()
    expect(screen.getByText(/Add at least one photo/)).toBeInTheDocument()
  })
})
