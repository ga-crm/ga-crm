import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

const API_TARGET = process.env.API_TARGET ?? 'http://localhost:4200'

/**
 * Section 9 (G7 stage 4): `/socket.io` goes to the realtime process when the root .env says the API
 * does not hold the sockets (REALTIME_IN_API=false, `npm run dev:realtime` on REALTIME_PORT), and
 * to the API otherwise. REALTIME_TARGET overrides both.
 */
function realtimeTarget(mode: string): string {
  if (process.env.REALTIME_TARGET) return process.env.REALTIME_TARGET
  const root = loadEnv(mode, fileURLToPath(new URL('..', import.meta.url)), 'REALTIME_')
  return root.REALTIME_IN_API === 'false'
    ? `http://localhost:${root.REALTIME_PORT || '4201'}`
    : API_TARGET
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    rolldownOptions: {
      output: {
        // Highcharts registers its series types as its modules load, each one building on the one
        // before (scatter extends line). Split into chunks, they ran out of order in the built
        // app only, and the home page failed with "Class extends value undefined". This keeps the
        // order of the source across chunks.
        strictExecutionOrder: true,
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    // Same origin as the app, so the session cookie and CSRF origin check work without CORS
    proxy: {
      '/api': API_TARGET,
      // Section 9: the WebSocket, on the same origin so the session cookie goes with it
      '/socket.io': { target: realtimeTarget(mode), ws: true },
    },
  },
}))
