import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'

const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
export default defineConfig({
  testDir: './tests',
  workers: 1,
  timeout: 40_000,
  use: { baseURL: 'http://localhost:4173/legend-manager/', acceptDownloads: true,
    launchOptions: { executablePath: process.env.BROWSER_EXECUTABLE || (existsSync(edge) ? edge : undefined) },
  },
  webServer: {
    command: 'node tests/serve.mjs', url: 'http://localhost:4173/legend-manager/',
    reuseExistingServer: false,
  },
})
