import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Point } from '../src/api/location'
import { json, type Routes, show } from './render'

// The real map has its own test; here it only needs to report and move the pin
vi.mock('../src/components/LocationMap', () => ({
  LocationMap: ({ value, onChange }: { value: Point | null; onChange?: (p: Point) => void }) => (
    <div>
      <span data-testid="pin">{value ? `${value.latitude},${value.longitude}` : 'no pin'}</span>
      {onChange && (
        <button type="button" onClick={() => onChange({ latitude: 56.5, longitude: 10.25 })}>
          Move pin
        </button>
      )}
    </div>
  ),
}))

const photo = (id: string, day: string) => ({
  id,
  captured_at: `${day}T10:00:00`,
  width: 600,
  height: 400,
  has_location: true,
})
const summary = {
  id: 'pete',
  name: 'Big Pete',
  visit_date: '2026-05-01',
  latitude: 55.002,
  longitude: 12.002,
  photos: [photo('a1', '2026-05-02'), photo('a2', '2026-05-01')],
  troll_id: null,
}
const saved = {
  id: 7,
  name: 'Big Pete',
  latitude: 55.002,
  longitude: 12.002,
  description: null,
  country: 'Denmark',
  region: null,
  year_built: null,
  official_url: null,
  status: 'unknown',
  visits: [
    {
      id: 'v1',
      visit_date: '2026-05-01',
      title: null,
      story: 'We **walked**. <b>raw</b> ![x](https://evil.example/x.png)',
      state: 'draft',
      photos: [{ id: 'p1', asset_id: 'a2', is_cover: true, captured_at: '2026-05-01T10:00:00' }],
    },
  ],
}

const REVIEW = '/trolls/new/albums/pete'
const routes = (extra: Routes = {}, album: object = summary): Routes => ({
  'GET /api/lightroom/albums/pete/summary': () => json(album),
  'POST /api/trolls/duplicate-check': () => json([]),
  'POST /api/trolls/with-visit': () => json(saved, 201),
  ...extra,
})
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const saveButton = () => screen.findByRole('button', { name: 'Save troll and draft visit' })
const include = (n: number) => screen.getByRole('checkbox', { name: new RegExp(`Photo ${n},`) })
const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })

function sentTroll(fetch: ReturnType<typeof show>) {
  const call = fetch.mock.calls.find(([url]) => url === '/api/trolls/with-visit')
  expect(call?.[1]?.headers).toMatchObject({ 'X-CSRF-Token': 'token-1' })
  return JSON.parse(call?.[1]?.body as string)
}

describe('choosing an album', () => {
  it('links used albums to their troll', async () => {
    show('/trolls/new', {
      'GET /api/lightroom/connection': () => json({ configured: true, status: 'connected' }),
      'GET /api/trolls/used-albums': () => json({ pete: 7 }),
      'GET /api/lightroom/folders?offset=0': () =>
        json({
          folder: null,
          path: [],
          folders: [],
          albums: [
            { id: 'pete', name: 'Big Pete' },
            { id: 'sallie', name: 'Little Sallie' },
          ],
          next_offset: null,
        }),
    })
    const used = await screen.findByRole('link', { name: /Big Pete/ })
    expect(used).toHaveAttribute('href', '/trolls/7')
    expect(within(used).getByText('Added')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Little Sallie' })).toHaveAttribute(
      'href',
      '/trolls/new/albums/sallie',
    )
  })

  it('opens the existing troll for a used album address', async () => {
    show(REVIEW, routes({ 'GET /api/trolls/7': () => json(saved) }, { ...summary, troll_id: 7 }))
    expect(await screen.findByRole('heading', { name: 'Big Pete' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Save troll/ })).not.toBeInTheDocument()
  })
})

