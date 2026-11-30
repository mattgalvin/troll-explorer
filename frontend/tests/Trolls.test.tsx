import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TrollSummary } from '../src/api/trolls'
import { json, type Routes, show } from './render'

const troll = (id: number, name: string, extra: Partial<TrollSummary> = {}): TrollSummary => ({
  id,
  name,
  latitude: 55,
  longitude: 12,
  country: 'Denmark',
  visited: true,
  cover: null,
  state: 'draft',
  ...extra,
})
const trolls = [
  troll(1, 'Anna', { state: 'published' }),
  troll(2, 'Bo'),
  troll(3, 'Cleo', { visited: false, state: null }),
]

const ROW = 80

// jsdom has no layout, so each row is given a place for the keyboard to move between
beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const rows = [...document.querySelectorAll('ol > li')]
    const index = rows.findIndex((row) => row === this || row.contains(this))
    return new DOMRect(0, Math.max(index, 0) * ROW, 600, ROW - 10)
  })
  Element.prototype.scrollIntoView = () => {}
})
afterEach(() => vi.restoreAllMocks())

const names = () =>
  screen.getAllByRole('listitem').map((row) => within(row).getByRole('link').textContent)

const pause = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)))

/** Picks a troll up by its handle, moves it down one place and drops it. */
async function moveDown(name: string) {
  const handle = screen.getByRole('button', { name: `Move ${name}` })
  handle.focus()
  fireEvent.keyDown(handle, { code: 'Space' }) // pick up
  await pause()
  for (const code of ['ArrowDown', 'Space']) {
    fireEvent.keyDown(document, { code })
    await pause()
  }
}

const open = (routes: Routes = {}) =>
  show('/trolls', { 'GET /api/trolls': () => json(trolls), ...routes })

const saves = (fetch: ReturnType<typeof open>) =>
  fetch.mock.calls
    .filter(([url]) => url === '/api/trolls/order')
    .map(([, init]) => JSON.parse(init?.body as string) as unknown)

describe('manage trolls', () => {
  it('lists the trolls in order with their state and a way to add one', async () => {
    open()
    expect(await screen.findByRole('link', { name: 'Anna' })).toHaveAttribute('href', '/trolls/1')
    expect(names()).toEqual(['Anna', 'Bo', 'Cleo'])
    const rows = screen.getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('Published')
    expect(rows[1]).toHaveTextContent('Draft')
    expect(rows[2]).toHaveTextContent('No visit')
    expect(screen.getByRole('link', { name: 'Add troll' })).toHaveAttribute('href', '/trolls/new')
  })

  it('says when there are none', async () => {
    open({ 'GET /api/trolls': () => json([]) })
    expect(await screen.findByText('No trolls yet.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add troll' })).toBeInTheDocument()
  })

  it('saves a new order as soon as a troll is dropped', async () => {
    const fetch = open({ 'PUT /api/trolls/order': () => new Response(null, { status: 204 }) })
    await screen.findByRole('link', { name: 'Anna' })
    await moveDown('Anna')
    expect(await screen.findByText('Order saved')).toBeInTheDocument()
    expect(saves(fetch)).toEqual([{ troll_ids: [2, 1, 3] }])
    expect(names()).toEqual(['Bo', 'Anna', 'Cleo'])
  })

  it('returns to the saved order when saving fails', async () => {
    open({ 'PUT /api/trolls/order': () => json({ detail: 'Your trolls have changed.' }, 409) })
    await screen.findByRole('link', { name: 'Anna' })
    await moveDown('Anna')
    expect(await screen.findByText('The new order was not saved')).toBeInTheDocument()
    expect(screen.getByText('Your trolls have changed.')).toBeInTheDocument()
    await waitFor(() => expect(names()).toEqual(['Anna', 'Bo', 'Cleo']))
    expect(screen.queryByText('Order saved')).not.toBeInTheDocument()
  })
})
