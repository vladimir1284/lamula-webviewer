<script setup lang="ts">
// Barra flotante del modo anotación (F7.2). Visible solo con el modo
// encendido; el estado vive en annotationMachine (decisión 18), aquí solo
// entran props y salen eventos.
//
// Centrada abajo sobre el timebar: la esquina superior izquierda es del chip
// de radar/producto y la derecha del menú de capas (D36).
import type { AnnotationKind } from '../utils/export/annotations'
import { ANNOTATION_COLORS } from '../utils/export/annotations'

defineProps<{
  tool: AnnotationKind
  color: string
  text: string
  /** anotaciones del sitio mostrado — habilita deshacer/borrar */
  count: number
}>()

defineEmits<{
  'set-tool': [tool: AnnotationKind]
  'set-color': [color: string]
  'set-text': [text: string]
  'undo': []
  'clear': []
  'close': []
}>()

const { t } = useI18n()

const TOOLS: { kind: AnnotationKind, label: string, glyph: string }[] = [
  { kind: 'arrow', label: t('export.annotations.tools.arrow'), glyph: '↗' },
  { kind: 'circle', label: t('export.annotations.tools.circle'), glyph: '◯' },
  { kind: 'freehand', label: t('export.annotations.tools.freehand'), glyph: '✎' },
  { kind: 'text', label: t('export.annotations.tools.text'), glyph: 'T' },
]
</script>

<template>
  <div
    data-testid="annotation-bar"
    class="pointer-events-auto absolute bottom-28 left-1/2 z-20 flex -translate-x-1/2 flex-wrap items-center gap-2 rounded-lm-md border border-lm-border bg-lm-surface/95 px-3 py-2 shadow-lm-float backdrop-blur"
  >
    <div class="flex gap-1">
      <button
        v-for="item in TOOLS"
        :key="item.kind"
        type="button"
        :data-testid="`annotation-tool-${item.kind}`"
        :aria-pressed="tool === item.kind"
        :title="item.label"
        class="size-9 rounded-lm-sm border text-base"
        :class="tool === item.kind
          ? 'border-lm-accent bg-lm-accent-soft text-lm-accent'
          : 'border-lm-border bg-lm-surface-muted hover:bg-lm-surface'"
        @click="$emit('set-tool', item.kind)"
      >
        {{ item.glyph }}
      </button>
    </div>

    <div class="flex gap-1">
      <button
        v-for="c in ANNOTATION_COLORS"
        :key="c"
        type="button"
        :data-testid="`annotation-color-${c.slice(1)}`"
        :aria-pressed="color === c"
        :title="t('export.annotations.color', { hex: c })"
        class="size-6 rounded-full border-2"
        :class="color === c ? 'border-lm-accent' : 'border-lm-border'"
        :style="{ backgroundColor: c }"
        @click="$emit('set-color', c)"
      />
    </div>

    <input
      v-if="tool === 'text'"
      :value="text"
      data-testid="annotation-text"
      type="text"
      maxlength="120"
      :placeholder="t('export.annotations.textPlaceholder')"
      class="w-44 rounded-lm-sm border border-lm-border bg-lm-surface-muted px-2 py-1 text-sm"
      @input="$emit('set-text', ($event.target as HTMLInputElement).value)"
    >
    <p v-if="tool === 'text' && !text" class="text-xs text-lm-late">
      {{ t('export.annotations.textHint') }}
    </p>

    <div class="flex gap-1">
      <button
        type="button"
        data-testid="annotation-undo"
        class="rounded-lm-sm border border-lm-border bg-lm-surface-muted px-2 py-1.5 text-xs hover:bg-lm-surface-muted disabled:opacity-40"
        :disabled="count === 0"
        @click="$emit('undo')"
      >
        {{ t('export.annotations.undo') }}
      </button>
      <button
        type="button"
        data-testid="annotation-clear"
        class="rounded-lm-sm border border-lm-border bg-lm-surface-muted px-2 py-1.5 text-xs hover:bg-lm-surface-muted disabled:opacity-40"
        :disabled="count === 0"
        @click="$emit('clear')"
      >
        {{ t('export.annotations.clear') }}
      </button>
      <button
        type="button"
        data-testid="annotation-close"
        class="rounded-lm-sm border border-lm-accent bg-lm-accent/20 px-2 py-1.5 text-xs text-lm-accent hover:bg-lm-accent/40"
        @click="$emit('close')"
      >
        {{ t('export.annotations.done') }}
      </button>
    </div>
  </div>
</template>
