import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { TrollSummary } from '../src/api/trolls'
import { move, placeSortableRows } from './drag'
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

placeSortableRows()

const names = () =>
  screen.getAllByRole('listitem').map((row) => within(row).getByRole('link').textContent)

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
    await move('Anna', 'ArrowDown')
    expect(await screen.findByText('Order saved')).toBeInTheDocument()
    expect(saves(fetch)).toEqual([{ troll_ids: [2, 1, 3] }])
    expect(names()).toEqual(['Bo', 'Anna', 'Cleo'])
  })

  it('returns to the saved order when saving fails', async () => {
    open({ 'PUT /api/trolls/order': () => json({ detail: 'Your trolls have changed.' }, 409) })
    await screen.findByRole('link', { name: 'Anna' })
    await move('Anna', 'ArrowDown')
    expect(await screen.findByText('The new order was not saved')).toBeInTheDocument()
    expect(screen.getByText('Your trolls have changed.')).toBeInTheDocument()
    await waitFor(() => expect(names()).toEqual(['Anna', 'Bo', 'Cleo']))
    expect(screen.queryByText('Order saved')).not.toBeInTheDocument()
  })
})
