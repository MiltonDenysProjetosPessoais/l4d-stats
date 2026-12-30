import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import process from 'node:process'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  for (const key of ['POSTGRES_URL', 'SESSION_SECRET', 'APP_ORIGIN', 'SMTP_USER', 'SMTP_APP_PASSWORD']) {
    if (env[key] && !process.env[key]) process.env[key] = env[key]
  }

  return {
    plugins: [
      react(),
      {
        name: 'local-api',
        async configureServer(server) {
          const { default: app } = await import('./server/app.js')
          server.middlewares.use((req, res, next) => {
            if (/^\/api\/(auth|avatar|comments|player|reports|vote)(\?|$)/.test(req.url)) {
              return app(req, res, (error) => {
                if (error) return next(error)
                res.writeHead(404, { 'Content-Type': 'application/json' })
                res.end(JSON.stringify({ error: 'Rota não encontrada.' }))
              })
            }
            next()
          })
        },
      },
    ],
  }
})
