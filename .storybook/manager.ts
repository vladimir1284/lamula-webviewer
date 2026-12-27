import { addons } from 'storybook/manager-api'
import { create } from 'storybook/theming'

addons.setConfig({
  theme: create({
    base: 'light',
    brandTitle: 'LAMULA · Sistema de diseño',
    brandUrl: '../',
    brandImage: 'brand/lockup.svg',
    brandTarget: '_self',
    colorPrimary: '#3D3AB8',
    colorSecondary: '#3D3AB8',
    appBg: '#F6F7F9',
    appContentBg: '#FFFFFF',
    appBorderColor: '#DDE1E8',
    textColor: '#141A2A',
    textMutedColor: '#4A5268',
    fontBase: '"Inter Variable", Inter, system-ui, sans-serif',
  }),
})
