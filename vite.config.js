import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

function proxyWithForwardedHost(target) {
  return {
    target,
    changeOrigin: true,
    configure(proxy) {
      proxy.on('proxyReq', (proxyReq, req) => {
        if (req.headers.host) {
          proxyReq.setHeader('x-forwarded-host', req.headers.host)
        }
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    proxy: {
      '/api': proxyWithForwardedHost('http://localhost:3001'),
      '/files': proxyWithForwardedHost('http://localhost:3001'),
      '/view': proxyWithForwardedHost('http://localhost:3001'),
    },
  },
})
