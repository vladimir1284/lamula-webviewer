import type { Preview } from '@storybook-vue/nuxt'
import { withThemeByClassName } from '@storybook/addon-themes'
import '../assets/css/tailwind.css'
import '@fontsource-variable/inter'

const preview: Preview = {
  decorators: [
    // Misma mecánica que la app: clase `.dark` en <html> (useTheme / D62).
    withThemeByClassName({
      themes: { Claro: '', Oscuro: 'dark' },
      defaultTheme: 'Claro',
      parentSelector: 'html',
    }),
  ],
  parameters: {
    layout: 'centered',
    backgrounds: { disable: true },
    controls: { expanded: true },
    // D62: WCAG AA es criterio de aceptación — una violación falla el test.
    a11y: { test: 'error' },
    options: {
      storySort: {
        order: ['Introducción', 'Fundamentos', ['Colores', 'Tipografía', 'Forma'], 'Marca', 'Componentes', 'Patrones'],
      },
    },
  },
}
export default preview
