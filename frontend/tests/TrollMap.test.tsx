import { MantineProvider } from '@mantine/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { TrollMap } from '../src/components/TrollMap'
import { json } from './render'

const troll = (id: number, latitude: number, longitude: number, visited: boolean) => ({
  id,
  name: `Troll ${id}`,
  latitude,
  longitude,
  country: null,
  visited,
})

function show(trolls: ReturnType<typeof troll>[]) {
  vi.stubGlobal('fetch', async () =>
    json({ map_tile_url: 'https://tiles.example/{z}/{x}/{y}.png', map_attribution: 'Test map' }),
  )
  render(
    <MantineProvider>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <TrollMap trolls={trolls} />
        </MemoryRouter>
      </QueryClientProvider>
    </MantineProvider>,
  )
}

describe('TrollMap', () => {
  it('marks visited and unvisited trolls differently and links to them', async () => {
    show([troll(1, 55, 12, true), troll(2, 40, -100, false)])
    const visited = await screen.findByTitle('Troll 1 (visited)')
    const unvisited = screen.getByTitle('Troll 2 (not visited)')
    expect(visited.querySelector('path[stroke-dasharray]')).toBeNull()
    expect(unvisited.querySelector('path[stroke-dasharray]')).not.toBeNull()
    expect(unvisited).toHaveTextContent('?')
    fireEvent.click(unvisited)
    expect(await screen.findByRole('link', { name: 'Troll 2' })).toHaveAttribute(
      'href',
      '/trolls/2',
    )
  })

  it('groups trolls that are close together when zoomed out', async () => {
    show([troll(1, 55, 12, true), troll(2, 55.00001, 12.00001, false), troll(3, -33, 151, false)])
    expect(await screen.findByTitle('2 trolls. Select to zoom in.')).toBeInTheDocument()
    expect(screen.getByTitle('Troll 3 (not visited)')).toBeInTheDocument()
    expect(screen.queryByTitle('Troll 1 (visited)')).not.toBeInTheDocument()
    fireEvent.click(screen.getByTitle('2 trolls. Select to zoom in.'))
    expect(await screen.findByTitle('Troll 1 (visited)')).toBeInTheDocument()
  })
})
