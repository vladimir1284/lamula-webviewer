<script setup lang="ts">
// Título, descripción y `<html lang>` salen del catálogo i18n (F5), no de
// `nuxt.config.ts`: allí quedan solo los metadatos que no dependen del idioma
// (favicons, theme-color). `useLocaleHead` añade además los
// `hreflang` alternos de cada locale, que es lo que hace compartible un deep
// link en el idioma correcto.
const { t, locale } = useI18n()
const localeHead = useLocaleHead()

// Tema claro/oscuro (D62). Se llama UNA vez, en la raíz: el composable pone y
// quita la clase `.dark` en <html> y escucha el cambio de esquema del sistema.
// El script de <head> ya dejó la clase puesta antes de hidratar; esto solo la
// mantiene al día y la expone a PrefsDialog por `useState`.
useTheme()

// Los scrapers de Open Graph (Facebook, LinkedIn, WhatsApp, Slack) exigen
// og:image ABSOLUTA; una ruta relativa deja la tarjeta sin imagen. El dominio
// sale del mismo `baseUrl` de arranque que usan canonical/hreflang
// (NUXT_PUBLIC_I18N_BASE_URL); sin él queda relativa, como antes.
const baseUrl = String(useRuntimeConfig().public.i18n?.baseUrl ?? '').replace(/\/$/, '')
const ogImage = `${baseUrl}/og-image.jpg`

useHead(() => ({
  ...localeHead.value,
  title: t('app.title'),
  meta: [
    ...(localeHead.value.meta ?? []),
    { name: 'description', content: t('app.description') },
    { property: 'og:title', content: t('app.shortTitle') },
    { property: 'og:description', content: t('app.description') },
    { name: 'twitter:title', content: t('app.shortTitle') },
    { name: 'twitter:description', content: t('app.description') },
    { property: 'og:image', content: ogImage },
    { property: 'og:image:type', content: 'image/jpeg' },
    { property: 'og:image:width', content: '1200' },
    { property: 'og:image:height', content: '630' },
    { property: 'og:image:alt', content: t('app.ogImageAlt') },
    { name: 'twitter:image', content: ogImage },
    { name: 'twitter:image:alt', content: t('app.ogImageAlt') },
  ],
  // WebSite: lo que Google usa para el nombre del sitio en los resultados.
  script: baseUrl
    ? [{
        key: 'ld-website',
        type: 'application/ld+json',
        innerHTML: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'WebSite',
          'name': 'LAMULA WebViewer',
          'alternateName': 'LAMULA',
          'url': `${baseUrl}/`,
          'description': t('app.description'),
          'inLanguage': locale.value,
        }),
      }]
    : [],
}))
</script>

<template>
  <NuxtPage />
</template>
