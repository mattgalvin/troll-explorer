import { MantineProvider } from '@mantine/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Point } from '../src/api/location'
import { LocationMap } from '../src/components/LocationMap'
import { json, Sources } from './render'

function show(value: Point | null, onChange?: (point: Point) => void) {
  vi.stubGlobal('fetch', async () =>
    json({ map_tile_url: 'https://tiles.example/{z}/{x}/{y}.png', map_attribution: 'Test map' }),
  )
  render(
    <MantineProvider>
      <Sources>
        <QueryClientProvider client={new QueryClient()}>
          <LocationMap label="Troll location" value={value} onChange={onChange} />
        </QueryClientProvider>
      </Sources>
    </MantineProvider>,
  )
}

describe('LocationMap', () => {
  it('shows a pin and the tile attribution', async () => {
    show({ latitude: 55, longitude: 12 }, () => {})
    expect(await screen.findByTitle('Troll location')).toHaveClass('leaflet-marker-draggable')
    expect(screen.getByText('Test map')).toBeInTheDocument()
  })

  it('cannot be moved when read only', async () => {
    show({ latitude: 55, longitude: 12 })
    expect(await screen.findByTitle('Troll location')).not.toHaveClass('leaflet-marker-draggable')
  })

  it('places a pin where the map is clicked', async () => {
    const onChange = vi.fn()
    show(null, onChange)
    const map = await waitFor(() => {
      const found = document.querySelector('.leaflet-container')
      expect(found).not.toBeNull()
      return found!
    })
    expect(screen.queryByTitle('Troll location')).not.toBeInTheDocument()
    fireEvent.click(map, { clientX: 0, clientY: 0 })
    expect(onChange).toHaveBeenCalledWith({
      latitude: expect.any(Number),
      longitude: expect.any(Number),
    })
  })
})
