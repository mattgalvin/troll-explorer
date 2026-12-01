import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { StrictMode, useState } from 'react'
import { type InitialEntry, MemoryRouter, useLocation, useNavigate } from 'react-router'
import { describe, expect, it } from 'vitest'
import { fitPhoto, PhotoViewer } from '../src/components/PhotoViewer'
import { phoneScreen, Sources } from './render'

const photos = [
  { assetId: 'a1', label: 'First', width: 600, height: 400 },
  { assetId: 'a2', label: 'Second', width: 400, height: 600, caption: 'By the tree' },
  { assetId: 'a3', label: 'Third' },
]

function Viewer({ list = photos, start = 0 as number | null }) {
  const [index, setIndex] = useState<number | null>(start)
  return (
    <>
      <button onClick={() => setIndex(0)}>Open</button>
      <PhotoViewer photos={list} index={index} onIndex={setIndex} onClose={() => setIndex(null)} />
    </>
  )
}

/** Stands in for the browser: shows where its history is, and goes back. */
function History() {
  const location = useLocation()
  const navigate = useNavigate()
  const covering = (location.state as { covering?: string } | null)?.covering
  return (
    <>
      <output>{`${location.pathname} ${covering ? 'covered' : 'bare'}`}</output>
      <button onClick={() => void navigate(-1)}>Browser back</button>
    </>
  )
}

const show = (
  list = photos,
  { start = 0 as number | null, entries = ['/gallery', '/gallery/v1'] as InitialEntry[] } = {},
) =>
  render(
    <StrictMode>
      <MantineProvider env="test">
        <Sources>
          <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
            <Viewer list={list} start={start} />
            <History />
          </MemoryRouter>
        </Sources>
      </MantineProvider>
    </StrictMode>,
  )
const button = (name: string) => screen.getByRole('button', { name })
const shown = () => screen.getByRole('dialog').querySelector('img')!
const showing = (asset: string) => expect(shown().getAttribute('src')).toContain(`/${asset}/`)

describe('fitPhoto', () => {
  it('fills the height for a tall photo and the width for a wide one', () => {
    const tall = fitPhoto(2 / 3, 1600, 1000)
    expect(tall.height).toBeGreaterThanOrEqual(811)
    expect(tall.height).toBeLessThanOrEqual(812)
    expect(tall.width).toBe(541)
    const wide = fitPhoto(3, 1000, 1000)
    expect(wide).toEqual({ width: 888, height: 296 })
  })

  it('keeps the shape and stays inside a small screen', () => {
    for (const ratio of [0.5, 1, 1.5, 2]) {
      const size = fitPhoto(ratio, 360, 640)
      expect(size.width).toBeLessThanOrEqual(360)
      expect(size.height).toBeLessThanOrEqual(640)
      expect(size.width / size.height).toBeCloseTo(ratio, 1)
    }
  })
})

