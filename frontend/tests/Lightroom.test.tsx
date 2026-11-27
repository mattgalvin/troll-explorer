import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { json, show } from './render'

const connected = { configured: true, status: 'connected' }
const folder = {
  folder: { id: 'trolls', name: 'Thomas Dambo Trolls' },
  path: [],
  folders: [],
  albums: [{ id: 'pete', name: 'Big Pete' }],
  next_offset: null,
}
const photo = (id: string) => ({
  id,
  captured_at: '2026-05-01T10:00:00',
  width: 600,
  height: 400,
  has_location: true,
})
const album = (ids: string[], next: string | null) => ({
  album: { id: 'pete', name: 'Big Pete' },
  folder_id: 'trolls',
  photos: ids.map(photo),
  next_cursor: next,
})

const state = (body: unknown) => ({ 'GET /api/lightroom/connection': () => json(body) })

describe('connection', () => {
  it('offers to connect', async () => {
    show('/lightroom', state({ configured: true, status: 'disconnected' }))
    const link = await screen.findByRole('link', { name: 'Connect Lightroom' })
    expect(link).toHaveAttribute('href', '/api/lightroom/connect')
  })

  it('offers to reconnect when lapsed', async () => {
    show('/lightroom', state({ configured: true, status: 'lapsed' }))
    expect(await screen.findByRole('link', { name: 'Reconnect Lightroom' })).toBeInTheDocument()
  })

  it('says when it is not set up', async () => {
    show('/lightroom', state({ configured: false, status: 'disconnected' }))
    expect(await screen.findByText('Lightroom is not set up')).toBeInTheDocument()
  })

  it('disconnects with the CSRF token', async () => {
    let status = 'connected'
    const fetch = show('/lightroom', {
      'GET /api/lightroom/connection': () => json({ configured: true, status }),
      'GET /api/lightroom/folders?offset=0': () => json(folder),
      'DELETE /api/lightroom/connection': () => {
        status = 'disconnected'
        return new Response(null, { status: 204 })
      },
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }))
    expect(await screen.findByRole('link', { name: 'Connect Lightroom' })).toBeInTheDocument()
    expect(screen.queryByText('Big Pete')).not.toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith(
      '/api/lightroom/connection',
      expect.objectContaining({ headers: { 'X-CSRF-Token': 'token-1' } }),
    )
  })

  it('shows the lapsed state found while browsing', async () => {
    let status = 'connected'
    show('/lightroom', {
      'GET /api/lightroom/connection': () => json({ configured: true, status }),
      'GET /api/lightroom/folders?offset=0': () => {
        status = 'lapsed'
        return json({ code: 'lightroom_lapsed', detail: 'Reconnect your account.' }, 409)
      },
    })
    expect(await screen.findByRole('link', { name: 'Reconnect Lightroom' })).toBeInTheDocument()
  })
})

describe('browsing', () => {
  it('lists albums and shows more', async () => {
    show('/lightroom', {
      ...state(connected),
      'GET /api/lightroom/folders?offset=0': () => json({ ...folder, next_offset: 1 }),
      'GET /api/lightroom/folders?offset=1': () =>
        json({ ...folder, albums: [{ id: 'sallie', name: 'Little Sallie' }] }),
    })
    const link = await screen.findByRole('link', { name: 'Big Pete' })
    expect(link).toHaveAttribute('href', '/lightroom/albums/pete')
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }))
    expect(await screen.findByRole('link', { name: 'Little Sallie' })).toBeInTheDocument()
  })

  it('explains a failure and tries again', async () => {
    let calls = 0
    show('/lightroom', {
      ...state(connected),
      'GET /api/lightroom/folders?offset=0': () =>
        ++calls === 1
          ? json({ code: 'lightroom_unavailable', detail: 'Lightroom is not responding.' }, 502)
          : json(folder),
    })
    expect(await screen.findByText('Lightroom is not responding.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('link', { name: 'Big Pete' })).toBeInTheDocument()
  })

  it('shows album photos page by page', async () => {
    show('/lightroom/albums/pete', {
      'GET /api/lightroom/albums/pete/photos': () => json(album(['a1'], 'next/1')),
      'GET /api/lightroom/albums/pete/photos?cursor=next%2F1': () => json(album(['a2'], null)),
    })
    const first = await screen.findByAltText('Photo 1, taken 2026-05-01')
    expect(first).toHaveAttribute('src', '/api/lightroom/assets/a1/thumbnail2x')
    fireEvent.click(screen.getByRole('button', { name: 'Show more photos' }))
    expect(await screen.findByAltText('Photo 2, taken 2026-05-01')).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Show more photos' })).not.toBeInTheDocument(),
    )
  })

  it('opens a larger photo', async () => {
    show('/lightroom/albums/pete', {
      'GET /api/lightroom/albums/pete/photos': () => json(album(['a1'], null)),
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Photo 1, taken 2026-05-01' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog.querySelector('img')).toHaveAttribute('src', '/api/lightroom/assets/a1/1280')
  })

  it('replaces a failed image with a placeholder that can retry', async () => {
    show('/lightroom/albums/pete', {
      'GET /api/lightroom/albums/pete/photos': () => json(album(['a1'], null)),
    })
    fireEvent.error(await screen.findByAltText('Photo 1, taken 2026-05-01'))
    expect(screen.getByText('Image unavailable')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Retry/ }))
    expect(screen.getByAltText('Photo 1, taken 2026-05-01')).toHaveAttribute(
      'src',
      '/api/lightroom/assets/a1/thumbnail2x?attempt=1',
    )
  })

  it('returns to sign-in if the session has ended', async () => {
    show('/lightroom/albums/pete', {
      'GET /api/lightroom/albums/pete/photos': () => json({ detail: 'Sign in required' }, 401),
    })
    expect(await screen.findByRole('link', { name: 'Sign in with Google' })).toBeInTheDocument()
  })
})
