// Sin `import type { Config } from 'tailwindcss'`: tailwindcss no es
// dependencia directa (la trae @nuxtjs/tailwindcss) y pnpm no la resuelve
// desde la raíz.

// Sistema de diseño LAMULA «Tinta y cielo» (D62). Los valores viven en
// assets/css/tokens.css (generado desde design/tokens/lamula.tokens.json);
// acá solo se exponen como utilidades con nombre SEMÁNTICO bajo `lm-`.
//
// Regla: en componentes nuevos o migrados, nada de `slate-*`/`teal-*` crudos —
// `bg-lm-surface`, `text-lm-text-muted`, `border-lm-border`, `bg-lm-accent`…
// El tema oscuro no necesita variantes `dark:` para color: las variables
// cambian solas bajo `.dark`. `dark:` queda para lo que NO es color (p. ej.
// cambiar el mapa base por defecto, invertir una imagen).
//
// La paleta del RADAR no está acá a propósito: vive en shared/products/ y no
// depende del tema (D62).

const c = (name: string) => `rgb(var(--lm-${name}) / <alpha-value>)`

export default {
  darkMode: 'class',
  // @nuxtjs/tailwindcss ya añade components/pages/layouts/app.vue; esto suma
  // las historias de Storybook y la documentación MDX.
  content: ['./stories/**/*.{vue,ts,mdx}', './.storybook/**/*.{ts,vue}'],
  theme: {
    extend: {
      colors: {
        lm: {
          'canvas': c('canvas'),
          'surface': c('surface'),
          'surface-muted': c('surface-muted'),
          'border': c('border'),
          'text': c('text'),
          'text-muted': c('text-muted'),
          'icon-subtle': c('icon-subtle'),
          'primary': c('primary'),
          'on-primary': c('on-primary'),
          'accent': c('accent'),
          'accent-soft': c('accent-soft'),
          'on-accent': c('on-accent'),
          'live': c('live'),
          'live-soft': c('live-soft'),
          'live-dot': c('live-dot'),
          'late': c('late'),
          'late-soft': c('late-soft'),
          'late-border': c('late-border'),
          'late-dot': c('late-dot'),
          'alert': c('alert'),
          'alert-soft': c('alert-soft'),
          'alert-dot': c('alert-dot'),
          'inverse': c('inverse'),
          'on-inverse': c('on-inverse'),
        },
      },
      fontFamily: {
        // misma pila que el sans por defecto de Tailwind, con Inter delante
        sans: ['"Inter Variable"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif', '"Apple Color Emoji"', '"Segoe UI Emoji"', '"Segoe UI Symbol"', '"Noto Color Emoji"'],
        // Solo para el logotipo escrito (D62). El token la define con Space
        // Grotesk delante; sin esa fuente instalada cae en Inter, que es
        // exactamente lo que se quiere: nunca una serif del sistema.
        brand: ['var(--lm-font-brand)'],
      },
      fontSize: {
        // Escala del rediseño. Nombres propios para no pisar text-xs/sm/base,
        // que el código existente usa con sus valores de siempre.
        'lm-caption': ['11px', { lineHeight: '14px', fontWeight: '500' }],
        'lm-label': ['12px', { lineHeight: '16px', fontWeight: '500' }],
        'lm-body-sm': ['13px', { lineHeight: '18px' }],
        'lm-body': ['15px', { lineHeight: '20px' }],
        'lm-title': ['20px', { lineHeight: '26px', fontWeight: '700' }],
        'lm-time': ['22px', { lineHeight: '26px', fontWeight: '700', letterSpacing: '-0.4px' }],
      },
      borderRadius: {
        'lm-sm': 'var(--lm-radius-sm)',
        'lm-md': 'var(--lm-radius-md)',
        'lm-lg': 'var(--lm-radius-lg)',
        'lm-xl': 'var(--lm-radius-xl)',
        'lm-panel': 'var(--lm-radius-panel)',
        'lm-sheet': 'var(--lm-radius-sheet)',
      },
      boxShadow: {
        'lm-float': 'var(--lm-shadow-float)',
        'lm-sheet': 'var(--lm-shadow-sheet)',
      },
      minHeight: { 'lm-touch': '44px' },
      minWidth: { 'lm-touch': '44px' },
    },
  },
}
