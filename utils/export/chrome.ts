// "Chrome" del export: identidad del dato dibujada sobre (o bajo) el mapa.
//
// Canvas2D directo, NO un SVG serializado. Un SVG cargado como imagen es un
// documento aislado: no hereda el CSS de la página ni las fuentes, así que
// `system-ui` resuelve distinto en cada SO y el texto se desplaza o se corta;
// y habría que rasterizarlo con `img.decode()` por dibujo. Lo decisivo es que
// la marca de tiempo cambia en cada frame de un GIF (F7.3), lo que mata el
// atajo de "rasterizar una vez y cachear". Con Canvas2D se mide con
// `measureText()` contra las métricas reales y se dibuja síncrono.
//
// La geometría de la leyenda NO se duplica: sale de `legend-geometry.ts`, el
// mismo módulo que usa MapLegend.vue (decisión 4).
import type { Palette } from '#shared/products'
import type { ClockPref } from '../time-display'
import type { UnitsPref } from '../units'
import { formatFull } from '../time-display'
import { drawAvatar } from './brand'
import { legendGeometry } from './legend-geometry'
import type { BrandImage } from './types'

export type ChromeMode = 'bar' | 'overlay' | 'none'

export interface ChromeParts {
  title: boolean
  meta: boolean
  legend: boolean
  attribution: boolean
  /** logo como marca de agua sobre el mapa — lo dibuja `captureMap`, no `drawChrome` */
  watermark: boolean
  avatar: boolean
}

export interface ChromeSpec {
  mode: ChromeMode
  title: string | null
  site: string
  siteName?: string | null
  /** nombre legible del producto, ya con el mnemónico si se quiere */
  product: string
  /** ISO naive UTC del volumen mostrado */
  timeIso: string | null
  clock: ClockPref
  units: UnitsPref
  palette: Palette | null
  attributions: string[]
  parts: ChromeParts
  /** foto del usuario, ya decodificada; null = sin avatar (F7.2) */
  avatar?: BrandImage | null
  /**
   * Tema de la cinta (D62). Sigue al tema RESUELTO del usuario: el export es
   * WYSIWYG desde D40, y una cinta oscura bajo un mapa claro —o al revés— se
   * lee como un recorte de otra captura. Ausente = oscuro, que es lo que la
   * cinta era antes del rediseño: ningún llamador viejo cambia de aspecto.
   */
  theme?: 'light' | 'dark'
}

export const FONT_STACK = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'

/** Destino principal: chat a tamaño reducido ⇒ tipografía mayor que la de pantalla. */
const PAD = 14
const GAP = 10
const TITLE_SIZE = 12
const HEAD_SIZE = 17
const META_SIZE = 14
const ATTR_SIZE = 10
const LINE_GAP = 5
/** ancho de la leyenda dentro del chrome, acotado para que no coma el bloque de texto */
const LEGEND_MIN = 220
const LEGEND_MAX = 420
const LEGEND_FRACTION = 0.36
/** por debajo de este ancho texto y leyenda no caben lado a lado en la franja */
const BAR_STACK_WIDTH = 560
/** el avatar acompaña al bloque de texto: ni más alto que él, ni ilegible */
const AVATAR_MIN = 32
const AVATAR_MAX = 56

/**
 * Paleta de la cinta, en los dos temas (D62). Es Canvas2D, no CSS: aquí no
 * llegan las variables de `assets/css/tokens.css`, así que los valores se
 * copian a mano. Son LOS MISMOS tokens — si cambian allí, cambian aquí.
 */
const THEMES = {
  dark: {
    barBg: 'rgba(22, 28, 43, 0.94)', // --lm-surface (oscuro)
    pillBg: 'rgba(22, 28, 43, 0.82)',
    head: '#ECEFF5', // --lm-text
    meta: '#A3ABBD', // --lm-text-muted
    title: '#A5A3F5', // --lm-accent
    attr: '#6B7385', // --lm-icon-subtle
    legendInk: '#ECEFF5',
  },
  light: {
    barBg: 'rgba(255, 255, 255, 0.96)', // --lm-surface (claro)
    pillBg: 'rgba(255, 255, 255, 0.88)',
    head: '#141A2A',
    meta: '#4A5268',
    title: '#3D3AB8',
    attr: '#8A91A3',
    legendInk: '#141A2A',
  },
} as const

