import { defineConfig, devices } from '@playwright/test'
import { generateVAPIDKeys } from 'web-push'

// Claves de usar y tirar: el panel de avisos exige un par para enviar.
const vapid = generateVAPIDKeys()

// Corre contra el build real (Nitro node-server, mismo preset que
// producción desde que el viewer salió de Cloudflare Pages al Swarm).
// Requiere `pnpm build` previo. El DAL corre en modo fixture
// (grabaciones commiteadas): flujos completos deterministas sin
// Postgres real, sobre el mismo runtime que producción.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://127.0.0.1:8788',
    trace: 'on',
    // El default de la pref de reloj es la hora local (D28): tz fija para
    // asserts deterministas, y NO-UTC a propósito — una tz UTC enmascararía
    // bugs de conversión. Los specs computan lo esperado con formatFull.
    timezoneId: 'America/New_York',
    // La barra de tiempo se pliega sola a los 5 s y aquí un raster tarda ~8:
    // la suite arranca con la barra abierta a mano. El auto-plegado se prueba
    // en mobile.spec.ts con el almacenamiento vacío.
    storageState: {
      cookies: [],
      origins: [{
        origin: 'http://127.0.0.1:8788',
        localStorage: [{ name: 'lamula:timebar', value: 'open' }],
      }],
    },
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: /golden\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
    // Goldens visuales DESACTIVADOS por defecto mientras la UI está en flujo:
    // cualquier cambio de layout cerca del mapa invalida los 10 baselines y
    // regenerarlos cuesta más que lo que protegen a este ritmo de cambios.
    // Siguen siendo la única guarda del render raster (paleta→píxeles, M2):
    // correrlos a demanda antes de tocar paletas/render con
    //   GOLDENS=1 pnpm test:e2e
    // (la dependencia en `chromium` serializa goldens tras la suite normal;
    // un --project=goldens también la arrastraría, así que sin filtro).
    // Reactivar en CI (quitar el gate) cuando el layout se estabilice.
    ...(process.env.GOLDENS
      ? [{
          // Aparte y en serie: N contextos WebGL simultáneos (SwiftShader)
          // provocan pérdida de contexto → canvas en blanco.
          name: 'goldens',
          testMatch: /golden\.spec\.ts/,
          dependencies: ['chromium'],
          fullyParallel: false,
          use: { ...devices['Desktop Chrome'] },
        }]
      : []),
  ],
  webServer: [
    {
      // COGs golden commiteados con el mismo layout de claves que R2 —
      // NUXT_PUBLIC_R2_BASE_URL apunta aquí para que cog_url resuelva
      // offline y determinista (los goldens visuales dependen de esto).
      command: 'node scripts/serve-cogs.mjs 8790',
      url: 'http://127.0.0.1:8790',
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command: 'node .output/server/index.mjs',
      env: {
        PORT: '8788',
        HOST: '127.0.0.1',
        NUXT_DAL_ADAPTER: 'fixture',
        NUXT_PUBLIC_R2_BASE_URL: 'http://127.0.0.1:8790',
        NUXT_ADMIN_PASSWORD: 'e2e-admin',
        NUXT_ADMIN_SESSION_SECRET: 'e2e-secreto-de-sesion',
        NUXT_VAPID_PUBLIC_KEY: vapid.publicKey,
        NUXT_VAPID_PRIVATE_KEY: vapid.privateKey,
        // Origen canónico de i18n (D52). Va por runtimeConfig
        // (`NUXT_PUBLIC_I18N_BASE_URL`), no por una variable leída en
        // nuxt.config.ts: eso se evalúa en build y no llegaría al server.
        // Sin esto cada SSR avisa «I18n baseUrl is required» y no se emiten
        // los <link hreflang>.
        NUXT_PUBLIC_I18N_BASE_URL: 'http://127.0.0.1:8788',
      },
      url: 'http://127.0.0.1:8788',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
})