describe('reviewing a new troll', () => {
  it('prefills from the album with no photos selected', async () => {
    show(REVIEW, routes())
    await saveButton()
    expect(screen.getByLabelText(/Troll name/)).toHaveValue('Big Pete')
    expect(screen.getByLabelText(/Visit date/)).toHaveValue('2026-05-01')
    expect(screen.getByTestId('pin')).toHaveTextContent('55.002,12.002')
    expect(screen.getByText('0 of 2 photos selected')).toBeInTheDocument()
    expect(include(1)).not.toBeChecked()
    expect(screen.queryByLabelText(/rating|parking/i)).not.toBeInTheDocument()
  })

  it('saves selected photos in order, with the first as cover', async () => {
    const fetch = show(REVIEW, routes({ 'GET /api/trolls/7': () => json(saved) }))
    await saveButton()
    fireEvent.click(include(2))
    fireEvent.click(include(1))
    type(/Story/, 'We walked.')
    type(/Country/, 'Denmark')
    fireEvent.click(button('Move pin'))
    fireEvent.click(await saveButton())
    expect(await screen.findByText('Draft')).toBeInTheDocument()
    expect(sentTroll(fetch)).toMatchObject({
      album_id: 'pete',
      latitude: 56.5,
      longitude: 10.25,
      visit_date: '2026-05-01',
      story: 'We walked.',
      country: 'Denmark',
      year_built: null,
      photo_ids: ['a2', 'a1'],
      cover_photo_id: 'a2',
    })
  })

  it('lets the cover be changed, and moves it if deselected', async () => {
    const fetch = show(REVIEW, routes({ 'GET /api/trolls/7': () => json(saved) }))
    await saveButton()
    fireEvent.click(include(1))
    fireEvent.click(include(2))
    fireEvent.click(button(/Make Photo 2.*cover/))
    expect(screen.getByRole('button', { name: /Make Photo 1.*cover/ })).toBeInTheDocument()
    fireEvent.click(include(2))
    fireEvent.click(await saveButton())
    await screen.findByText('Draft')
    expect(sentTroll(fetch)).toMatchObject({ photo_ids: ['a1'], cover_photo_id: 'a1' })
  })

  it('leaves unknown values blank and requires them', async () => {
    const empty = { ...summary, visit_date: null, latitude: null, longitude: null, photos: [] }
    const fetch = show(REVIEW, routes({}, empty))
    fireEvent.click(await saveButton())
    expect(screen.getByText('This album has no photos.')).toBeInTheDocument()
    expect(screen.getByTestId('pin')).toHaveTextContent('no pin')
    expect(await screen.findByText('Enter the visit date')).toBeInTheDocument()
    expect(screen.getByText(/Enter a latitude/)).toBeInTheDocument()
    expect(fetch.mock.calls.some(([url]) => url.startsWith('/api/trolls'))).toBe(false)
    fireEvent.click(button('Move pin'))
    await waitFor(() => expect(screen.queryByText(/Enter a latitude/)).not.toBeInTheDocument())
  })

  it('warns about a likely duplicate before saving', async () => {
    const match = { id: 3, name: 'Pete', distance_metres: 40, nearby: true, similar_name: false }
    const fetch = show(
      REVIEW,
      routes({
        'POST /api/trolls/duplicate-check': () => json([match]),
        'GET /api/trolls/7': () => json(saved),
      }),
    )
    fireEvent.click(await saveButton())
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('Pete: 40 m away')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Go back' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(fetch.mock.calls.some(([url]) => url === '/api/trolls/with-visit')).toBe(false)
    fireEvent.click(await saveButton())
    fireEvent.click(await screen.findByRole('button', { name: 'Save anyway' }))
    expect(await screen.findByText('Draft')).toBeInTheDocument()
  })

  it.each([
    [502, { code: 'lightroom_unavailable', detail: 'Lightroom is not responding.' }, /not respond/],
    [422, { detail: [{ msg: 'bad' }] }, /Check the values/],
    [401, { detail: 'Sign in required' }, /session has ended/],
    [
      409,
      { code: 'album_in_use', detail: 'This album already belongs to a troll.', troll_id: 4 },
      /already belongs/,
    ],
  ])('keeps the entry when saving fails with %i', async (status, body, message) => {
    show(REVIEW, routes({ 'POST /api/trolls/with-visit': () => json(body, status) }))
    await saveButton()
    type(/Story/, 'Keep me')
    fireEvent.click(include(1))
    fireEvent.click(await saveButton())
    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(screen.getByLabelText(/Story/)).toHaveValue('Keep me')
    expect(include(1)).toBeChecked()
    if (status === 409) {
      expect(screen.getByRole('link', { name: 'Open that troll' })).toHaveAttribute(
        'href',
        '/trolls/4',
      )
    }
  })

  it('retries an album that could not be read', async () => {
    let calls = 0
    show(
      REVIEW,
      routes({
        'GET /api/lightroom/albums/pete/summary': () =>
          ++calls === 1 ? json({}, 502) : json(summary),
      }),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await saveButton()).toBeInTheDocument()
  })
})

describe('placing the troll from a photo', () => {
  const placed = {
    ...summary,
    photos: [
      { ...photo('a1', '2026-05-02'), latitude: 55.1234567, longitude: 12.5 },
      { ...photo('a2', '2026-05-01'), latitude: null, longitude: null },
    ],
  }

  it('moves the pin to where a photo was taken, selected or not, and saves it', async () => {
    const fetch = show(REVIEW, routes({ 'GET /api/trolls/7': () => json(saved) }, placed))
    await saveButton()
    expect(screen.queryByRole('button', { name: /location from Photo 2/ })).not.toBeInTheDocument()
    fireEvent.click(button(/Set troll location from Photo 1/))
    expect(screen.getByTestId('pin')).toHaveTextContent('55.123457,12.5')
    expect(screen.getByText('Troll location')).toBeInTheDocument()
    expect(include(1)).not.toBeChecked()
    fireEvent.click(button('Move pin'))
    expect(screen.queryByText('Troll location')).not.toBeInTheDocument()
    fireEvent.click(button(/Set troll location from Photo 1/))
    fireEvent.click(await saveButton())
    await screen.findByText('Draft')
    expect(sentTroll(fetch)).toMatchObject({ latitude: 55.123457, longitude: 12.5 })
  })

  it('is offered while viewing the photo', async () => {
    show(REVIEW, routes({}, placed))
    await saveButton()
    fireEvent.click(button(/^View Photo 1/))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: /Set troll location from/ }))
    expect(within(dialog).getByText('Troll location')).toBeInTheDocument()
    expect(screen.getByTestId('pin')).toHaveTextContent('55.123457,12.5')
  })
})

describe('the troll page', () => {
  it('renders the story as Markdown without raw HTML or remote images', async () => {
    show('/trolls/7', { 'GET /api/trolls/7': () => json(saved) })
    expect((await screen.findByText('walked')).tagName).toBe('STRONG')
    expect(document.querySelector('b')).toBeNull()
    expect(document.querySelector('img[src*="evil"]')).toBeNull()
    expect(screen.getByAltText('Photo 1, taken 2026-05-01 (cover)')).toHaveAttribute(
      'src',
      '/api/lightroom/assets/a2/640',
    )
  })
})
