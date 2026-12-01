import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen } from '@testing-library/react'
import { lazy } from 'react'
import { Link, MemoryRouter, Route, Routes } from 'react-router'
import { expect, test, vi } from 'vitest'
import { PageArea } from '../src/components/PageArea'

test('says so when a page cannot be fetched, and still opens other pages', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {}) // React reports the failure
  const Missing = lazy(() => Promise.reject(new TypeError('Failed to fetch')))
  render(
    <MantineProvider env="test">
      <MemoryRouter initialEntries={['/missing']}>
        <Link to="/">Home</Link>
        <PageArea>
          <Routes>
            <Route index element={<p>The gallery</p>} />
            <Route path="missing" element={<Missing />} />
          </Routes>
        </PageArea>
      </MemoryRouter>
    </MantineProvider>,
  )

  expect(await screen.findByText('This page could not be shown')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()

  fireEvent.click(screen.getByRole('link', { name: 'Home' }))
  expect(screen.getByText('The gallery')).toBeInTheDocument()
})
