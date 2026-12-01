import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const certificate = fileURLToPath(new URL('../certs/localhost.pem', import.meta.url))
const key = fileURLToPath(new URL('../certs/localhost-key.pem', import.meta.url))
const backend = 'http://127.0.0.1:8000'

export default defineConfig(({ command, mode }) => {
  const serving = command === 'serve' && mode !== 'test'
  if (serving && !(existsSync(certificate) && existsSync(key))) {
    throw new Error('No local certificate. Run scripts/dev-cert.sh from the repository root.')
  }
  return {
    plugins: [react()],
    build: {
      rolldownOptions: {
        output: {
          // The libraries under every page, apart: they change less often than the application
          codeSplitting: {
            groups: [
              {
                name: 'react',
                test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/,
              },
            ],
          },
        },
      },
    },
    server: {
      // The Adobe redirect address is registered as https://localhost:8443/callback
      host: 'localhost',
      port: 8443,
      strictPort: true,
      // No other site may put the application in a frame
      headers: {
        'Content-Security-Policy': "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
      },
      https: serving ? { cert: readFileSync(certificate), key: readFileSync(key) } : undefined,
      proxy: { '^/(api|auth|callback)(/|\\?|$)': backend },
    },
  }
})
