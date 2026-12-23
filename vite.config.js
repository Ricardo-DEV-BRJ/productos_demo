import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  // GitHub Pages base path:
  // - In GitHub Actions, VITE_BASE_PATH is auto-populated (e.g. "/mi-repo/")
  // - Locally or static hosts, "./" keeps every built asset relative and portable
  const rawBase = env.VITE_BASE_PATH || './'
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`

  // Absolute HTTPS origin + base path for WhatsApp / Open Graph rich previews
  // Example: https://usuario.github.io/cerveza-zulia-depth-hero
  const siteUrl = (env.VITE_SITE_URL || '').replace(/\/+$/, '')

  return {
    base,
    plugins: [
      vue(),
      {
        name: 'inject-og-origin',
        transformIndexHtml(html) {
          const ogBase = siteUrl ? `${siteUrl}/` : './'
          return html
            .replace(/__OG_URL__/g, siteUrl ? `${siteUrl}/` : '')
            .replace(/__OG_IMAGE__/g, `${ogBase}og-cerveza-zulia.jpg`)
        }
      }
    ],
    server: {
      port: 5174,
      host: '127.0.0.1'
    }
  }
})
