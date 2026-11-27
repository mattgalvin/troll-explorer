import { Center, Loader } from '@mantine/core'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { useAccount } from './api/account'
import { Layout } from './components/Layout'
import { HomePage } from './pages/HomePage'
import { SettingsPage } from './pages/SettingsPage'
import { StatusPage } from './pages/StatusPage'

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