function colorsOf(spec: ChromeSpec) {
  return THEMES[spec.theme ?? 'dark']
}

export interface ChromeTextLine { text: string, size: number, color: string, weight: string }

export interface ChromeLayout {
  /** alto en px CSS que la franja añade BAJO el mapa (0 fuera del modo 'bar') */
  barHeight: number
  lines: ChromeTextLine[]
  /** caja de la leyenda en px CSS, relativa al canvas final */
  legend: { x: number, y: number, width: number } | null
  attribution: string | null
  /** caja del avatar en px CSS; null = sin avatar (F7.2) */
  avatar: { x: number, y: number, size: number } | null
  /** izquierda del bloque de texto: el avatar lo desplaza */
  textX: number
  /** borde superior del bloque de texto, en px CSS del canvas final */
  textY: number
}

function headLine(spec: ChromeSpec): string {
  const site = spec.siteName ? `${spec.site} · ${spec.siteName}` : spec.site
  return `${site} — ${spec.product}`
}

function textLines(spec: ChromeSpec): ChromeTextLine[] {
  const lines: ChromeTextLine[] = []
  if (spec.parts.title && spec.title) {
    lines.push({ text: spec.title, size: TITLE_SIZE, color: colorsOf(spec).title, weight: '600' })
  }
  if (spec.parts.meta) {
    lines.push({ text: headLine(spec), size: HEAD_SIZE, color: colorsOf(spec).head, weight: '600' })
    if (spec.timeIso) {
      lines.push({
        text: formatFull(spec.timeIso, spec.clock),
        size: META_SIZE,
        color: colorsOf(spec).meta,
        weight: '400',
      })
    }
  }
  return lines
}

function linesHeight(lines: ChromeTextLine[]): number {
  if (lines.length === 0) return 0
  return lines.reduce((acc, l) => acc + l.size, 0) + LINE_GAP * (lines.length - 1)
}

function legendWidth(widthCss: number): number {
  return Math.min(LEGEND_MAX, Math.max(LEGEND_MIN, widthCss * LEGEND_FRACTION))
}

/**
 * Alto que la atribución añade DENTRO de la pastilla de la leyenda en modo
 * superpuesto. Antes se dibujaba suelta contra el borde inferior: quedaba gris
 * sobre el mapa y la pastilla de la leyenda la tapaba a medias.
 */
function attrExtraHeight(hasAttribution: boolean): number {
  return hasAttribution ? ATTR_SIZE + GAP * 0.5 : 0
}

/**
 * Maqueta el chrome en px CSS. Puro: la mitad de los bugs de layout se cazan
 * aquí sin un contexto 2D de por medio.
 */
