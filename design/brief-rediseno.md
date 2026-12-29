# Brief para el agente: rediseño «Tinta y cielo» de LAMULA WebViewer

Repo: `vladimir1284/lamula-webviewer` · Base verificada: `8c7d36b` (`main`, 2026-12-12) · Decisiones nuevas: **D62** (sistema de diseño, tema, logo) y **D63** (docs + Storybook en un Worker).

Vas a llevar al código el rediseño aprobado por el usuario: sistema de diseño propio con tema claro por defecto y oscuro opcional, logo nuevo, versión móvil y de escritorio, y Storybook desplegado junto a la documentación. La infraestructura base ya está hecha y verificada (parche `0001-rediseno-base.patch`). Tu trabajo es la migración de los componentes y las funciones nuevas, por fases.

**Antes de nada lee, en este orden:** `CLAUDE.md` del repo (reglas y estado), `docs/decisiones.md` (sobre todo D18, D23, D36, D54, D55, D56, D58, D59 y, tras aplicar el parche, D62 y D63), `docs/sistema-diseno.md` (lo añade el parche) y los mockups de `design/mockups/`.

---

## 0. Qué hay en el paquete

| Ruta | Qué es |
|---|---|
| `0001-rediseno-base.patch` | Parche `git am` sobre `8c7d36b` con toda la base: tokens, Tailwind, tema, fuente, logo, iconos regenerados, Storybook, Worker de docs, docs y decisiones. Incluye `pnpm-lock.yaml`. |
| `repo/` | Los mismos ficheros nuevos o cambiados, en su ruta del repo (sin el lockfile). Para resolver a mano si el parche no aplica. |
| `design/tokens/` | `lamula.tokens.json` (formato DTCG, **fuente de verdad**) y `tokens.css` generado. |
| `design/logo/` | SVG finales (símbolo claro/oscuro/mono/blanco, favicon temático, icono de app, logotipo claro/oscuro) y PNG exportados. |
| `design/mockups/` | Capturas a 2× de las 15 pantallas (móvil claro, móvil oscuro, escritorio, paletas) y su HTML estático en `html/` (abrir en el navegador; son referencia, no código a copiar). |
| `AGENT_BRIEF.md` | Este brief. |
| `docs/especificacion-pantallas.md` | Especificación pantalla por pantalla: elementos, tokens, estados e interacciones. |

## 1. Reglas que no se negocian

