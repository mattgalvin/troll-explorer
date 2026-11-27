import { Center, Loader } from '@mantine/core'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { useAccount } from './api/account'
import { Layout } from './components/Layout'
import { AlbumPage } from './pages/AlbumPage'
import { HomePage } from './pages/HomePage'
import { LightroomPage } from './pages/LightroomPage'
import { NewTrollPage } from './pages/NewTrollPage'
import { ReviewTrollPage } from './pages/ReviewTrollPage'
import { SettingsPage } from './pages/SettingsPage'
import { StatusPage } from './pages/StatusPage'
import { TrollPage } from './pages/TrollPage'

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
    <Routes>
      <Route element={<Layout account={account} unavailable={query.isError} />}>
        <Route index element={<HomePage account={account} />} />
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
          </>
        )}
        <Route path="status" element={<StatusPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

export function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  )
}
