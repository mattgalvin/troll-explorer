import { Modal } from '@mantine/core'
import { LightroomImage } from './LightroomImage'

export interface Viewed {
  assetId: string
  label: string
}

/** A larger view of one photo. */
export function PhotoViewer({ photo, onClose }: { photo: Viewed | null; onClose: () => void }) {
  return (
    <Modal
      opened={photo !== null}
      onClose={onClose}
      size="xl"
      title={photo?.label}
      closeButtonProps={{ 'aria-label': 'Close' }}
    >
      {photo && (
        <LightroomImage
          key={photo.assetId}
          assetId={photo.assetId}
          size="1280"
          alt={photo.label}
          height="70vh"
          fit="contain"
        />
      )}
    </Modal>
  )
}
