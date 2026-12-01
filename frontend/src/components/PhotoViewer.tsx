import { ActionIcon, Box, Group, Modal, Text } from '@mantine/core'
import { useMediaQuery, useViewportSize } from '@mantine/hooks'
import { type CSSProperties, type ReactNode, type TouchEvent, useEffect, useRef } from 'react'
import { LightroomImage } from './LightroomImage'
import { useBackToClose } from './useBackToClose'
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
// A narrow screen, or a short touch screen such as a phone turned sideways
export const PHONE = '(max-width: 47.99em), (pointer: coarse) and (max-height: 47.99em)'

// A photo that fills the screen sits on black, whatever the colour scheme
const black = {
  background: '#000',
  color: '#fff',
  '--mantine-color-dimmed': '#adb5bd',
  '--mantine-color-default-hover': '#2e2e2e', // behind "Image unavailable"
} as CSSProperties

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

function Slide({
  photos,
  index,
  onIndex,
  onClose,
  actions,
  phone,
}: Props & { index: number; phone: boolean }) {
  const photo = photos[index]
  const viewport = useViewportSize()
  const shape = usePhotoShape(photo.width, photo.height)
  const screenWidth = viewport.width || window.innerWidth
  const screenHeight = viewport.height || window.innerHeight
  // On a phone the photo has the whole screen; its caption takes a little of the height
  const full = Math.min(screenWidth, screenHeight * shape.ratio)
  const { width, height } = phone
    ? { width: full, height: full / shape.ratio }
    : fitPhoto(shape.ratio, screenWidth, screenHeight, actions ? ACTION_SPACE : 0)
  // Ask for the larger copy only when the screen can show the difference
  const pixels = Math.max(width, height) * (window.devicePixelRatio || 1)
  const go = (step: number) => onIndex(around(index, step, photos.length))
  const touch = useRef<number | null>(null)

  // A second finger means something other than a swipe, such as an attempt to zoom
  const touched = (event: TouchEvent) => {
    touch.current = event.touches.length === 1 ? event.touches[0].clientX : null
  }
  const swiped = (event: TouchEvent) => {
    if (touch.current === null) return
    const moved = event.changedTouches[0].clientX - touch.current
    touch.current = null
    if (photos.length > 1 && Math.abs(moved) > SWIPE) go(moved > 0 ? -1 : 1)
  }

  return (
    // In a dialog, text below must wrap within the photo's width rather than widen it
    <Box
      w={phone ? '100%' : width}
      h={phone ? '100dvh' : undefined}
      display={phone ? 'flex' : undefined}
      style={{ flexDirection: 'column' }}
    >
      <Box
        pos="relative"
        // The space left over by the caption, however long it is
        style={phone ? { flex: 1, minHeight: 0 } : undefined}
        onTouchStart={touched}
        onTouchEnd={swiped}
      >
        <LightroomImage
          key={photo.assetId}
          assetId={photo.assetId}
          size={pixels > 1280 ? '2048' : '1280'}
          alt={photo.label}
          height={phone ? '100%' : height}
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

/**
 * Steps through photos with its arrows, the arrow keys or a swipe. It fills a phone's
 * screen, where Back also closes it, and is a dialog elsewhere.
 */
export function PhotoViewer(props: Props) {
  const { photos, index, onIndex, onClose } = props
  const open = index !== null && index < photos.length
  const phone = useMediaQuery(PHONE, false, { getInitialValueInEffect: false })
  useBackToClose(open && phone, onClose, photos[0]?.assetId ?? '')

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
    <Modal.Root opened={open} onClose={onClose} size="auto" centered fullScreen={phone}>
      {/* Greys out the page behind, in light and dark colour schemes */}
      <Modal.Overlay color="#495057" backgroundOpacity={0.55} />
      <Modal.Content
        aria-label={open ? photos[index].label : undefined}
        style={phone ? black : undefined}
      >
        <Modal.Body p={phone ? 0 : BORDER}>
          {open && <Slide key={photos[index].assetId} {...props} index={index} phone={phone} />}
        </Modal.Body>
      </Modal.Content>
    </Modal.Root>
  )
}
