import { createContext } from 'react'
import { type ImageSize, imageUrl } from '../api/lightroom'

/** Where photos are loaded from: the owner's route unless a page says otherwise. */
export const ImageSource = createContext<(id: string, size: ImageSize) => string>(imageUrl)
