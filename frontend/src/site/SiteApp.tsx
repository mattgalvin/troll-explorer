import { Navigate, Route, Routes } from 'react-router'
import { Frame } from '../components/Frame'
import { ImageSource } from '../components/ImageSource'
import { GalleryPage } from '../pages/GalleryPage'
import { PublicMapPage } from '../pages/PublicMapPage'
import { PublicVisitPage } from '../pages/PublicVisitPage'
import { type PublicSource, PublicSourceContext } from '../public/source'

/** The static site: the public pages and nothing else. */
export function SiteRoutes({ source }: { source: PublicSource }) {
  return (
    <PublicSourceContext.Provider value={source}>
      <ImageSource.Provider value={source.imageUrl}>
        <Routes>
          <Route element={<Frame />}>
            <Route index element={<GalleryPage />} />
            <Route path="gallery/map" element={<PublicMapPage />} />
            <Route path="gallery/:visitId" element={<PublicVisitPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </ImageSource.Provider>
    </PublicSourceContext.Provider>
  )
}
