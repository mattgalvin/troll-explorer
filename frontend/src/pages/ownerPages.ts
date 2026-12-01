import { lazy } from 'react'

// The owner's pages, each fetched when first opened. Visitors never need them.
export const AddVisitPage = lazy(() =>
  import('./AddVisitPage').then((page) => ({ default: page.AddVisitPage })),
)
export const AlbumPage = lazy(() =>
  import('./AlbumPage').then((page) => ({ default: page.AlbumPage })),
)
export const ChangeAlbumPage = lazy(() =>
  import('./ChangeAlbumPage').then((page) => ({ default: page.ChangeAlbumPage })),
)
export const EditTrollPage = lazy(() =>
  import('./EditTrollPage').then((page) => ({ default: page.EditTrollPage })),
)
export const EditVisitPage = lazy(() =>
  import('./EditVisitPage').then((page) => ({ default: page.EditVisitPage })),
)
export const LightroomPage = lazy(() =>
  import('./LightroomPage').then((page) => ({ default: page.LightroomPage })),
)
export const MapPage = lazy(() => import('./MapPage').then((page) => ({ default: page.MapPage })))
export const NewTrollPage = lazy(() =>
  import('./NewTrollPage').then((page) => ({ default: page.NewTrollPage })),
)
export const PreviewPage = lazy(() =>
  import('./PreviewPage').then((page) => ({ default: page.PreviewPage })),
)
export const ReviewTrollPage = lazy(() =>
  import('./ReviewTrollPage').then((page) => ({ default: page.ReviewTrollPage })),
)
export const StatusPage = lazy(() =>
  import('./StatusPage').then((page) => ({ default: page.StatusPage })),
)
export const TrollPage = lazy(() =>
  import('./TrollPage').then((page) => ({ default: page.TrollPage })),
)
export const TrollsPage = lazy(() =>
  import('./TrollsPage').then((page) => ({ default: page.TrollsPage })),
)
export const VisitsPage = lazy(() =>
  import('./VisitsPage').then((page) => ({ default: page.VisitsPage })),
)
