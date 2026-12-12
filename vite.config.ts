import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  define: { __GAME_DATA__: readFileSync(new URL('./public/game-data.json', import.meta.url), 'utf8') },
  base: process.env.PAGES_BASE || '/',
  plugins: [VitePWA({
    registerType: 'prompt',
    injectRegister: false,
    includeAssets: ['icon-192.png', 'icon-512.png', 'icon-maskable.png'],
    manifest: {
      name: '레전드 매니저', short_name: '레전드 매니저', lang: 'ko',
      description: '컴프야 레전드 재료 및 티어 관리',
      start_url: './', scope: './', id: './', display: 'standalone',
      theme_color: '#152536', background_color: '#f6f7f9',
      icons: [
        { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    workbox: {
      globPatterns: ['**/*.{html,css,js,png,json,webmanifest}'],
      navigateFallback: 'index.html',
      cleanupOutdatedCaches: true,
    },
  })],
})
