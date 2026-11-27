import { Button, Center, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { type ImageSize, imageUrl } from '../api/lightroom'

interface Props {
  assetId: string
  size: ImageSize
  alt: string
  height: number | string
  fit?: 'cover' | 'contain'
  onClick?: () => void
}

/** A Lightroom photo with a placeholder and retry when it cannot be loaded. */
export function LightroomImage({ assetId, size, alt, height, fit = 'cover', onClick }: Props) {
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)

  if (failed) {
    return (
      <Center h={height} bg="var(--mantine-color-default-hover)">
        <Stack align="center" gap={4}>
          <Text size="sm">Image unavailable</Text>
          <Button
            size="compact-sm"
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
      src={imageUrl(assetId, size) + (attempt ? `?attempt=${attempt}` : '')}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      style={{ display: 'block', width: '100%', height, objectFit: fit }}
    />
  )
  if (!onClick) return image
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ all: 'unset', display: 'block', width: '100%', cursor: 'pointer' }}
      // "all: unset" removes the focus ring, so Mantine's is restored here
      className="mantine-focus-auto"
    >
      {image}
    </button>
  )
}
