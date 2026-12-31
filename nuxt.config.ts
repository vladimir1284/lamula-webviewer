// Namespaces de i18n (F5). Añadir uno = añadir el fichero en i18n/locales/es/
// y en i18n/locales/en/, y listarlo acá; scripts/check-i18n.mjs exige que los
// dos idiomas tengan exactamente las mismas claves.
const LOCALE_FILES = [
  'admin.json',
  'alerts.json',
  'app.json',
  'archive.json',
  'charts.json',
  'chip.json',
  'common.json',
  'data.json',
  'feedback.json',
  'export.json',
  'job.json',
  'layers.json',
  'locale.json',
  'map.json',
  'mosaic.json',
  'prefs.json',
  'privacy.json',
  'products.json',
  'seo.json',
  'status.json',
  'timeline.json',
  'vcp.json',
]

export default defineNuxtConfig({
  compatibilityDate: '2026-07-01',

  // Título, descripción y los og/twitter que los repiten viven en el catálogo
  // i18n y los pone `app.vue` con `useHead` (F5). Acá quedan solo los
  // metadatos independientes del idioma.
  app: {
    head: {
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        // D62: barra del navegador con el color de superficie de cada tema
        { name: 'theme-color', content: '#FFFFFF', media: '(prefers-color-scheme: light)' },
        { name: 'theme-color', content: '#161C2B', media: '(prefers-color-scheme: dark)' },

        // og:image/twitter:image van en app.vue: necesitan URL absoluta
        // (baseUrl de arranque) y alt traducido.
        { property: 'og:type', content: 'website' },
        { property: 'og:site_name', content: 'LAMULA WebViewer' },
        { name: 'twitter:card', content: 'summary_large_image' },
      ],
      link: [
        { rel: 'icon', type: 'image/x-icon', href: '/favicon.ico' },
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-32x32.png' },
        { rel: 'icon', type: 'image/png', sizes: '16x16', href: '/favicon-16x16.png' },
        { rel: 'apple-touch-icon', sizes: '180x180', href: '/apple-touch-icon.png' },
        { rel: 'manifest', href: '/site.webmanifest' },
      ],
      // D62: pone `.dark` en <html> antes de hidratar (sin parpadeo). Ver
      // composables/useTheme.ts — el texto del script vive allí junto al
      // algoritmo que replica; se copia literal para no importar código de
      // la app en la config.
      script: [
        {
          tagPosition: 'head',
          innerHTML: `(function(){try{var p=localStorage.getItem('lamula:theme');var d=p==='dark'||(p!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d)}catch(e){}})()`,
        },
      ],
    },
  },

  // Solo dev (nunca llega al build de Pages): /cogs proxya a serve-cogs.mjs
  // para que los COGs sean same-origin — con NUXT_PUBLIC_R2_BASE_URL=/cogs
  // basta tunelizar el puerto 3000 (un cog_url absoluto a 127.0.0.1:8790 no
  // resuelve desde un navegador remoto). allowedHosts: el host de un túnel
  // (devtunnels, cloudflared, ngrok) no es localhost y Vite lo bloquearía.
  $development: {
    routeRules: {
      '/cogs/**': { proxy: 'http://127.0.0.1:8790/**' },
    },
    vite: {
      server: {
        allowedHosts: true,
        // worktrees viejos de sesiones de agentes bajo .claude/worktrees traen
        // su propio node_modules, y .nuxt/dist es build output propio de Nuxt
        // (no código fuente) — sin excluirlos, chokidar agota
        // fs.inotify.max_user_watches (ENOSPC) y el dev server muere
        watch: {
          ignored: ['**/.claude/**', '**/.nuxt/dist/**'],
        },
      },
    },
  },

  // D62: Inter autoalojada (sin petición a Google Fonts). Los tokens y la
  // capa base entran por assets/css/tailwind.css.
  css: ['@fontsource-variable/inter'],

  // Las primitivas del sistema de diseño viven en components/ui/ (D62) y se
  // usan como <LmSheet>, no como <UiLmSheet>: sin esto Nuxt antepone el
  // nombre de la carpeta. Todos los componentes del repo son de primer nivel
  // y tienen nombre único, así que apagar el prefijo no crea colisiones —
  // y el prefijo `Lm` ya cumple esa función mejor que la ruta.
  components: [{ path: '~/components', pathPrefix: false }],

  modules: [
    '@nuxt/eslint',
    '@nuxtjs/i18n',
    '@nuxtjs/tailwindcss',
    '@pinia/nuxt',
    '@primevue/nuxt-module',
  ],

  // F5 — catálogo es+en con locale en la URL.
  //
  // `prefix_except_default` con `defaultLocale: 'es'`: los deep links que ya
  // circulan (`/BYX/N0B/20260711T030818`, con su query de capas) NO cambian —
  // son contrato de facto desde D23 y la gente los pega en chat. El inglés
  // vive bajo `/en/...`. Sin colisión con `pages/[site]`: los site_id del feed
  // son ICAO de 3 letras (BYX, AMX, HDC, JUA) y `/en` tiene 2 — canario en
  // tests/unit/i18n-routes.spec.ts por si algún día entra un sitio de 2.
  //
  // `fallbackLocale: 'es'` (en i18n/i18n.config.ts) evita imprimir la clave
  // cruda si falta una traducción; la paridad de claves la vigila
  // scripts/check-i18n.mjs en CI, que es donde debe fallar.
  i18n: {
    // Un catálogo por NAMESPACE, no un JSON gigante por idioma: con 24
    // componentes por migrar, un `es.json` de mil líneas es irrevisable en un
    // diff y serializa el trabajo (dos cambios a la vez chocan siempre).
    // Cada fichero mantiene su clave raíz dentro (`prefs.json` contiene
    // `{"prefs": {…}}`), porque el módulo los funde en la raíz del catálogo.
    locales: [
      { code: 'es', language: 'es-ES', name: 'Español', files: LOCALE_FILES.map(f => `es/${f}`) },
      { code: 'en', language: 'en-US', name: 'English', files: LOCALE_FILES.map(f => `en/${f}`) },
    ],
    defaultLocale: 'es',
    strategy: 'prefix_except_default',
    // Origen canónico para los `hreflang` alternos y el `canonical`. NO se
    // fija acá: `nuxt.config.ts` se evalúa en BUILD, así que un
    // `process.env` aquí hornea el valor de la máquina que construye la
    // imagen, no el del despliegue. El módulo publica esta opción en
    // `runtimeConfig.public.i18n.baseUrl`, así que el dominio se inyecta en
    // ARRANQUE con `NUXT_PUBLIC_I18N_BASE_URL=https://<dominio del viewer>`.
    // Vacío = i18n omite los hreflang y avisa en cada SSR.
    // `lazy` ya no es opción en @nuxtjs/i18n v10: la carga diferida de los
    // catálogos es el comportamiento por defecto. `vueI18n` se resuelve
    // relativo a i18n/ (restructureDir), no a la raíz del repo.
    vueI18n: 'i18n.config.ts',
    detectBrowserLanguage: {
      useCookie: true,
      cookieKey: 'lamula_i18n',
      // Solo en `/`: un deep link compartido debe abrirse en el idioma que
      // dice su URL, no en el del navegador de quien lo recibe.
      redirectOn: 'root',
      alwaysRedirect: false,
    },
  },

  // STAGING_SPA=1 SOLO para el preview de Cloudflare Pages, que no tiene
  // Nitro detrás (deploy/staging-worker/README.md). Producción es siempre SSR.
  ssr: process.env.STAGING_SPA !== '1',

  // Server Node normal en el Swarm (Cloudflare pasa a ser solo DNS/CDN
  // delante, orange-cloud) — Postgres directo por red interna, sin
  // binding ni Pages Functions. Ver docs/arquitectura.md y el plan de
  // migración D1→Postgres.
  nitro: {
    preset: 'node-server',
  },

  typescript: {
    strict: true,
  },

  runtimeConfig: {
    // NUXT_DAL_ADAPTER=fixture → DAL sirve grabaciones commiteadas (decisión 3)
    dalAdapter: '',
    // Postgres self-hosted en el Swarm — NUXT_PG_* sobreescribe cada uno.
    pgHost: '',
    pgPort: '5432',
    pgDatabase: '',
    pgUser: '',
    pgPassword: '',
    pgWriteUser: '',
    pgWritePassword: '',
    // Evaluador de alertas (decisión 64). Apagado salvo NUXT_ALERTS_ENABLED=1:
    // es un proceso que corre solo y manda notificaciones a gente real, así
    // que encenderlo es una decisión de despliegue, no un efecto secundario de
    // tener Postgres configurado.
    alertsEnabled: '',
    // NUXT_ADMIN_PASSWORD / NUXT_ADMIN_SESSION_SECRET (#15). adminToken: legado,
    // respaldo de ambos mientras el despliegue migra sus secretos.
    adminPassword: '',
    adminSessionSecret: '',
    // Plano demo (lamula-jobs): si hay URL, las credenciales de Postgres salen del token del job (cookie).
    // NUXT_JOBS_API_URL / NUXT_JOBS_INTERNAL_KEY. Vacío = viewer de producción, sin cambios.
    jobsApiUrl: '',
    jobsInternalKey: '',
    adminToken: '',
    feedbackWebhookUrl: '',
    turnstileSecret: '',
    turnstileDisabled: '',
    // Better Stack Logs — NUXT_BETTERSTACK_TOKEN vía secret Swarm propio
    // del viewer (nexrad_viewer_betterstack_token), separado del
    // nexrad_betterstack_source_token del pipeline (servicios ingest).
    betterstackToken: '',
    betterstackEndpoint: '',
    // Web Push (decisión 64). Sin el PAR de claves, /api/alerts/config
    // devuelve enabled:false y la UI no ofrece activar alertas — nunca un
    // secreto por defecto. Generar una sola vez y guardarlas como secrets del
    // Swarm:  pnpm exec web-push generate-vapid-keys
    // NUXT_VAPID_PUBLIC_KEY / NUXT_VAPID_PRIVATE_KEY / NUXT_VAPID_SUBJECT
    // (subject: URI `mailto:` o `https:`; un localhost da 403 BadJwtToken en
    // algunos push services).
    vapidPublicKey: '',
    vapidPrivateKey: '',
    vapidSubject: '',
    // Digital Asset Links de la TWA (decisión 64) — /.well-known/assetlinks.json.
    // La huella la rota Play App Signing, así que va por entorno y no horneada
    // en build. NUXT_ANDROID_PACKAGE / NUXT_ANDROID_FINGERPRINTS (SHA-256
    // separadas por comas: la de subida y la de Play App Signing).
    androidPackage: '',
    androidFingerprints: '',
    // NUXT_CORS_ORIGINS — orígenes permitidos en /api/feedback**, separados por comas
    // (decisión 50). Vacío = sin CORS, como antes.
    // Producción: https://process.ladetec.com (solo ese; los previews de Pages quedan fuera).
    corsOrigins: '',
    public: {
      // NUXT_PUBLIC_R2_BASE_URL — origen público del bucket R2 (cog_url)
      r2BaseUrl: 'https://nexrad-raster.ladetec.com',
      turnstileSiteKey: '',
      // NUXT_PUBLIC_CONTACT_EMAIL — contacto de la política de privacidad;
      // vacío = remite al formulario de opinión
      contactEmail: '',
      // NUXT_PUBLIC_DEMO_JOB=true en el viewer demo: oculta viento y rayos (sin GFS/GLM históricos)
      demoJob: false,
      // Instancia de casos preparados: datos históricos fijos, sin pastilla «EN VIVO»
      casosOnly: false,
      // NUXT_PUBLIC_CASOS_URL — origen de la instancia del viewer de casos preparados (D19); vacío = esta misma
      casosUrl: '',
      // NUXT_PUBLIC_DEMO_URL — origen de la página del demo, para volver a ella desde el viewer de casos; vacío = sin enlace
      demoUrl: '',
      buildId: process.env.GIT_SHA || 'dev',
      cartoApiKey: process.env.NUXT_PUBLIC_CARTO_API_KEY || 'cb1_4iib_1_1dfa4e98cff8bebc4902181e',
    },
  },

  // Decisión 14: PrimeVue v4 unstyled, Tailwind como capa de estilos.
  primevue: {
    options: {
      unstyled: true,
    },
  },
})