- Todo lo que dice `CLAUDE.md` sigue en pie: estado de UI en **XState** con la URL como fuente de verdad (D18/D23), i18n **es + en** con paridad (`pnpm check:i18n`), PrimeVue unstyled + Tailwind (D14), solo lectura sobre el contrato del pipeline, imports de `shared/` vía `#shared`.
- **Colores solo con tokens `lm-*`.** En código nuevo o migrado no puede haber `slate-*`, `teal-*`, `emerald-*`, `amber-*`, `red-*`, `sky-*` ni hex sueltos en plantillas. Excepciones: la paleta del radar (`shared/products/`), las capas de OpenLayers que pintan datos (fenómenos, viento, rayos) y el chrome del export, que tiene su propia tabla `COLORS` (fase 5).
- **No toques la paleta del radar ni la geometría de la leyenda del export** (`utils/export/legend-geometry.ts`, D40) salvo que una fase lo diga.
- **Conserva todos los `data-testid`.** Los e2e dependen de ellos. Si un elemento se mueve, el `data-testid` se mueve con él. Si uno desaparece de verdad, actualiza el spec en el mismo commit y explícalo en el mensaje.
- **Sin cambios de máquina de estados salvo que la fase lo pida.** Si tocas una, actualiza `docs/maquinas-estado.md` en el mismo commit (regla del repo).
- Objetivos táctiles de 44 px (D55/D56); foco visible (D54); `<dialog>` nativo con `showModal()` para hojas y modales (patrón del repo: no hay modal genérico).
- Después de cada build o e2e, aplica la skill `.claude/skills/discard-generated-assets` **excepto** en el commit de la fase 0, donde los iconos regenerados SÍ son el cambio buscado.
- Rama `feat/rediseno-tinta-y-cielo`, un PR por fase. CI en verde en cada uno: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm check:i18n`, `pnpm build`, `pnpm test:e2e` y el workflow `docs`.

## 2. Fases

### Fase 0 · Aplicar la base (ya verificada)

```bash
git checkout -b feat/rediseno-tinta-y-cielo
git am < 0001-rediseno-base.patch        # si falla: git am --abort y copia repo/ encima, luego `pnpm install`
pnpm install
pnpm lint && pnpm typecheck && pnpm test && pnpm check:i18n && pnpm build
pnpm build-storybook
uvx --with mkdocs-material==9.* mkdocs build --strict
```

Qué trae (todo comprobado sobre `8c7d36b` con `nuxt build`, `typecheck`, `eslint`, `check:i18n`, `vitest`, `storybook build`, `mkdocs build --strict` y `wrangler deploy --dry-run`):

- `assets/css/tokens.css` y `tailwind.config.ts`: utilidades `bg-lm-surface`, `text-lm-text-muted`, `rounded-lm-sheet`, `shadow-lm-float`, `text-lm-time`, `min-h-lm-touch`… `darkMode: 'class'`.
- `assets/css/tailwind.css`: importa los tokens, pone fuente y colores base en `html` y cambia el anillo de foco de D54 a `lm-accent` con un halo `--lm-focus-halo`.
- `nuxt.config.ts`: `css: ['@fontsource-variable/inter']`, dos `theme-color` (uno por esquema), y el script de arranque del tema en `<head>`.
- `composables/useTheme.ts` (+ `tests/unit/theme.spec.ts`, con un canario que exige que el script de `nuxt.config.ts` sea idéntico a `THEME_BOOT_SCRIPT`).
- Logo: `logo.svg`, `assets/brand/*`, `components/AppLogo.vue` (con la prop nueva `tone`), `components/AppLockup.vue` (nuevo), `scripts/build-assets.mjs` reescrito y `public/` regenerado.
- Storybook: `.storybook/`, `stories/` (Introducción, Fundamentos/Colores, Tipografía, Forma, Marca/Logo), scripts `storybook` y `build-storybook`.
- Dependencias: `@fontsource-variable/inter`, `storybook@~10.6.10`, `@storybook-vue/nuxt@10.0.4`, `@storybook/addon-{docs,a11y,themes}@~10.6.10` y **`vite@~7.3.6` fijado a propósito** (ver D63: sin eso Storybook hoistea Vite 8 y `vitest.config.ts` rompe el typecheck). No subas a Storybook 11: exige Nuxt 4.
- Docs: `docs/sistema-diseno.md`, capturas en `docs/assets/rediseno/`, marca en MkDocs (`docs/stylesheets/lamula.css`, logo, favicon), D62 y D63 en `docs/decisiones.md`, Storybook enlazado en la navegación.
- Despliegue: `deploy/docs-worker/wrangler.jsonc` y `.github/workflows/docs.yml` reescrito (build en PR, deploy en `main`).

Ojo: `AppLogo` ya no acepta la prop `class` declarada (cae al `<svg>` como atributo normal). Revisa sus usos (`pages/index.vue` y donde aparezca): si le pasaban `text-teal-400` para colorearlo, ahora toca `tone="brand"` (por defecto) o `tone="mono"` con un color de token.

**Aceptación F0:** CI en verde; Storybook muestra los fundamentos en claro y en oscuro sin violaciones de accesibilidad; favicon e icono nuevos en la app.

### Fase 1 · Tema y primitivas

1. **Tema en la app:** llama a `useTheme()` una vez (en `app.vue`). En `PrefsDialog.vue`, añade «Tema: Automático / Claro / Oscuro» (control segmentado, i18n `prefs.theme.*`).
2. **Mapa base por defecto según el tema:** en `useViewerPrefs`, cuando **no hay prefs guardadas**, el `base` por defecto es `carto-dark` si el tema resuelto es oscuro y `osm` si es claro. Si hay prefs, se respetan. Test unitario.
3. **Primitivas** en `components/ui/` (cada una con su historia en Storybook, en claro y en oscuro, sin violaciones de a11y):
   - `LmIconButton` (redondo de 44 px para el mapa / cuadrado de 40 px para barras; `aria-label` obligatorio).
   - `LmChip` y `LmToggleChip` (`aria-pressed`).
   - `LmStatusPill` (`live` | `late` | `alert`, con punto + texto). **Sustituye el estilo de `FreshnessBadge.vue`**, sin cambiar su lógica (`stale = minutos > 30`).
   - `LmSheet`: `<dialog>` que es hoja inferior en móvil (`rounded-t-lm-sheet`, asa, altura `half` | `full`, se cierra con ✕, Escape, clic en el velo o deslizando hacia abajo) y panel lateral en `md:`. Gestión de foco nativa de `showModal()`.
   - `LmSegmented` (para tema, unidades, reloj).
4. Si aparece un patrón repetido más, hazlo primitiva; si solo se usa una vez, no.

**Aceptación F1:** el tema cambia en caliente y persiste; sin parpadeo al recargar en oscuro; historias de las cinco primitivas; e2e `prefs.spec.ts` ampliado con el tema.

### Fase 2 · Móvil (< `md`)

Sigue `docs/especificacion-pantallas.md` y los mockups `design/mockups/movil-*`. Resumen:

| Pieza actual | Pasa a |
|---|---|
| `RadarProductChip.vue` (y `MosaicDomainChip.vue`) | **Pastilla de radar** arriba (icono, `SITE · nombre` y producto, ▾) que abre la hoja **Cambiar radar**; debajo, `LmStatusPill` de frescura. VCP, elevación y valor pasan a la tarjeta de **Tocar el mapa**. |
| `LayersMenu.vue` | Botón de capas de 56 px arriba a la derecha → `LmSheet` a media altura: miniaturas de mapa base, rejilla 2×2 de capas (Rayos, Viento, Satélite, Fenómenos), referencias como `LmToggleChip`, opacidad. Unidades, Anotar, Exportar, Opinión y Datos (Celdas/Tendencia/VWP) pasan al menú **Más** (⋯). |
| `TimelineStrip.vue` + `TimelineMenu.vue` + `MapLegend.vue` | **Hoja inferior fija:** reproducir (48 px, `lm-primary`), hora (`text-lm-time`), chips «50 min» (ventana/fotogramas, abre `TimelineMenu`) y «1×» (velocidad), la barra de tiempo nueva y la leyenda compacta con palabras. |
| — (nuevo) | Columna derecha de `LmIconButton` redondos: mi ubicación, compartir, más. |
| — (nuevo) | **Cambiar radar** (`LmSheet` casi completa): buscador, recientes (máx. 3, `lamula:recent-sites`), mosaicos, lista de radares con `LmStatusPill` calculado de `radars.last_seen_at`. |
| — (nuevo) | **Tocar el mapa:** tarjeta con valor + categoría en palabras + coordenadas + distancia al radar + barrido/elevación/VCP + acciones «Animar esta zona» y «Compartir». |

Detalles que importan:

- **Barra de tiempo nueva** (D62): sin marcas visibles; pista de 4 px (`lm-border`, recorrido en `lm-accent`); tirador de 24 px; burbuja `lm-inverse` con la hora mientras se reproduce o se arrastra; extremos «08:50» y «Ahora»; «Ir a ahora» cuando no se está en el último barrido. **Conserva la escala única `at()` de D58**, la conversión puntero→tiempo y todos los handlers: es un cambio de presentación. El objetivo táctil de la pista sigue midiendo 44 px.
- **«En vivo»:** la pastilla de frescura es lo único que dice «En vivo». El toggle `liveRefresh` deja de rotularse «EN VIVO»: se presenta como «Ir a ahora» o «Seguir en directo» (texto i18n). Con un dato de más de 30 min, aviso ámbar «Datos retrasados».
- **Tocar el mapa vs. seleccionar celda:** en `RadarMap.vue`, el `singleclick` sobre el marcador de una celda sigue seleccionándola (comportamiento actual). Fuera de una celda abre la tarjeta. Con el modo anotar activo (`annotationMachine` en `drawing`), no abre nada. El valor reutiliza lo que hoy calcula el valor bajo el cursor (`cursorLabel`, `cursorLatLonLabel`).
- **Categoría en palabras:** solo para productos de reflectividad. Propuesta, pendiente de validación del experto, como las paletas (puerta M2): < 15 «Muy ligera» · 15–30 «Ligera» · 30–40 «Moderada» · 40–50 «Fuerte» · 50–60 «Muy fuerte» · ≥ 60 «Posible granizo». Para los demás productos, solo valor y unidad. Función pura en `shared/products/` + test.
- **Primera carga** (`pages/index.vue`): 1) último radar de `lamula:prefs` (como hoy); 2) si no hay, el más cercano usando `cf-iplatitude`/`cf-iplongitude` leídas en SSR con `useRequestHeaders` y la distancia a `radars.lat/lon` (función pura `nearestRadar` + test); 3) si no hay cabeceras, `radars[0]` (como hoy). Solo en el caso 2, aviso `lm-inverse` de 4 s «Radar más cercano a tu ubicación · Cambiar». Nunca un selector al entrar. **Requiere activar en Cloudflare la Managed Transform «Add visitor location headers»** en la zona del visor (díselo al usuario; sin ella se cae al caso 3 sin romper nada).
- **Nombres de ciudad:** los mockups dicen «AMX · Miami, FL», pero el contrato no trae nombres (pendiente desde D59) y no se pueden escribir a mano (radar-agnóstico). Muestra `site_id` y producto. Deja el hueco preparado para un `name` opcional y el buscador buscando por código.
- **Mosaico:** misma estructura; la pastilla muestra el dominio («Mosaico GULF · N radares») y la hoja de cambiar es la misma.

**Aceptación F2:** a 320, 360, 390, 414 y 768 px nada se solapa ni se corta (mide el DOM como en D55/D56, no a ojo); controles ≥ 44 px; capturas a 390×844 comparables con `design/mockups/movil-claro/*` y `movil-oscuro/*`; `e2e/mobile.spec.ts` y `a11y.spec.ts` ampliados (hoja de capas, cambiar radar, tocar el mapa, aviso de cercanía); historias de las piezas nuevas.

### Fase 3 · Escritorio (≥ `md`)

Mockups `design/mockups/escritorio/*`. **Panel izquierdo** de 360 px (marca + `LmStatusPill`, botón de radar con atajo `/`, «Bajo el cursor» y rejilla barrido/elevación/VCP) y **tarjeta de leyenda** abajo a la izquierda (con la fila «RF · ambigüedad de rango»). **Barra superior derecha:** compartir, exportar, anotar, tema (luna/sol: alterna entre claro y oscuro explícitos), más y «Capas» con texto. **Panel lateral derecho** de capas de 340 px (incluye Celdas/Tendencia/VWP y el suavizado). Zoom y ubicación abajo a la derecha (se desplazan a la izquierda del panel cuando está abierto). **Barra de tiempo** abajo, entre el panel izquierdo y el borde, con tooltip de hora al pasar el ratón. Atajos: `/`, Espacio, `←` `→`, que no deben chocar con la regla de D54 («el dueño de una tecla es quien tiene el foco»).

Revisa D58 (auto-ocultado, pastillas que se pliegan): lo que siga teniendo sentido se queda; lo que el panel nuevo hace innecesario se quita, con su nota en D62.

**Aceptación F3:** capturas a 1440×900 y 1280×800 comparables con los mockups; navegable entero con teclado; e2e existentes en verde.

### Fase 4 · Resto de componentes y overlays

Migra a tokens lo que quede: `DataModal`, `CellTable`, `TrendChart`, `VwpChart`, `VwpTable`, `ExportDialog`, `FeedbackDialog`, `FeedbackNudge`, `VcpInfoModal`, `AnnotationBar`, `NotOfficialBadge`, `DayPicker`, `DemoRequestForm`, páginas `admin/*`, `demo`, `j/[token]`, `index.vue`. Los gráficos SVG (`TrendChart`, `VwpChart`) usan tokens para ejes, rejilla y texto, en los dos temas. Revisa la legibilidad de los overlays de OpenLayers (etiquetas, fenómenos, anillos de cobertura) sobre OSM claro y CARTO oscuro: hoy están pensados para fondo oscuro, y `BASE_MAP_TONES` ya existe para eso.

Añade `scripts/check-tokens.mjs` (falla si encuentra clases de color de Tailwind crudas o hex en `components/` y `pages/`, con una lista blanca explícita) y conéctalo a `ci.yml`.

**Aceptación F4:** `check-tokens` en verde y en CI; los modales se ven bien en los dos temas; historias de los componentes de datos con fixtures.

### Fase 5 · Export, marca y cierre

- `utils/export/chrome.ts`: tabla `COLORS` alineada con los tokens. La cinta del export usa el tema claro por defecto, o el del usuario; decide y documenta. Marca de agua: `public/logo.svg` (ya es el logo nuevo). Revisa con `pnpm build && pnpm shot:export`.
- `public/og-image.jpg`: nueva captura real del visor con el estilo nuevo (1200×630, D59). Es manual: déjala lista y avisa al usuario.
- `CLAUDE.md`: párrafo de estado del rediseño (qué cambió, dónde están los tokens, la regla de colores, Storybook, el Worker de docs).
- D62: añade sub-viñetas con lo que la implementación descubrió (como en D58 o D60).

### Fase 6 · Despliegue de docs + Storybook (lo hace el usuario con tu guía)

1. Secrets `CLOUDFLARE_API_TOKEN` (con permiso *Workers Scripts: Edit*) y `CLOUDFLARE_ACCOUNT_ID`. Ya existen para Pages; comprueba que el token tiene el permiso de Workers.
2. El primer push a `main` crea el Worker `lamula-webviewer-docs`.
3. Mover el dominio de las docs del proyecto de Pages al Worker (*Custom domains* del Worker, o `routes` en `wrangler.jsonc`) y comprobar `/`, `/sistema-diseno/` y `/storybook/`.
4. Borrar el proyecto de Pages `lamula-webviewer-docs` cuando el Worker responda en el dominio.

## 3. Medidas de referencia (móvil, 390×844)

| Elemento | Medida |
|---|---|
| Márgenes laterales de lo flotante | 12 px; primera fila a 52 px del borde superior (respetar `env(safe-area-inset-top)`) |
| Pastilla de radar / botón de capas | alto 56 px, `rounded-lm-xl`; botón de capas 56×56 |
| Botones redondos de la columna derecha | 44×44, separación 8 px |
| Pastilla de frescura | alto 32 px, `rounded-full` |
| Hoja inferior | `rounded-t-lm-sheet`, padding 8/18/30 px (+ `safe-area-inset-bottom`), separación 16 px, asa de 36×4 px |
| Reproducir | 48 px de diámetro, `lm-primary` |
| Barra de tiempo | pista de 4 px; tirador de 24 px; objetivo táctil de 44 px de alto |
| Leyenda | barra de 6 px, `rounded-full`, etiquetas `text-lm-caption` |
| Hoja de capas | empieza en `top: 286px` (media altura); miniaturas de mapa base de 52 px de alto en rejilla de 4; capas en rejilla de 2×2 de 56 px |

Escritorio: panel izquierdo de 360 px con 20 px de margen; barra superior derecha de 44 px de alto; panel de capas de 340 px desde `top: 76px`; barra de tiempo desde `left: 400px`.

## 4. Fuera de alcance

- Cambiar paletas del radar, productos o contrato de datos.
- Nombres de ciudad (dependen del pipeline, D59).
- Storybook 11 o Nuxt 4.
- La página de inicio no necesita rediseño visual más allá de los tokens (es una redirección).

## 5. Preguntas abiertas para el usuario

Pregúntalas en el PR de la fase correspondiente, no antes de empezar:

1. (F2) ¿Valida el experto las categorías de reflectividad en palabras?
2. (F5) ¿La cinta del export va siempre en claro o sigue el tema del usuario?
3. (F6) ¿Qué dominio tendrán las docs en el Worker?
4. (F2) ¿Se activa la Managed Transform de geolocalización en la zona del visor?
