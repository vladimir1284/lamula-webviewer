<script setup lang="ts">
// Texto de la página para buscadores y lectores de pantalla (SEO).
//
// Las vistas de radar son un canvas a pantalla completa: sin esto el HTML no
// tiene ni un encabezado ni una frase que indexar. Va oculto VISUALMENTE
// (`sr-only`), no con `display:none`: sigue en el árbol de accesibilidad y
// describe exactamente lo que la página muestra — nada que el usuario no vea
// en el mapa. Fuera del `<div role="application">` del mapa a propósito
// (D54: ahí dentro solo hay canvas). Sin enlaces: un enlace invisible
// recibiría foco con Tab sin que se vea dónde está.
defineProps<{
  heading: string
  paragraphs: string[]
}>()
</script>

<template>
  <section class="sr-only" data-testid="seo-intro">
    <h1>{{ heading }}</h1>
    <p v-for="(p, i) in paragraphs" :key="i">
      {{ p }}
    </p>
  </section>
</template>
