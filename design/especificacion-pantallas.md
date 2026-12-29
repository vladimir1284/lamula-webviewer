# Especificación por pantalla

Acompaña a los mockups de `design/mockups/`. Los textos, horas, distancias y estados de los mockups son de ejemplo. Los nombres de ciudad no existen en el contrato (D59). La categoría «Lluvia moderada a fuerte» del mockup 5 es ilustrativa: la real sale de la tabla del brief. Los colores del radar en los mockups son aproximados: los reales salen de `shared/products/`.

Notación: los colores son tokens (`lm-surface` = `bg-lm-surface` / `text-lm-…`). «Flotante» = `bg-lm-surface border border-lm-border shadow-lm-float`.

---

## Móvil 1 · Mapa en vivo (primera carga)

`design/mockups/movil-claro/1-mapa-en-vivo.png` · oscuro: `movil-oscuro/1-…`

| Zona | Elementos | Notas |
|---|---|---|
| Arriba, fila 1 (top 52 px, laterales 12 px, separación 8 px) | **Pastilla de radar** (flotante, alto 56, `rounded-lm-xl`): cuadro de 36 px `lm-accent-soft` con el icono del radar en `lm-accent`; `SITE · nombre` en `text-lm-body` semibold; producto en `text-lm-body-sm lm-text-muted`; chevron. **Botón de capas** 56×56 flotante. | La pastilla es un `<button>` que abre *Cambiar radar*. El botón de capas lleva `aria-label`. |
| Arriba, fila 2 (top 118 px) | **`LmStatusPill`**: punto `lm-live-dot` con halo `lm-live-soft`, «En vivo» en `lm-live` semibold, «· hace 2 min» en `lm-text-muted`. | Si el último barrido tiene > 30 min: aviso de móvil 5. |
| Derecha (top 118 px) | Columna de `LmIconButton` redondos de 44: mi ubicación, compartir, más (⋯). | «Más» abre un menú con Unidades y hora, Anotar, Exportar, Datos (Celdas/Tendencia/VWP), Opinión y Tema. |
| Encima de la hoja | **Aviso de cercanía** (`lm-inverse`, `rounded-lm-lg`): icono de ubicación en `lm-accent` claro, «Radar más cercano a tu ubicación», botón «Cambiar». | Solo cuando se eligió por cercanía; dura 4 s; `role="status"`. |
| Hoja inferior fija | Asa; fila: reproducir (48, `lm-primary`), hora `text-lm-time` + «AST» `lm-text-muted`, debajo «12 dic · último barrido»; chips «50 min» y «1×» (`lm-surface-muted`, alto 36). Barra de tiempo. Leyenda: barra de 6 px con la paleta del producto y palabras «Ligera · Moderada · Fuerte · Granizo · dBZ». | Las palabras de la leyenda solo en reflectividad. |
| Atribución | «© OpenStreetMap · CARTO · NWS», `text-[10px] lm-text-muted`, encima de la hoja a la derecha. | |

## Móvil 2 · Reproduciendo

`…/2-reproduciendo.png`

Igual que el 1, salvo:
- La pastilla de estado pasa a «● Animación · 12 barridos» (punto y texto en `lm-accent`).
- Reproducir pasa a pausar.
- La hora es la del fotograma visible; debajo, «hace 26 min».
- **Barra de tiempo:** tramo recorrido en `lm-accent` hasta el tirador; resto en `lm-border`. Burbuja `lm-inverse` de 52×24 px con la hora, centrada sobre el tirador, a 6 px por encima. A la derecha, chip `lm-live-soft` «● Ir a ahora». La fila de la barra tiene 22 px más de margen superior para que la burbuja no pise la fila de la hora.
- Sin aviso de cercanía.

## Móvil 3 · Cambiar radar

`…/3-cambiar-radar.png`

`LmSheet` casi completa (top 56 px) sobre un velo `--lm-scrim`.
- Cabecera: título «Cambiar radar» (`text-lm-title`, `<h1>` del diálogo) y botón ✕ de 44 px (`lm-surface-muted`).
- Buscador: `<input type="search">` de 48 px, `lm-surface-muted`, borde `lm-border`, icono de lupa; placeholder «Código o ciudad (ej. HGX)». Busca por `site_id` (y por nombre cuando el contrato lo traiga).
- **Recientes** (encabezado `text-lm-caption` en mayúsculas): rejilla de 2. El actual con borde de 1.5 px `lm-accent` y fondo `lm-accent-soft`, con «● Viendo ahora». Un mosaico se muestra como tarjeta con «N radares combinados».
- **Todos los radares · N** + enlace «Ver en mapa» (opcional: puede quedar para después). Filas de 56 px: código en cuadro `lm-surface-muted` de 46×30 (`rounded-lm-sm`, bold); nombre y estado (o solo código); a la derecha el estado con punto: «hace 3 min» en `lm-live`, o «Retrasado · 10 h» en `lm-late`. Separadores `lm-surface-muted`.
- La lista hace scroll dentro de la hoja; degradado de 56 px al final.

## Móvil 4 · Capas

`…/4-capas.png`

