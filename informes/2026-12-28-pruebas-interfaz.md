# Informe de pruebas de la interfaz — noche del 27 al 28 de diciembre de 2026

Rama local `fix/idioma-tema-nocturno`, sobre `main`. Sin commit ni despliegue todavía.

## Resultado

| Comprobación | Resultado |
| --- | --- |
| Typecheck, lint, i18n, tokens | en verde |
| Tests unitarios | 992 de 992 |
| Tests e2e (navegador real, build de producción, datos grabados) | 162 de 162 |
| Barrido visual | 6 tamaños de 320 a 1280 px, 8 pantallas cada uno, sin controles tapados ni fuera de pantalla salvo lo listado en «Pendiente» |

El barrido alternó idioma y tema entre tamaños; no cubrió todas las combinaciones.

## Lo que pediste

1. **Entrada de idioma** en los dos menús «Más», escrita en el idioma de destino («English» / «Español»). Conserva radar, volumen y capas.
2. **El idioma se perdía al cambiar de observación.** La navegación interna olvidaba el prefijo `/en`. Bastaba con cargar `/en/AMX/153`. Corregido en radar, mosaico y enlaces entre vistas.
3. **Tema desincronizado.** Reproduje dos desajustes:
   - Al entrar en oscuro, la app guardaba el mapa oscuro como si lo hubieras elegido. Al pasar a claro, el mapa seguía oscuro, también al reabrir. Ahora sigue al tema, salvo que elijas un mapa a mano.
   - La barra del navegador seguía el tema del sistema, no el elegido.

   El icono del botón y el selector de Preferencias coincidieron con el tema en todas las secuencias que probé.

## Lo que apareció al probar, ya corregido

- **Grave: los avisos push abrían un 404.** El enlace usaba `N0B` y la ruta exige `153`. Ahora además respeta el idioma del dispositivo.
- **Tablet (768 a ~1100 px):** la barra de tiempo se salía de la pantalla; velocidad y plegar quedaban inalcanzables o fuera de la barra.
- **Móvil girado:** la hoja de Capas se abría sin contenido visible.
- **Móvil de 320 px:** la hora quedaba tapada. El botón de velocidad se oculta ahí; el de ventana abre el mismo menú.
- **Móvil:** la fecha salía cortada y la atribución de OpenStreetMap, obligatoria por licencia, quedaba tapada.
- **Imagen exportada desde móvil:** el título se pisaba con la leyenda.
- **Inglés:** la leyenda y la imagen exportada mostraban el producto en español.
- **Accesibilidad:** el menú «Más» se cerraba al tabular; las casillas de trayectoria no tenían nombre.
- **Carga:** desajuste entre servidor y navegador en cada visita, por dos botones de exportar.

## Cambios que se notarán

- Quien tenga el navegador en inglés y entre por `/` verá la app en inglés. Ya estaba configurado así, pero el fallo del idioma lo devolvía al español.
- Quien hubiera elegido a mano OSM u Oscuro en contra de su tema tendrá que elegirlo una vez más: lo guardado no distingue esa elección del valor automático.

## Pendiente

- No probado: teléfono físico, la app Android, Safari ni datos de producción. El envío real de un push tampoco; el enlace sí, contra la ruta real en un test.
- El botón ✕ de varios diálogos mide 29×32 px en móvil y las opciones de día 24 px de alto; cómodo sería 44.
- En tablet, con el panel de Datos abierto, los botones de zoom quedan fuera de la pantalla.
- En el mosaico, el mapa base elegido no se guarda entre visitas (ya era así).
