import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { TrollSummary } from '../src/api/trolls'
import { move, placeSortableRows } from './drag'
import { json, type Routes, show } from './render'

// The maps have their own tests
vi.mock('../src/components/LocationMap', () => ({ LocationMap: () => <div /> }))
vi.mock('../src/components/TrollMap', () => ({
  TrollMap: ({ trolls }: { trolls: TrollSummary[] }) => (
    <div data-testid="map">{trolls.map((t) => t.name).join(',')}</div>
  ),
}))

const photo = (n: number, extra: object = {}) => ({
  id: `p${n}`,
  asset_id: `a${n}`,
  is_cover: n === 1,
  captured_at: `2026-05-0${n}T10:00:00`,
  caption: null,
  available: true,
  latitude: 55 + n / 1000,
  longitude: 12,
  ...extra,
})
const visit = {
  id: 'v1',
  album_id: 'pete',
  visit_date: '2026-05-01',
  title: null,
  story: 'Old story',
  state: 'draft',
  photos: [photo(1), photo(2, { caption: 'Two' })],
}
const visitPage = {
  ...visit,
  troll_id: 7,
  troll_name: 'Big Pete',
  troll_latitude: 55,
  troll_longitude: 12,
}
const troll = {
  id: 7,
  name: 'Big Pete',
  latitude: 55,
  longitude: 12,
  description: null,
  country: 'Denmark',
  region: null,
  year_built: 2019,
  official_url: null,
  status: 'active',
  visits: [visit],
}
const albumPhoto = (n: number) => ({
  id: `a${n}`,
  captured_at: `2026-05-0${n}T10:00:00`,
  width: 1,
  height: 1,
  has_location: true,
})
const summary = {
  id: 'pete',
  name: 'Big Pete',
  visit_date: '2026-05-01',
  latitude: 55,
  longitude: 12,
  photos: [albumPhoto(1), albumPhoto(3)], // a2 has left the album
  troll_id: 7,
}