`LmSheet` a media altura (top 286 px); el mapa sigue visible y sin velo, y el botón de capas queda activo (`lm-accent` con icono `lm-on-accent`).
- Título «Capas» + ✕.
- **Mapa base:** rejilla de 4 miniaturas de 52 px de alto (`rounded-lm-md`) con el nombre debajo. La seleccionada lleva borde de 2 px `lm-accent` y el nombre en `lm-accent` semibold. Orden: OSM, Voyager, Claro (Positron), Oscuro (en tema oscuro, Oscuro primero). Cada una es un `<button aria-pressed>`.
- **Sobre el radar:** rejilla 2×2 de botones de 56 px (`rounded-lm-lg`) con icono en tinta y nombre; encendido = `lm-accent-soft` + borde `lm-accent` + ✓. Rayos, Viento, Satélite, Fenómenos (con «Mesociclones / TVS» de subtítulo). El selector de nivel de viento (`wind-level-select`, D34) aparece debajo cuando Viento está encendido.
- **Referencias:** `LmToggleChip` de 36 px: Costa, Anillos de rango, Fronteras, Ríos, Radiales, Retícula.
- **Opacidad del radar:** `<label>` + valor «80 %» + `<input type="range">` con `accent-color: lm-accent`.
- Lo que había en el menú y no está aquí (suavizado, día, unidades, anotar, exportar, datos, opinión) pasa al menú Más (móvil) o al panel de capas (escritorio).

## Móvil 5 · Tocar el mapa (con dato retrasado)

`…/5-tocar-el-mapa.png`

- **Aviso de retraso** (top 118, ancho completo entre márgenes, `rounded-lm-lg`, `lm-late-soft`, borde `lm-late-border`): icono de alerta en `lm-late-dot`, «**Datos retrasados.** El último barrido es de hace 10 h.» en `lm-late`, y un botón «Por qué» que abre una explicación breve (el radar o el pipeline no publican, con la hora del último dato). Sustituye a la pastilla «En vivo» mientras dure el retraso.
- **Marcador del punto:** anillo de 44 px con borde de 2.5 px en tinta, halo blanco y un punto central.
- **Tarjeta inferior** (sustituye a la hoja de tiempo mientras está abierta):
  - Cuadro de 52 px con el color del valor según la paleta del producto: el número en 20 px bold y la unidad debajo. El texto se elige negro o blanco según el contraste con ese color.
  - Categoría en `text-lg` bold; debajo, coordenadas y «N km al NE del radar» en `lm-text-muted`.
  - ✕ de 44 px.
  - Rejilla de 3 (`lm-surface-muted`, `rounded-lm-md`): Barrido, Elevación, Modo VCP (botón que abre `VcpInfoModal`).
  - Acciones: «▶ Animar esta zona» (primario `lm-primary`, alto 48, ocupa el resto) y «Compartir» (secundario). «Animar esta zona» centra el mapa en el punto y arranca la animación.

## Escritorio 1 · Mapa en vivo

`design/mockups/escritorio/1-mapa-en-vivo.png` (1440×900) · oscuro: `3-oscuro.png`

- **Panel izquierdo** (left/top 20 px, ancho 360 px, `rounded-lm-panel`, padding 16):
  - Fila de marca: `AppLogo` 30 px + «**LAMULA** WebViewer» (16 px) + `LmStatusPill` compacta a la derecha (que no se parta en dos líneas: `whitespace-nowrap`).
  - Botón de radar (alto 56, `lm-surface-muted`) con el atajo «/» en una tecla dibujada.
  - Separador; «Bajo el cursor»: cuadro de valor de 48 px + categoría + coordenadas; rejilla de 3 (Barrido, Elevación, Modo VCP).
- **Tarjeta de leyenda** (abajo a la izquierda, mismo ancho): título «Intensidad de precipitación» + «dBZ»; barra de 8 px; números; palabras; fila «▢ RF · ambigüedad de rango» (color `range folded` de la paleta).
- **Barra superior derecha:** grupo flotante de 44 px de alto con botones de 40×36 (compartir, exportar, anotar | tema, más) + botón «Capas» con icono y texto.
- **Zoom** (+, −, ubicación) en columna, abajo a la derecha (bottom 120).
- **Barra de tiempo** (left 400, right 20, bottom 20, `rounded-lm-panel`): reproducir de 44; hora en 20 px + fecha; pista; chips «50 min» y «1×». Al pasar el ratón: línea vertical de 2×12 px y etiqueta `lm-surface-muted` con la hora de ese punto.
- Cursor en cruz sobre el mapa, con una etiqueta `lm-inverse` «■ 38 dBZ» a su lado.

## Escritorio 2 · Capas abiertas

`…/2-capas-abiertas.png`

- Panel derecho (top 76, right 20, bottom 20, ancho 340): el contenido de *Capas* de móvil, más «Datos del barrido» (Celdas, Tendencia, VWP → `DataModal`) y la casilla «Suavizar celdas del raster» (con el radio de D33 si está activo).
- El botón «Capas» queda en estado activo (`lm-accent-soft`, borde `lm-accent`, `aria-expanded="true"`).
- La barra de tiempo y el zoom se desplazan para no quedar debajo del panel (right 380).

## Paletas

`design/mockups/paleta/*`: neutros, acento, estados y escala del radar, en claro y en oscuro. La fuente de verdad son los tokens (`design/tokens/lamula.tokens.json`), no la imagen.
