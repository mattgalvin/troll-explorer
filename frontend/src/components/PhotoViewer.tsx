import { ActionIcon, Box, Group, Modal, Text } from '@mantine/core'
import { useViewportSize } from '@mantine/hooks'
import { type ReactNode, type TouchEvent, useEffect, useRef } from 'react'
import { LightroomImage } from './LightroomImage'
import { usePhotoShape } from './usePhotoShape'

export interface Viewed {
  assetId: string
  label: string
  caption?: string | null
  width?: number | null
  height?: number | null
}

interface Props {
  photos: Viewed[]
  /** The photo shown, or null when the viewer is closed */
  index: number | null
  onIndex: (index: number) => void
  onClose: () => void
  /** Things the owner can do with the photo shown, placed under its caption */
  actions?: (index: number) => ReactNode
}

const BORDER = 6
const ACTION_SPACE = 48
const CAPTION_SPACE = 76 // two lines of caption and the space around them
const SWIPE = 50

/** The position `step` photos on, going round from either end to the other. */
const around = (index: number, step: number, count: number) => (index + step + count) % count

/** The largest size for a photo of this shape that leaves some of the page showing around it. */
export function fitPhoto(ratio: number, viewportWidth: number, viewportHeight: number, extra = 0) {
  // Mantine keeps dialogs 5% from each edge
  const maxWidth = Math.max(viewportWidth * 0.9 - 2 * BORDER, 100)
  const maxHeight = Math.max(viewportHeight * 0.9 - 2 * BORDER - CAPTION_SPACE - extra, 100)
  const width = Math.min(maxWidth, maxHeight * ratio)
  return { width: Math.floor(width), height: Math.floor(width / ratio) }
}

// Controls let the photo show through, and become solid enough to read on any picture
const subtle = { background: 'rgba(0, 0, 0, 0.35)', color: '#fff' } as const

const arrow = (side: 'left' | 'right') =>
  ({
    ...subtle,
    position: 'absolute',
    top: '50%',
    transform: 'translateY(-50%)',
    [side]: 8,
  }) as const

function Slide({ photos, index, onIndex, onClose, actions }: Props & { index: number }) {
  const photo = photos[index]
  const viewport = useViewportSize()
  const shape = usePhotoShape(photo.width, photo.height)
  const { width, height } = fitPhoto(
    shape.ratio,
    viewport.width || window.innerWidth,
    viewport.height || window.innerHeight,
    actions ? ACTION_SPACE : 0,
  )
  // Ask for the larger copy only when the screen can show the difference
  const pixels = Math.max(width, height) * (window.devicePixelRatio || 1)
  const go = (step: number) => onIndex(around(index, step, photos.length))
  const touch = useRef<number | null>(null)

  const swiped = (event: TouchEvent) => {
    if (touch.current === null) return
    const moved = event.changedTouches[0].clientX - touch.current
    touch.current = null
    if (photos.length > 1 && Math.abs(moved) > SWIPE) go(moved > 0 ? -1 : 1)
  }

  return (
    // Text below must wrap within the photo's width rather than widen the dialog
    <Box w={width}>
      <Box
        pos="relative"
        onTouchStart={(event) => (touch.current = event.touches[0].clientX)}
        onTouchEnd={swiped}
      >
        <LightroomImage
          key={photo.assetId}
          assetId={photo.assetId}
          size={pixels > 1280 ? '2048' : '1280'}
          alt={photo.label}
          height={height}
          onShape={shape.onShape}
        />
        <ActionIcon
          data-autofocus
          variant="transparent"
          radius="xl"
          size="md"
          aria-label="Close"
          pos="absolute"
          top={8}
          right={8}
          style={subtle}
          onClick={onClose}
        >
          ✕
        </ActionIcon>
        {photos.length > 1 && (
          <>
            <ActionIcon
              variant="transparent"
              radius="xl"
              size="lg"
              fz="xl"
              aria-label="Previous photo"
              style={arrow('left')}
              onClick={() => go(-1)}
            >
              ‹
            </ActionIcon>
            <ActionIcon
              variant="transparent"
              radius="xl"
              size="lg"
              fz="xl"
              aria-label="Next photo"
              style={arrow('right')}
              onClick={() => go(1)}
            >
              ›
            </ActionIcon>
          </>
        )}
      </Box>
      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="lg" px="sm" py="sm">
        <Text size="md" lh={1.45} lineClamp={2}>
          {photo.caption || photo.label}
        </Text>
        <Text size="sm" lh={1.65} c="dimmed" style={{ flexShrink: 0 }} aria-live="polite">
          {index + 1} of {photos.length}
        </Text>
      </Group>
      {actions && (
        <Box px="sm" pb="sm">
          {actions(index)}
        </Box>
      )}
    </Box>
  )
}

/** A lightbox that steps through photos with its arrows, the arrow keys or a swipe. */
export function PhotoViewer(props: Props) {
  const { photos, index, onIndex, onClose } = props
  const open = index !== null && index < photos.length

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
      if (step && photos.length > 1) onIndex(around(index, step, photos.length))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, index, photos.length, onIndex])

  return (
    <Modal.Root opened={open} onClose={onClose} size="auto" centered>
      {/* Greys out the page behind, in light and dark colour schemes */}
      <Modal.Overlay color="#495057" backgroundOpacity={0.55} />
      <Modal.Content aria-label={open ? photos[index].label : undefined}>
        <Modal.Body p={BORDER}>
          {open && <Slide key={photos[index].assetId} {...props} index={index} />}
        </Modal.Body>
      </Modal.Content>
    </Modal.Root>
  )
}