const editRoutes = (extra: Routes = {}): Routes => ({
  'GET /api/visits/v1': () => json(visitPage),
  'GET /api/lightroom/albums/pete/summary': () => json(summary),
  'POST /api/visits/v1/check-photos': () => json(visitPage),
  ...extra,
})

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const type = (label: RegExp | string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const sent = (fetch: ReturnType<typeof show>, method: string, url: string) => {
  const call = fetch.mock.calls.find(([u, init]) => u === url && init?.method === method)
  expect(call, `${method} ${url}`).toBeDefined()
  expect(call?.[1]?.headers).toMatchObject({ 'X-CSRF-Token': 'token-1' })
  return call?.[1]?.body ? JSON.parse(call[1].body as string) : undefined
}

describe('editing a visit', () => {
  placeSortableRows()

  it('saves captions, order, cover, removals and additions together', async () => {
    const fetch = show(
      '/visits/v1/edit',
      editRoutes({ 'PUT /api/visits/v1/photos': () => json(visitPage) }),
    )
    expect(await screen.findByText('No longer in this album')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save photos' })).toBeDisabled()
    type(/Story/, 'Typed but not saved')
    fireEvent.click(await screen.findByRole('button', { name: /Add album Photo 1/ }))
    await move('photo 3', 'ArrowUp')
    await move('photo 2', 'ArrowUp')
    fireEvent.click(screen.getByRole('radio', { name: 'Photo 3 is the cover' }))
    type('Caption for photo 1', 'New one')
    expect(screen.getByText('Unsaved photo changes')).toBeInTheDocument()
    click('Save photos')
    expect(await screen.findByText('Photos saved')).toBeInTheDocument()
    expect(sent(fetch, 'PUT', '/api/visits/v1/photos')).toEqual({
      photos: [
        { asset_id: 'a3', caption: 'New one' },
        { asset_id: 'a1', caption: '' },
        { asset_id: 'a2', caption: 'Two' },
      ],
      cover_asset_id: 'a2',
    })
    // Saving photos leaves the other form alone
    expect(screen.getByLabelText(/Story/)).toHaveValue('Typed but not saved')
  })

  it('saves details and keeps unsaved photo changes', async () => {
    const fetch = show(
      '/visits/v1/edit',
      editRoutes({ 'PATCH /api/visits/v1': () => json({ ...visitPage, story: 'New' }) }),
    )
    await screen.findByLabelText(/Story/)
    click('Remove photo 2')
    type(/Story/, 'New')
    click('Save details')
    expect(await screen.findByText('Details saved')).toBeInTheDocument()
    expect(sent(fetch, 'PATCH', '/api/visits/v1')).toEqual({
      visit_date: '2026-05-01',
      title: '',
      story: 'New',
    })
    expect(screen.getByText('Unsaved photo changes')).toBeInTheDocument()
    expect(screen.queryByLabelText('Caption for photo 2')).not.toBeInTheDocument()
  })

  it('flags photos missing from Lightroom', async () => {
    const checked = { ...visitPage, photos: [photo(1, { available: false }), photo(2)] }
    show('/visits/v1/edit', editRoutes({ 'POST /api/visits/v1/check-photos': () => json(checked) }))
    expect(await screen.findByText('Not available in Lightroom')).toBeInTheDocument()
  })

  it('keeps changes when saving photos fails, even without the album', async () => {
    show(
      '/visits/v1/edit',
      editRoutes({
        'GET /api/lightroom/albums/pete/summary': () => json({}, 404),
        'PUT /api/visits/v1/photos': () => json({ detail: 'Reload the album.' }, 422),
      }),
    )
    await screen.findByLabelText('Caption for photo 1')
    type('Caption for photo 1', 'Keep')
    click('Save photos')
    expect(await screen.findByText('Reload the album.')).toBeInTheDocument()
    expect(screen.getByLabelText('Caption for photo 1')).toHaveValue('Keep')
  })

  it('deletes only after confirmation, then shows the unvisited troll', async () => {
    const fetch = show(
      '/visits/v1/edit',
      editRoutes({
        'DELETE /api/visits/v1': () => new Response(null, { status: 204 }),
        'GET /api/trolls/7': () => json({ ...troll, visits: [] }),
      }),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Delete visit' }))
    const dialog = await screen.findByRole('dialog')
    expect(fetch.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, delete' }))
    expect(await screen.findByRole('link', { name: 'Add visit' })).toHaveAttribute(
      'href',
      '/trolls/7/visit',
    )
    sent(fetch, 'DELETE', '/api/visits/v1')
  })

  it('confirms before changing album', async () => {
    const moved = { ...visitPage, album_id: 'sallie', photos: [] }
    const fetch = show(
      '/visits/v1/album/confirm/sallie',
      editRoutes({
        'PUT /api/visits/v1/album': () => json(moved),
        'GET /api/lightroom/albums/sallie/summary': () => json({ ...summary, id: 'sallie' }),
      }),
    )
    expect(await screen.findByText(/removes the 2 selected photos/)).toBeInTheDocument()
    click('Change album')
    expect(await screen.findByText('No photos selected.')).toBeInTheDocument()
    expect(sent(fetch, 'PUT', '/api/visits/v1/album')).toEqual({ album_id: 'sallie' })
  })
})

describe('placing the troll from a photo', () => {
  it('saves at once from the visit editor and keeps unsaved changes', async () => {
    let latitude = 55
    const fetch = show(
      '/visits/v1/edit',
      editRoutes({
        'GET /api/visits/v1': () => json({ ...visitPage, troll_latitude: latitude }),
        'PUT /api/trolls/7/location': () => {
          latitude = 55.002
          return json({ ...troll, latitude })
        },
      }),
    )
    await screen.findByLabelText('Caption for photo 2')
    type('Caption for photo 1', 'Unsaved')
    type(/Story/, 'Unsaved story')
    click('Set troll location from photo 2')
    expect(await screen.findByText('Troll location saved')).toBeInTheDocument()
    expect(await screen.findByText('Troll location')).toBeInTheDocument()
    expect(sent(fetch, 'PUT', '/api/trolls/7/location')).toEqual({
      latitude: 55.002,
      longitude: 12,
    })
    expect(screen.getByLabelText('Caption for photo 1')).toHaveValue('Unsaved')
    expect(screen.getByLabelText(/Story/)).toHaveValue('Unsaved story')
  })

  it('is offered in the viewer on the troll page and reports failure', async () => {
    show('/trolls/7', {
      'GET /api/trolls/7': () => json(troll),
      'POST /api/visits/v1/check-photos': () => json(visitPage),
      'PUT /api/trolls/7/location': () => json({}, 500),
    })
    fireEvent.click(await screen.findByRole('button', { name: /Photo 1, taken/ }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: /Set troll location from/ }))
    expect(await within(dialog).findByText(/was not moved/)).toBeInTheDocument()
  })
})

describe('trolls', () => {
  it('offers delete only once there is no visit', async () => {
    show('/trolls/7', {
      'GET /api/trolls/7': () => json(troll),
      'POST /api/visits/v1/check-photos': () =>
        json({ ...visitPage, photos: [photo(1, { available: false }), photo(2)] }),
    })
    expect(await screen.findByText(/1 of this visit's photos/)).toBeInTheDocument()
    expect(screen.getByText('Two')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete troll' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Directions' })).toHaveAttribute(
      'href',
      'https://www.google.com/maps/dir/?api=1&destination=55,12',
    )
  })

  it('edits the troll', async () => {
    const fetch = show('/trolls/7/edit', {
      'GET /api/trolls/7': () => json(troll),
      'PATCH /api/trolls/7': () => json({ ...troll, name: 'Pete', visits: [] }),
    })
    await screen.findByLabelText(/Troll name/)
    type(/Troll name/, 'Pete')
    click('Save troll')
    expect(await screen.findByRole('heading', { name: 'Pete' })).toBeInTheDocument()
    expect(sent(fetch, 'PATCH', '/api/trolls/7')).toMatchObject({
      name: 'Pete',
      year_built: 2019,
      country: 'Denmark',
      region: '',
    })
  })

  it('adds a visit without changing the troll', async () => {
    let saved = false
    const fetch = show('/trolls/7/visit/albums/sallie', {
      'GET /api/trolls/7': () => json(saved ? troll : { ...troll, visits: [] }),
      'GET /api/lightroom/albums/sallie/summary': () =>
        json({ ...summary, id: 'sallie', name: 'Sallie', troll_id: null }),
      'POST /api/trolls/7/visits': () => {
        saved = true
        return json(troll, 201)
      },
      'POST /api/visits/v1/check-photos': () => json(visitPage),
    })
    expect(await screen.findByLabelText(/Visit date/)).toHaveValue('2026-05-01')
    fireEvent.click(screen.getByRole('checkbox', { name: /Photo 2,/ }))
    click('Save draft visit')
    expect(await screen.findByRole('link', { name: 'Edit visit' })).toBeInTheDocument()
    expect(sent(fetch, 'POST', '/api/trolls/7/visits')).toEqual({
      album_id: 'sallie',
      visit_date: '2026-05-01',
      title: '',
      story: '',
      photo_ids: ['a3'],
      cover_photo_id: 'a3',
    })
  })
})

describe('lists', () => {
  const list = {
    countries: ['Denmark'],
    visits: [
      {
        id: 'v1',
        troll_id: 7,
        troll_name: 'Big Pete',
        country: 'Denmark',
        visit_date: '2026-05-01',
        title: null,
        state: 'draft',
        cover: { asset_id: 'a1', width: 600, height: 400 },
        photo_count: 2,
      },
    ],
  }

  it('sorts and filters visits', async () => {
    const fetch = show('/visits', {
      'GET /api/visits': () => json(list),
      'GET /api/visits?sort=oldest': () => json(list),
      'GET /api/visits?sort=oldest&state=published': () => json({ ...list, visits: [] }),
    })
    expect(await screen.findByRole('link', { name: 'Big Pete' })).toBeInTheDocument()
    type('Order', 'oldest')
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith('/api/visits?sort=oldest', expect.anything()),
    )
    type('Publication', 'published')
    expect(await screen.findByText('No visits match these filters.')).toBeInTheDocument()
  })

  it('filters the map by visited', async () => {
    const trolls = [
      {
        id: 1,
        name: 'Seen',
        latitude: 1,
        longitude: 1,
        country: null,
        visited: true,
        cover: null,
        state: 'draft',
      },
      {
        id: 2,
        name: 'Unseen',
        latitude: 2,
        longitude: 2,
        country: null,
        visited: false,
        cover: null,
        state: null,
      },
    ]
    show('/map', { 'GET /api/trolls': () => json(trolls) })
    expect(await screen.findByText('1 visited, 1 not visited')).toBeInTheDocument()
    expect(screen.getByTestId('map')).toHaveTextContent('Seen,Unseen')
    fireEvent.click(screen.getByRole('radio', { name: 'Not visited' }))
    expect(screen.getByTestId('map')).toHaveTextContent(/^Unseen$/)
    expect(screen.queryByRole('link', { name: 'Seen' })).not.toBeInTheDocument()
  })
})