export function chromeLayout(spec: ChromeSpec, widthCss: number, heightCss: number): ChromeLayout {
  if (spec.mode === 'none') {
    return { barHeight: 0, lines: [], legend: null, attribution: null, avatar: null, textX: 0, textY: 0 }
  }

  const lines = textLines(spec)
  const attribution = spec.parts.attribution && spec.attributions.length > 0
    ? spec.attributions.join(' · ')
    : null

  const showLegend = spec.parts.legend && spec.palette !== null
  const lw = legendWidth(widthCss)
  const lh = showLegend ? legendGeometry(spec.palette!, spec.units, lw).height : 0

  const textH = linesHeight(lines)
  // sin texto el avatar no tiene de qué tomar la altura: va al mínimo legible
  const avatarSize = spec.parts.avatar && spec.avatar
    ? (textH > 0 ? Math.min(AVATAR_MAX, Math.max(AVATAR_MIN, textH)) : AVATAR_MIN)
    : 0
  const avatarGap = avatarSize > 0 ? avatarSize + GAP : 0

  if (spec.mode === 'bar') {
    const attrH = attribution ? ATTR_SIZE + LINE_GAP : 0
    // Un móvil exporta a 320-430 px: ahí la leyenda se pintaba encima del
    // nombre del producto, así que baja a su propio renglón.
    const headH = Math.max(textH, avatarSize)
    const stacked = showLegend && headH > 0 && widthCss < BAR_STACK_WIDTH
    const body = stacked ? headH + GAP + lh : Math.max(headH, lh)
    const headBand = stacked ? headH : body
    const barHeight = body === 0 && attrH === 0 ? 0 : PAD * 2 + body + attrH
    return {
      barHeight,
      lines,
      legend: showLegend
        ? {
            x: stacked ? PAD : widthCss - PAD - lw,
            y: heightCss + PAD + (stacked ? headH + GAP : (body - lh) / 2),
            width: lw,
          }
        : null,
      attribution,
      avatar: avatarSize > 0
        ? { x: PAD, y: heightCss + PAD + (headBand - avatarSize) / 2, size: avatarSize }
        : null,
      textX: PAD + avatarGap,
      textY: heightCss + PAD + (headBand - textH) / 2,
    }
  }

  // overlay: pastilla arriba-izquierda con avatar + texto; abajo-izquierda
  // otra con la leyenda y, dentro de ella, la atribución
  const attrExtra = attrExtraHeight(attribution !== null)
  const contentX = PAD + GAP
  return {
    barHeight: 0,
    lines,
    legend: showLegend
      ? { x: contentX, y: heightCss - PAD - GAP - lh - attrExtra, width: lw }
      : null,
    attribution,
    avatar: avatarSize > 0
      ? { x: contentX, y: PAD + GAP + Math.max(0, (textH - avatarSize) / 2), size: avatarSize }
      : null,
    textX: contentX + avatarGap,
    textY: PAD + GAP,
  }
}

interface RoundRectCapable {
  roundRect?: (x: number, y: number, w: number, h: number, r: number) => void
}

function fillPill(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, pillBg: string): void {
  ctx.fillStyle = pillBg
  const rr = (ctx as unknown as RoundRectCapable).roundRect
  if (typeof rr === 'function') {
    ctx.beginPath()
    rr.call(ctx, x, y, w, h, r)
    ctx.fill()
  }
  else {
    ctx.fillRect(x, y, w, h)
  }
}

function drawLegend(
  ctx: CanvasRenderingContext2D,
  palette: Palette,
  units: UnitsPref,
  box: { x: number, y: number, width: number },
  ink: string,
): void {
  const g = legendGeometry(palette, units, box.width)
  ctx.save()
  ctx.translate(box.x, box.y)

  if (g.mode === 'interpolated') {
    const grad = ctx.createLinearGradient(g.barX, 0, g.barX + g.barW, 0)
    for (const s of g.gradient) grad.addColorStop(Math.min(1, Math.max(0, s.offset)), s.color)
    ctx.fillStyle = grad
    ctx.fillRect(g.barX, g.barY, g.barW, g.barH)
  }
  for (const r of g.rects) {
    ctx.fillStyle = r.color
    ctx.fillRect(r.x, g.barY, r.width, g.barH)
  }

  ctx.strokeStyle = ink
  ctx.fillStyle = ink
  ctx.lineWidth = 1
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.font = `400 ${g.tickFontSize}px ${FONT_STACK}`
  for (const tick of g.ticks) {
    ctx.beginPath()
    ctx.moveTo(tick.x, g.tickLineY1)
    ctx.lineTo(tick.x, g.tickLineY2)
    ctx.stroke()
    // la marca se dibuja siempre; la etiqueta solo si no pisa a la anterior
    if (tick.showLabel) ctx.fillText(tick.label, tick.x, g.tickLabelY)
  }

  ctx.globalAlpha = 0.75
  ctx.textAlign = 'right'
  ctx.font = `400 ${g.unitFontSize}px ${FONT_STACK}`
  ctx.fillText(g.unitLabel, g.unitX, g.unitY)
  ctx.restore()
}

