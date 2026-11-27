import { Box } from '@mantine/core'
import type { ReactNode } from 'react'
import type { ImageSize } from '../api/lightroom'
import { LightroomImage } from './LightroomImage'
import { usePhotoShape } from './usePhotoShape'

/**
 * Photos in rows that fill the width, each in its own shape and all in a row the same
 * height. Reading order stays left to right.
 */
export function PhotoRows({ children }: { children: ReactNode }) {
  return (
    <Box
      component="ul"
      m={0}
      p={0}
      style={{ display: 'flex', flexWrap: 'wrap', gap: 8, listStyle: 'none' }}
    >
      {children}
      {/* Takes up the rest of the last row, so its photos are not stretched */}
      <li aria-hidden="true" style={{ flex: '1000000 1 0' }} />
    </Box>
  )
}

interface TileProps {
  assetId: string
  size: ImageSize
  alt: string
  width?: number | null
  height?: number | null
  /** The height rows aim for; they grow a little to fill the width */
  rowHeight?: number
  selected?: boolean
  onClick?: () => void
  /** Shown under the photo, without changing its width */
  children?: ReactNode
}

export function PhotoTile({ width, height, rowHeight = 200, selected, ...props }: TileProps) {
  const { children, ...image } = props
  const shape = usePhotoShape(width, height)
  // Growing in proportion to width keeps the photos in a row equally tall
  const basis = Math.round(shape.ratio * rowHeight)
  return (
    <li
      style={{ flex: `${shape.ratio} 1 ${basis}px`, minWidth: 0, maxWidth: '100%' }}
      data-selected={selected || undefined}
    >
      <Box
        style={{
          outline: selected ? '3px solid var(--mantine-primary-color-filled)' : undefined,
          outlineOffset: -3,
        }}
      >
        <LightroomImage {...image} ratio={shape.ratio} onShape={shape.onShape} />
      </Box>
      {/* Zero width with full minimum width: long text wraps instead of widening the tile */}
      {children && <Box style={{ width: 0, minWidth: '100%' }}>{children}</Box>}
    </li>
  )
}

/** A small photo of a set height, as wide as its shape needs. */
export function PhotoThumb({
  height,
  photoWidth,
  photoHeight,
  ...image
}: {
  assetId: string
  alt: string
  height: number
  photoWidth?: number | null
  photoHeight?: number | null
}) {
  const shape = usePhotoShape(photoWidth, photoHeight)
  return (
    <div style={{ width: Math.round(height * shape.ratio), flexShrink: 0 }}>
      <LightroomImage {...image} size="thumbnail2x" ratio={shape.ratio} onShape={shape.onShape} />
    </div>
  )
}
