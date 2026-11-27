import { useState } from 'react'

/** Photo selection for a new visit: kept in order, the first being the default cover. */
export function usePhotoChoice() {
  const [selected, onSelect] = useState<string[]>([])
  const [chosenCover, onCover] = useState<string | null>(null)
  const cover = chosenCover && selected.includes(chosenCover) ? chosenCover : (selected[0] ?? null)
  return { selected, cover, onSelect, onCover }
}
