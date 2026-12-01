import { lazy } from 'react'

// Fetched when first opened, so that the gallery does not wait for maps and stories
export const PublicMapPage = lazy(() =>
  import('./PublicMapPage').then((page) => ({ default: page.PublicMapPage })),
)
export const PublicVisitPage = lazy(() =>
  import('./PublicVisitPage').then((page) => ({ default: page.PublicVisitPage })),
)