/**
 * Dibuja el chrome sobre `ctx`, que debe cubrir el canvas FINAL
 * (mapa + franja). `scale` convierte px CSS a px del canvas.
 */
export function drawChrome(
  ctx: CanvasRenderingContext2D,
  spec: ChromeSpec,
  px: { widthCss: number, heightCss: number, scale: number },
): void {
  if (spec.mode === 'none') return
  const colors = colorsOf(spec)
  const layout = chromeLayout(spec, px.widthCss, px.heightCss)
  if (layout.lines.length === 0 && !layout.legend && !layout.attribution && !layout.avatar) return

  ctx.save()
  ctx.setTransform(px.scale, 0, 0, px.scale, 0, 0)
  ctx.textBaseline = 'top'

  const textH = linesHeight(layout.lines)

  if (spec.mode === 'bar') {
    ctx.fillStyle = colors.barBg
    ctx.fillRect(0, px.heightCss, px.widthCss, layout.barHeight)
  }

  let y = layout.textY
  if (spec.mode === 'overlay') {
    if (layout.lines.length > 0 || layout.avatar) {
      // ancho medido, no adivinado: un nombre de producto largo no se sale
      let w = 0
      for (const line of layout.lines) {
        ctx.font = `${line.weight} ${line.size}px ${FONT_STACK}`
        w = Math.max(w, ctx.measureText(line.text).width)
      }
      const avatarW = layout.avatar ? layout.avatar.size + GAP : 0
      const boxW = Math.min(px.widthCss - PAD * 2, avatarW + w + GAP * 2)
      const boxH = Math.max(textH, layout.avatar?.size ?? 0) + GAP * 2
      fillPill(ctx, PAD, PAD, boxW, boxH, 10, colors.pillBg)
    }
  }

  if (layout.avatar && spec.avatar) drawAvatar(ctx, spec.avatar, layout.avatar)

  const textX = layout.textX
  ctx.textAlign = 'left'
  for (const line of layout.lines) {
    ctx.font = `${line.weight} ${line.size}px ${FONT_STACK}`
    ctx.fillStyle = line.color
    ctx.fillText(line.text, textX, y)
    y += line.size + LINE_GAP
  }

  const attrExtra = attrExtraHeight(layout.attribution !== null)
  let legendHeight = 0

  if (layout.legend && spec.palette) {
    legendHeight = legendGeometry(spec.palette, spec.units, layout.legend.width).height
    if (spec.mode === 'overlay') {
      fillPill(
        ctx,
        layout.legend.x - GAP,
        layout.legend.y - GAP,
        layout.legend.width + GAP * 2,
        legendHeight + GAP * 2 + attrExtra,
        10,
        colors.pillBg,
      )
    }
    drawLegend(ctx, spec.palette, spec.units, layout.legend, colors.legendInk)
  }

  if (layout.attribution) {
    ctx.font = `400 ${ATTR_SIZE}px ${FONT_STACK}`
    ctx.fillStyle = colors.attr
    ctx.textAlign = 'left'
    if (spec.mode === 'bar') {
      ctx.textBaseline = 'alphabetic'
      ctx.fillText(layout.attribution, PAD, px.heightCss + layout.barHeight - PAD + ATTR_SIZE * 0.2)
    }
    else {
      ctx.textBaseline = 'top'
      // dentro de la pastilla de la leyenda; sin leyenda, pastilla propia
      const ax = layout.legend ? layout.legend.x : PAD + GAP
      const ay = layout.legend
        ? layout.legend.y + legendHeight + GAP * 0.5
        : px.heightCss - PAD - GAP - ATTR_SIZE
      if (!layout.legend) {
        const w = ctx.measureText(layout.attribution).width
        fillPill(ctx, ax - GAP, ay - GAP, w + GAP * 2, ATTR_SIZE + GAP * 2, 8, colors.pillBg)
        ctx.fillStyle = colors.attr
      }
      ctx.fillText(layout.attribution, ax, ay)
    }
  }

  ctx.restore()
}
