import { useState } from 'react'

const USUAL = 1.5

/**
 * A photo's width divided by its height. The recorded dimensions give a first answer; the
 * picture itself corrects it, as it may have been rotated or cropped in Lightroom.
 */
export function usePhotoShape(width?: number | null, height?: number | null) {
  const [measured, onShape] = useState<number | null>(null)
  const recorded = width && height ? width / height : USUAL
  return { ratio: measured ?? recorded, onShape }
}
