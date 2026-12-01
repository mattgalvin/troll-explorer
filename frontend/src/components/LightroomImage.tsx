import { Button, Center, Stack, Text } from '@mantine/core'
import { useContext, useState } from 'react'
import type { ImageSize } from '../api/lightroom'
import { ImageSource } from './ImageSource'

interface Props {
  assetId: string
  size: ImageSize
  alt: string
  /** Width divided by height, used unless a height is given */
  ratio?: number
  height?: number | string
  /** Reports the shape of the picture that actually arrived */
  onShape?: (ratio: number) => void
  onClick?: () => void
}

/** A Lightroom photo with a placeholder and retry when it cannot be loaded. */
export function LightroomImage({ assetId, size, alt, ratio, height, onShape, onClick }: Props) {
  const source = useContext(ImageSource)
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)
  const box = height === undefined ? { aspectRatio: String(ratio ?? 1.5) } : { height }

  if (failed) {
    return (
      <Center style={{ width: '100%', ...box }} bg="var(--mantine-color-default-hover)">
        <Stack align="center" gap={4}>
          <Text size="xs" ta="center">
            Image unavailable
          </Text>
          <Button
            size="compact-xs"
            variant="default"
            aria-label={`Retry ${alt}`}
            onClick={() => {
              setFailed(false)
              setAttempt(attempt + 1)
            }}
          >
            Retry
          </Button>
        </Stack>
      </Center>
    )
  }
  const image = (
    <img
      // A new address makes the browser ask again
      src={source(assetId, size) + (attempt ? `?attempt=${attempt}` : '')}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      onLoad={(event) => {
        const { naturalWidth, naturalHeight } = event.currentTarget
        if (naturalWidth && naturalHeight) onShape?.(naturalWidth / naturalHeight)
      }}
      // "contain" means a photo is never cropped
      style={{ display: 'block', width: '100%', objectFit: 'contain', ...box }}
    />
  )
  if (!onClick) return image
  return (
    <button
      type="button"
      onClick={onClick}
      // Plain, without "all: unset", which would also remove the focus ring
      style={{
        display: 'block',
        width: '100%',
        padding: 0,
        border: 0,
        background: 'none',
        color: 'inherit',
        font: 'inherit',
        textAlign: 'inherit',
        cursor: 'pointer',
      }}
      className="mantine-focus-auto"
    >
      {image}
    </button>
  )
}