describe('PhotoViewer', () => {
  it('steps through with the buttons, going round at the ends', async () => {
    show()
    await screen.findByRole('dialog', { name: 'First' })
    showing('a1')
    fireEvent.click(button('Previous photo'))
    showing('a3')
    expect(screen.getByText('3 of 3')).toBeInTheDocument()
    fireEvent.click(button('Next photo'))
    showing('a1')
    fireEvent.click(button('Next photo'))
    showing('a2')
    expect(screen.getByText('By the tree')).toBeInTheDocument()
    expect(screen.getByText('2 of 3')).toBeInTheDocument()
  })

  it('responds to the arrow keys and swipes', async () => {
    show()
    await screen.findByRole('dialog')
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    showing('a3')
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    showing('a1')
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    showing('a2')
    const swipe = (from: number, to: number) => {
      const area = shown().parentElement!
      const start = [{ clientX: from, clientY: 0 }]
      // Real events list the finger in both, and the scroll lock reads the second
      fireEvent.touchStart(area, { touches: start, changedTouches: start })
      fireEvent.touchEnd(area, { changedTouches: [{ clientX: to }] })
    }
    swipe(200, 180) // too short to count
    showing('a2')
    swipe(200, 50)
    showing('a3')
    swipe(50, 200)
    showing('a2')
    swipe(200, 50)
    swipe(200, 50)
    showing('a1') // round from the last
  })

  it('sizes the picture to the shape of each photo', async () => {
    show()
    await screen.findByRole('dialog')
    const size = () => [
      shown().style.height,
      shown().closest('div[style*="width"]')?.getAttribute('style'),
    ]
    const wide = size()
    fireEvent.click(button('Next photo'))
    expect(size()).not.toEqual(wide)
  })

  it('closes', async () => {
    show()
    await screen.findByRole('dialog')
    fireEvent.click(button('Close'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('has no arrows for a single photo', async () => {
    show(photos.slice(0, 1))
    await screen.findByRole('dialog')
    expect(screen.queryByRole('button', { name: 'Next photo' })).not.toBeInTheDocument()
  })
})

describe('PhotoViewer on a phone', () => {
  const place = () => document.querySelector('output')!.textContent
  const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  // The dialog hides the rest of the page from screen readers, and so from role queries
  const back = () => fireEvent.click(screen.getByText('Browser back'))

  it('fills the screen', async () => {
    phoneScreen()
    show()
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveAttribute('data-full-screen', 'true')
    expect(shown().style.height).toBe('100%')
    expect(screen.getByRole('button', { name: 'Next photo' })).toBeInTheDocument()
    expect(screen.getByText('1 of 3')).toBeInTheDocument()
  })

  it('closes on Back without leaving the page', async () => {
    phoneScreen()
    show()
    await screen.findByRole('dialog')
    await waitFor(() => expect(place()).toBe('/gallery/v1 covered'))
    fireEvent.click(button('Next photo')) // stepping through adds nothing to the history
    back()
    await closed()
    expect(place()).toBe('/gallery/v1 bare')
    back()
    expect(place()).toBe('/gallery bare')
  })

  it.each(['Close', 'Escape'])('leaves no extra history after %s', async (how) => {
    phoneScreen()
    show(photos, { start: null })
    for (let time = 0; time < 2; time += 1) {
      fireEvent.click(screen.getByText('Open'))
      await screen.findByRole('dialog')
      await waitFor(() => expect(place()).toBe('/gallery/v1 covered'))
      if (how === 'Close') fireEvent.click(button('Close'))
      else fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
      await closed()
      await waitFor(() => expect(place()).toBe('/gallery/v1 bare'))
    }
    back()
    expect(place()).toBe('/gallery bare')
  })

  it('removes the entry left by reloading while open', async () => {
    phoneScreen()
    // As the browser keeps it: the extra entry is current, and the viewer starts closed
    const left = { pathname: '/gallery/v1', state: { covering: 'a1' } }
    show(photos, { start: null, entries: ['/gallery', '/gallery/v1', left] })
    await waitFor(() => expect(place()).toBe('/gallery/v1 bare'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    back() // only one entry was removed
    expect(place()).toBe('/gallery bare')
  })

  it('does not take a swipe from two fingers', async () => {
    phoneScreen()
    show()
    await screen.findByRole('dialog')
    const area = shown().parentElement!
    const two = [
      { clientX: 200, clientY: 0 },
      { clientX: 220, clientY: 0 },
    ]
    fireEvent.touchStart(area, { touches: two.slice(0, 1), changedTouches: two.slice(0, 1) })
    fireEvent.touchStart(area, { touches: two, changedTouches: two.slice(1) })
    fireEvent.touchEnd(area, { changedTouches: [{ clientX: 50 }] })
    showing('a1')
  })

  it('adds nothing to the history in a dialog', async () => {
    show()
    await screen.findByRole('dialog')
    expect(place()).toBe('/gallery/v1 bare')
    expect(screen.getByRole('dialog')).not.toHaveAttribute('data-full-screen')
  })
})
