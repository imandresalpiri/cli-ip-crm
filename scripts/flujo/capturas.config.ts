// La configuración de Playwright de las capturas (scripts/flujo/tomar-capturas.mjs): la del e2e, con la sesión de `e2e/auth.setup.ts` y
// dos servidores sobre la app compilada, el de este árbol y el del árbol temporal de origin/main, contra la misma base del carril.
import path from 'node:path'
import { defineConfig } from '@playwright/test'

import base from '../../playwright.config'

const raiz = path.resolve(__dirname, '../..')
const arbolAntes = process.env['CAPTURAS_ARBOL_ANTES'] || null

const servidor = (
  cwd: string,
  url: string,
  extra: Record<string, string> = {},
) => ({
  command: `node scripts/e2e-server.mjs start -p ${new URL(url).port}`,
  cwd,
  url,
  env: {
    ...extra,
    NEXT_DIST_DIR: '.next-e2e',
    APIBARA_FIXTURE: '1',
    E2E_PROD: '1',
  },
  reuseExistingServer: false,
  timeout: 120_000,
})

const despues = process.env['CAPTURAS_URL_DESPUES'] ?? ''
const antes = process.env['CAPTURAS_URL_ANTES'] ?? ''

export default defineConfig({
  ...base,
  testDir: path.join(raiz, 'e2e'),
  outputDir: path.join(raiz, 'test-results', 'capturas'),
  timeout: 180_000,
  reporter: [['list']],
  use: { ...base.use, baseURL: despues },
  webServer: [
    servidor(raiz, despues),
    ...(arbolAntes
      ? [
          servidor(arbolAntes, antes, {
            VERCEL_GIT_COMMIT_SHA: process.env['CAPTURAS_COMMIT_ANTES'] ?? '',
          }),
        ]
      : []),
  ],
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts$/ },
    {
      name: 'capturas',
      testDir: path.join(raiz, 'e2e', '.capturas'),
      testMatch: /tomar\.capturas\.ts$/,
      dependencies: ['setup'],
    },
  ],
})
