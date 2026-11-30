import { createContext } from 'react'
import type { ImageSize } from '../api/lightroom'

/** Where photos are loaded from. The application and the static site each provide one. */
export const ImageSource = createContext<(id: string, size: ImageSize) => string>(() => {
  throw new Error('No source of photos has been provided')
})
