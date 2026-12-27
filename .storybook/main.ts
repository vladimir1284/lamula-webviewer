import type { StorybookConfig } from '@storybook-vue/nuxt'

// Storybook del sistema de diseño LAMULA (D62). Arranca la app Nuxt de verdad
// (módulos, auto-imports, i18n, Tailwind con los tokens), así que una historia
// renderiza el mismo componente que la app, no una copia.
//
// Se despliega junto a la documentación MkDocs en el mismo Worker de
// Cloudflare, bajo /storybook/ (D63, wrangler.jsonc + .github/workflows/docs.yml).
const config: StorybookConfig = {
  stories: [
    '../stories/**/*.mdx',
    '../stories/**/*.stories.@(ts|js)',
    '../components/**/*.stories.@(ts|js)',
  ],
  addons: ['@storybook/addon-docs', '@storybook/addon-a11y', '@storybook/addon-themes'],
  framework: { name: '@storybook-vue/nuxt', options: {} },
  staticDirs: ['../public', { from: '../assets/brand', to: '/brand' }],
  core: { disableTelemetry: true },
}
export default config
