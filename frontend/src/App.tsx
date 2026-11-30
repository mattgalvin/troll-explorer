import { Center, Loader } from '@mantine/core'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { useAccount } from './api/account'
import { imageUrl } from './api/lightroom'
import { serverSource } from './api/public'
import { ImageSource } from './components/ImageSource'
import { Layout } from './components/Layout'
import { SignInProblem } from './components/SignInProblem'
import { AddVisitPage } from './pages/AddVisitPage'
import { ChangeAlbumPage } from './pages/ChangeAlbumPage'
import { EditTrollPage } from './pages/EditTrollPage'
import { EditVisitPage } from './pages/EditVisitPage'
import { MapPage } from './pages/MapPage'
import { VisitsPage } from './pages/VisitsPage'
import { AlbumPage } from './pages/AlbumPage'
import { GalleryPage } from './pages/GalleryPage'
import { PreviewPage } from './pages/PreviewPage'
import { PublicMapPage } from './pages/PublicMapPage'
import { PublicVisitPage } from './pages/PublicVisitPage'
import { LightroomPage } from './pages/LightroomPage'
import { NewTrollPage } from './pages/NewTrollPage'
import { ReviewTrollPage } from './pages/ReviewTrollPage'
import { SettingsPage } from './pages/SettingsPage'
import { StatusPage } from './pages/StatusPage'
import { TrollPage } from './pages/TrollPage'
import { PublicSourceContext } from './public/source'

export function AppRoutes() {
  const query = useAccount()
  if (query.isPending) {
    return (
      <Center h="100vh">
        <Loader aria-label="Loading" />
      </Center>
    )
  }
  const account = query.data ?? null

  return (
    <PublicSourceContext.Provider value={serverSource}>
      {/* The owner's photos; the public pages provide their own */}
      <ImageSource.Provider value={imageUrl}>
        <Routes>
          <Route element={<Layout account={account} unavailable={query.isError} />}>
            <Route index element={<GalleryPage notice={<SignInProblem />} />} />
            <Route path="gallery/map" element={<PublicMapPage />} />
            <Route path="gallery/:visitId" element={<PublicVisitPage />} />
            <Route
              path="settings"
              element={account ? <SettingsPage account={account} /> : <Navigate to="/" replace />}
            />
            {account && (
              <>
                <Route path="lightroom" element={<LightroomPage account={account} />} />
                <Route
                  path="lightroom/folders/:folderId"
                  element={<LightroomPage account={account} />}
                />
                <Route path="lightroom/albums/:albumId" element={<AlbumPage />} />
                <Route path="trolls/new" element={<NewTrollPage account={account} />} />
                <Route
                  path="trolls/new/folders/:folderId"
                  element={<NewTrollPage account={account} />}
                />
                <Route path="trolls/new/albums/:albumId" element={<ReviewTrollPage />} />
                <Route path="trolls/:trollId" element={<TrollPage />} />
                <Route path="trolls/:trollId/edit" element={<EditTrollPage />} />
                {['', '/folders/:folderId', '/albums/:albumId'].map((step) => (
                  <Route
                    key={step}
                    path={`trolls/:trollId/visit${step}`}
                    element={<AddVisitPage account={account} />}
                  />
                ))}
                <Route path="map" element={<MapPage />} />
                <Route path="visits" element={<VisitsPage />} />
                <Route path="visits/:visitId/edit" element={<EditVisitPage />} />
                <Route path="visits/:visitId/preview" element={<PreviewPage />} />
                {['', '/folders/:folderId', '/confirm/:albumId'].map((step) => (
                  <Route
                    key={step}
                    path={`visits/:visitId/album${step}`}
                    element={<ChangeAlbumPage account={account} />}
                  />
                ))}
              </>
            )}
            <Route path="status" element={<StatusPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </ImageSource.Provider>
    </PublicSourceContext.Provider>
  )
}

export function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  )
}
