import '@mantine/core/styles.css'
import { MantineProvider } from '@mantine/core'
import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { createQueryClient } from '../api/queryClient'
import { SiteRoutes } from './SiteApp'
import { siteSource } from './source'
import { colourVariables, theme } from '../theme'

const queryClient = createQueryClient()
// Where the site lives, such as /troll-explorer/
const base = import.meta.env.BASE_URL
const source = siteSource(base)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MantineProvider theme={theme} cssVariablesResolver={colourVariables} defaultColorScheme="auto">
      <QueryClientProvider client={queryClient}>
        <BrowserRouter basename={base}>
          <SiteRoutes source={source} />
        </BrowserRouter>
      </QueryClientProvider>
    </MantineProvider>
  </StrictMode>,
)
