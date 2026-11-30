import { MantineProvider } from '@mantine/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { TrollMap } from '../src/components/TrollMap'
import { json, Sources } from './render'

const troll = (
  id: number,
  latitude: number,
  longitude: number,
  visited: boolean,
  cover_asset_id: string | null = null,
) => ({
  cover: cover_asset_id ? { asset_id: cover_asset_id, width: 200, height: 300 } : null,
  id,
  name: `Troll ${id}`,
  latitude,
  longitude,
  country: null,
  visited,
  href: `/trolls/${id}`,
  note: visited ? 'Visited' : 'Not visited',
})

function show(trolls: ReturnType<typeof troll>[]) {
  vi.stubGlobal('fetch', async () =>
    json({ map_tile_url: 'https://tiles.example/{z}/{x}/{y}.png', map_attribution: 'Test map' }),
  )
  render(
    <MantineProvider>
      <Sources>
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter>
            <TrollMap label="Map" trolls={trolls} />
          </MemoryRouter>
        </QueryClientProvider>
      </Sources>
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

  it('shows the cover photo in the popup', async () => {
    show([troll(1, 55, 12, true, 'a1'), troll(2, 40, -100, false)])
    expect(screen.queryByRole('img', { name: 'Cover photo of Troll 1' })).not.toBeInTheDocument()
    fireEvent.click(await screen.findByTitle('Troll 1 (visited)'))
    const cover = await screen.findByRole('img', { name: 'Cover photo of Troll 1' })
    expect(cover).toHaveAttribute('src', '/api/lightroom/assets/a1/thumbnail2x')
    expect(cover).toHaveStyle({ objectFit: 'contain' })
    expect(cover.style.aspectRatio).toContain('0.666')
    // 160 pixels, which Mantine writes in rem
    expect(cover.parentElement?.getAttribute('style')).toContain('10rem')
  })

  it('shows no photo for a troll without a cover', async () => {
    show([troll(2, 40, -100, false)])
    fireEvent.click(await screen.findByTitle('Troll 2 (not visited)'))
    await screen.findByRole('link', { name: 'Troll 2' })
    expect(screen.queryByRole('img', { name: /Cover photo/ })).not.toBeInTheDocument()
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
