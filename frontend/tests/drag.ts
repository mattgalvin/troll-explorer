import { act, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'

const ROW = 80

/** jsdom has no layout, so each row is given a place for the keyboard to move between. */
export function placeSortableRows() {
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const rows = [...document.querySelectorAll('ol > li')]
      const index = rows.findIndex((row) => row === this || row.contains(this))
      return new DOMRect(0, Math.max(index, 0) * ROW, 600, ROW - 10)
    })
    Element.prototype.scrollIntoView = () => {}
  })
  afterEach(() => vi.restoreAllMocks())
}

const pause = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)))

/** Picks a row up by its handle, moves it one place with an arrow key and drops it. */
export async function move(name: string, direction: 'ArrowUp' | 'ArrowDown') {
  const handle = screen.getByRole('button', { name: `Move ${name}` })
  handle.focus()
  fireEvent.keyDown(handle, { code: 'Space' }) // pick up
  await pause()
  for (const code of [direction, 'Space']) {
    fireEvent.keyDown(document, { code })
    await pause()
  }
}
