import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PhotoRows, PhotoTile } from '../src/components/PhotoRows'
import { Sources } from './render'

function show() {
  render(
    <MantineProvider>
      <Sources>
        <PhotoRows>
          <PhotoTile assetId="w" size="640" alt="wide" width={600} height={400} />
          <PhotoTile assetId="t" size="640" alt="tall" width={400} height={600} />
          <PhotoTile assetId="u" size="640" alt="unknown" />
        </PhotoRows>
      </Sources>
    </MantineProvider>,
  )
}
const tile = (name: string) => screen.getByAltText(name).closest('li')!

describe('PhotoRows', () => {
  it('gives each photo width in proportion to its shape', () => {
    show()
    expect(tile('wide').style.flexBasis).toBe('300px')
    expect(tile('tall').style.flexBasis).toBe('133px')
    expect(Number(tile('wide').style.flexGrow)).toBeCloseTo(1.5)
    expect(Number(tile('tall').style.flexGrow)).toBeCloseTo(0.667, 2)
    expect(tile('unknown').style.flexBasis).toBe('300px')
  })

  it('follows the shape of the picture that arrives, such as after a crop', () => {
    show()
    const image = screen.getByAltText('wide')
    Object.defineProperties(image, {
      naturalWidth: { value: 320 },
      naturalHeight: { value: 320 },
    })
    fireEvent.load(image)
    expect(tile('wide').style.flexBasis).toBe('200px')
    expect(image.style.objectFit).toBe('contain')
  })
})
