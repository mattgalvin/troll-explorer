import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { fitPhoto, PhotoViewer } from '../src/components/PhotoViewer'
import { Sources } from './render'

const photos = [
  { assetId: 'a1', label: 'First', width: 600, height: 400 },
  { assetId: 'a2', label: 'Second', width: 400, height: 600, caption: 'By the tree' },
  { assetId: 'a3', label: 'Third' },
]

function Viewer({ list = photos }) {
  const [index, setIndex] = useState<number | null>(0)
  return (
    <PhotoViewer photos={list} index={index} onIndex={setIndex} onClose={() => setIndex(null)} />
  )
}
const show = (list = photos) =>
  render(
    <MantineProvider>
      <Sources>
        <Viewer list={list} />
      </Sources>
    </MantineProvider>,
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
