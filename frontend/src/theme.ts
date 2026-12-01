import { createTheme, type CSSVariablesResolver } from '@mantine/core'
import './theme.css'

/*
 * Colours with enough contrast to read (WCAG 2.1 AA). Several of Mantine's own are too
 * pale as text, on the page or on their own tinted backgrounds.
 */
export const theme = createTheme({ primaryShade: 8 })

export const colourVariables: CSSVariablesResolver = () => ({
  variables: {},
  light: {
    '--mantine-color-dimmed': 'var(--mantine-color-gray-7)',
    '--mantine-color-error': 'var(--mantine-color-red-9)',
    '--mantine-color-blue-light-color': '#14528f',
    '--mantine-color-green-light-color': '#1e6b2f',
    '--mantine-color-yellow-light-color': '#8a4b00',
  },
  dark: {
    '--mantine-color-dimmed': 'var(--mantine-color-dark-1)',
    '--mantine-color-error': 'var(--mantine-color-red-5)',
  },
})
