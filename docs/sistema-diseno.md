# Sistema de diseño «Tinta y cielo»

![LAMULA WebViewer](assets/lamula-lockup.svg#only-light){ width="280" }
![LAMULA WebViewer](assets/lamula-lockup-dark.svg#only-dark){ width="280" }

Fundamentos visuales y patrones del visor (decisión 62). El catálogo vivo de componentes, con su tema claro/oscuro y su auditoría de accesibilidad, está en **[Storybook](/storybook/)**.

| Qué | Dónde |
|---|---|
| Tokens (fuente de verdad) | `design/tokens/lamula.tokens.json` del paquete de rediseño → generan `assets/css/tokens.css` |
| Utilidades Tailwind | `tailwind.config.ts` — todo bajo el prefijo `lm-` |
| Tema claro/oscuro | `composables/useTheme.ts` + script de arranque en `nuxt.config.ts` |
| Logo | `logo.svg` (símbolo), `assets/brand/` (favicon, icono de app, logotipo), `components/AppLogo.vue`, `components/AppLockup.vue` |
| Historias | `stories/` (fundamentos, marca) y `components/*.stories.ts` (componentes) |

## Principios

1. **El radar es el único color.** La interfaz es casi monocroma (tinta sobre blanco, o al revés). La escala de dBZ ya ocupa casi todo el espectro; cualquier color de la interfaz compite con los datos.
2. **El mapa primero.** Los controles flotan sobre el mapa y ocupan lo mínimo. Nada de cabeceras ni barras laterales fijas (continúa D36).
3. **Al alcance del pulgar.** En móvil, lo que se usa a menudo (tiempo, reproducir, leyenda) va abajo; lo que se usa una vez por sesión (radar, capas) va arriba.
4. **Honestidad sobre los datos.** Siempre se ve si el dato está al día. «En vivo» no aparece nunca junto a un dato de hace horas.
5. **Accesible por defecto.** Contraste AA en todos los pares de tokens, objetivos táctiles de 44 px (D55/D56), foco visible sobre cualquier fondo (D54).

## Color

Los tokens son **semánticos**: se nombra el papel, no el tono. El tema oscuro no necesita variantes `dark:` para color: las variables cambian solas bajo `.dark`.

| Token | Claro | Oscuro | Uso |
|---|---|---|---|
| `lm-canvas` | `#F6F7F9` | `#10151F` | Fondo fuera del mapa |
| `lm-surface` | `#FFFFFF` | `#161C2B` | Paneles, hojas, tarjetas |
| `lm-surface-muted` | `#F1F3F7` | `#232A3B` | Chips, campos, celdas de datos |
| `lm-border` | `#DDE1E8` | `#2E3648` | Bordes, separadores, pista de la barra de tiempo |
| `lm-text` | `#141A2A` | `#ECEFF5` | Texto principal |
| `lm-text-muted` | `#4A5268` | `#A3ABBD` | Texto secundario |
| `lm-icon-subtle` | `#8A91A3` | `#6B7385` | Solo iconos inactivos. **Nunca texto** (no llega a 4.5:1) |
| `lm-primary` / `lm-on-primary` | `#141A2A` / `#FFFFFF` | `#ECEFF5` / `#141A2A` | Acción principal (reproducir) |
| `lm-accent` / `lm-on-accent` | `#3D3AB8` / `#FFFFFF` | `#A5A3F5` / `#141A2A` | Selección, enlaces, progreso, foco |
| `lm-accent-soft` | `#EEEDFC` | `#2A2860` | Fondo de lo seleccionado |
| `lm-live` · `-soft` · `-dot` | `#0E7A4E` · `#E3F4EA` · `#16A34A` | `#4ADE80` · `#12321F` · `#22C55E` | Dato al día |
| `lm-late` · `-soft` · `-border` · `-dot` | `#8A5300` · `#FFF3D6` · `#F1C66B` · `#D98E04` | `#F5C35B` · `#3A2A0A` · `#6B4E12` · `#F5C35B` | Dato retrasado |
| `lm-alert` · `-soft` · `-dot` | `#B42318` · `#FDECEA` · `#D92D20` | `#F87171` · `#3B1414` · `#F87171` | Sin datos, error |
| `lm-inverse` / `lm-on-inverse` | `#141A2A` / `#FFFFFF` | `#ECEFF5` / `#141A2A` | Avisos (toast), burbuja de hora |

Reglas:

- **El acento índigo se eligió porque no existe en la escala de dBZ.** No se usa para decorar: solo selección, enlaces, progreso y foco. La acción principal usa tinta (`lm-primary`), no el acento.
- **La paleta del radar no es parte del tema.** Vive en `shared/products/` (paletas por producto) y es idéntica en claro y en oscuro. Los mockups usan colores aproximados; la leyenda real sale siempre de la paleta del producto.
- Los estados de los datos (en vivo / retrasado / sin datos) llevan siempre texto además del color.

## Tipografía

Inter variable, autoalojada (`@fontsource-variable/inter`, sin petición a Google). Horas y valores siempre con `tabular-nums`.

| Utilidad | Tamaño / interlínea | Uso |
|---|---|---|
| `text-lm-caption` | 11/14 · 500 | Etiquetas de leyenda y eje; encabezados de sección en mayúsculas con +0.6 px de tracking |
| `text-lm-label` | 12/16 · 500 | Metadatos, chips pequeños |
| `text-lm-body-sm` | 13/18 | Texto secundario, estados |
| `text-lm-body` | 15/20 | Controles y listas en móvil |
| `text-lm-title` | 20/26 · 700 | Título de hoja o panel |
| `text-lm-time` | 22/26 · 700 | Hora del barrido |

Los tamaños de Tailwind de siempre (`text-xs`, `text-sm`…) siguen existiendo para el código que aún no se ha migrado.

## Forma

| Utilidad | Valor | Uso |
|---|---|---|
| `rounded-lm-sm` | 8 px | Elementos internos (código de radar, chips de lista) |
| `rounded-lm-md` | 12 px | Campos, tarjetas de datos |
| `rounded-lm-lg` | 14 px | Botones de acción, avisos |
| `rounded-lm-xl` | 16 px | Controles flotantes sobre el mapa |
| `rounded-lm-panel` | 18 px | Paneles de escritorio |
| `rounded-t-lm-sheet` | 22 px | Hojas inferiores en móvil |
| `shadow-lm-float` | — | Todo lo que flota sobre el mapa |
| `shadow-lm-sheet` | — | Hojas inferiores |
| `min-h-lm-touch` / `min-w-lm-touch` | 44 px | Cualquier control táctil |

## Tema claro y oscuro

- Preferencia: **Automático** (sigue al sistema, por defecto), **Claro** u **Oscuro**. Se guarda en `localStorage` con la clave `lamula:theme`, aparte de `lamula:prefs`: la lee un script en `<head>` antes de hidratar para que no haya parpadeo, y ese script no puede usar la validación versionada de las prefs.
- El mapa base es una preferencia independiente. Si no hay prefs guardadas, el valor por defecto es `osm` en claro y `carto-dark` en oscuro. Una elección explícita del usuario siempre gana.
- La barra del navegador (`theme-color`) usa el color de superficie de cada tema.

## Logo

![Símbolo](assets/lamula-mark.svg#only-light){ width="96" }
![Símbolo](assets/lamula-mark-dark.svg#only-dark){ width="96" }

**La herradura de la Loma de la Mula.** El radar MRL-5M de Camagüey se instaló en 1988 en la Loma de la Mula, después de que la brigada de Dositeo la desbrozara a machete (*[La conquista de la Mula](https://meteoradares.wordpress.com/2022/04/03/la-conquista-de-la-mula/)*). La herradura de 290° es la mula y también el anillo de alcance del radar; dentro, una nube con lluvia: lo que el radar ve.

- **Archivos:** `logo.svg` (símbolo a color), `assets/brand/favicon.svg` (sigue el tema de la pestaña), `assets/brand/app-icon.svg` (fondo tinta, para PWA e iOS), `assets/brand/lockup.svg` y `lockup-dark.svg` (símbolo + «LAMULA» + «WEBVIEWER», letras convertidas a trazados).
- **En la app:** `<AppLogo>` (símbolo; `tone="brand"` sigue el tema, `tone="mono"` usa `currentColor`) y `<AppLockup>` (logotipo completo).
- **Tamaño mínimo:** símbolo 16 px; logotipo 24 px de alto.
- **Espacio libre:** un cuarto de la altura del símbolo alrededor.
- **No:** recolorear la nube con colores de la escala de dBZ, rotar la herradura (abierta siempre hacia abajo), poner el símbolo a color sobre fotos o sobre el mapa (ahí, `tone="mono"`), o añadir sombras o degradados.
- Los clavos son **recortes reales** (no círculos blancos): sobre cualquier fondo se ve el fondo.

## Patrones en móvil

<div class="grid" markdown>

![Mapa en vivo](assets/rediseno/movil-claro-1-mapa-en-vivo.jpg){ width="195" }
![Reproduciendo](assets/rediseno/movil-claro-2-reproduciendo.jpg){ width="195" }
![Cambiar radar](assets/rediseno/movil-claro-3-cambiar-radar.jpg){ width="195" }
![Capas](assets/rediseno/movil-claro-4-capas.jpg){ width="195" }
![Tocar el mapa](assets/rediseno/movil-claro-5-tocar-el-mapa.jpg){ width="195" }
![Mapa en vivo, oscuro](assets/rediseno/movil-oscuro-1-mapa-en-vivo.jpg){ width="195" }

</div>

**Disposición:** arriba, el selector de radar (una sola pastilla: código, sitio y producto) y el botón de capas; debajo, el estado de frescura. A la derecha, una columna de botones redondos de 44 px: mi ubicación, compartir y «más». Abajo, una hoja fija con reproducir, hora, barra de tiempo y leyenda. Un único punto de entrada por tarea: no hay dos botones de menú.

**Primera carga:** se abre el último radar visto (`lamula:prefs`). Si no hay ninguno, el más cercano al visitante, sin pedir permiso de ubicación (cabeceras de geolocalización de Cloudflare); si tampoco se sabe, el primero del catálogo. Cuando se elige por cercanía aparece un aviso de unos segundos («Radar más cercano a tu ubicación · Cambiar»). Nunca se muestra un selector al entrar.

**Barra de tiempo:** pista de 4 px sin marcas; tramo recorrido en `lm-accent`, resto en `lm-border`. Tirador redondo de 24 px (`lm-surface` con borde y sombra, punto de acento dentro). Mientras se reproduce o se arrastra, una burbuja `lm-inverse` con la hora sigue al tirador. Etiquetas solo en los extremos: hora de inicio y «Ahora» (o la hora del último barrido si el dato está retrasado). Si la vista no está en el último barrido, aparece «Ir a ahora». Al tocar, el objetivo de la pista mide 44 px de alto aunque la línea mida 4.

**Frescura:** pastilla verde «En vivo · hace N min» si el último barrido tiene ≤ 30 min (umbral de `FreshnessBadge`); aviso ámbar «Datos retrasados. El último barrido es de hace N h» si no. El seguimiento automático de nuevos barridos (`liveRefresh`) es otra cosa y no se rotula como «en vivo».

**Hojas:** capas y cambiar radar se abren como hoja inferior. Capas a media altura, para seguir viendo el mapa; cambiar radar casi a pantalla completa, con buscador. Se cierran con el botón ✕, deslizando hacia abajo o con Escape.

**Tocar el mapa:** en táctil no hay cursor, así que un toque fuera de una celda abre una tarjeta con el valor, su significado en palabras («Lluvia moderada a fuerte»), coordenadas, distancia al radar y acciones. Un toque sobre el marcador de una celda la sigue seleccionando, como hasta ahora.

## Patrones en escritorio

![Escritorio](assets/rediseno/escritorio-1-mapa-en-vivo.jpg)

![Escritorio con capas](assets/rediseno/escritorio-2-capas-abiertas.jpg)

Misma estructura que en móvil. **Izquierda:** qué estás viendo (marca, estado, radar, valor bajo el cursor y, abajo, la leyenda). **Abajo:** la barra de tiempo, que al pasar el ratón muestra la hora de ese barrido. **Arriba a la derecha:** compartir, exportar, anotar, cambiar tema, más y Capas. **Abajo a la derecha:** zoom y ubicación. El panel de capas es lateral, no tapa el radar y ahí sí caben Celdas, Tendencia, VWP y el suavizado. Atajos: `/` abre el buscador de radares, Espacio reproduce, `←` `→` pasan de un barrido a otro.

## Accesibilidad

- Todos los pares texto/fondo de los tokens superan 4.5:1 en los dos temas (la tabla se genera junto a los tokens).
- El anillo de foco (D54) es ahora `lm-accent` con un halo del color de superficie, así que se ve sobre cualquier zona del mapa.
- Botones de solo icono con `aria-label`; las hojas son `<dialog>` nativos con `showModal()`, como el resto de modales del repo.
- El addon *Accessibility* de Storybook está en modo `error`: una historia con violaciones falla.

## Cómo añadir o migrar un componente

1. Solo tokens `lm-*`: nada de `slate-*`, `teal-*` ni hex sueltos en plantillas (los colores del radar vienen de `shared/products/`). **`pnpm check:tokens` lo vigila en CI**: escanea `components/` y `pages/`, admite `tokens-ignore` por línea y lleva una lista blanca de ficheros, cada uno con el motivo escrito. Si un color de verdad no es de interfaz, entra ahí; si no, es un token que falta.
2. Una historia por estado relevante (`components/X.stories.ts`), revisada en claro y en oscuro y sin violaciones de accesibilidad.
3. Textos por i18n (es + en), como siempre (`pnpm check:i18n`).
4. Si cambia la geometría de algo que entra en el export (leyenda, cinta), revisar `utils/export/` con `pnpm shot:export`.
