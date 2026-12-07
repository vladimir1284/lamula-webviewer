# El bloqueador que no existía: animar el mosaico multi-radar

Durante meses, la vista de mosaico multi-radar de nuestro visor NEXRAD no animaba. La razón estaba escrita en nuestro propio registro de decisiones: el pool de capas WebGL asumía una sola proyección para toda la ventana de frames, y la geometría de un mosaico cambia por fila — cada vez que se suma un radar al dominio, la malla se recalcula. Animar una ventana que cruzara ese recálculo habría pintado los frames viejos desplazados.

La solución que habíamos planificado era defensiva: detectar si la proyección se mantenía estable dentro de la ventana y, si no, desactivar la animación con un aviso.

Al sentarnos a implementarla, resultó que la restricción no existía. No era una limitación de OpenLayers: cada capa reproyecta por su cuenta. Era una línea en el constructor de nuestro pool, que guardaba un único código de proyección y lo aplicaba a las N fuentes GeoTIFF.

## El cambio

`projCode` pasa a aceptar también una función del frame:

| vista | qué pasa |
|---|---|
| un solo radar | un código fijo, `AEQD:<sitio>` — la malla no cambia dentro de una serie |
| mosaico | `f => registerDomainProjection(f.proj4)` — la geometría es por fila |

Frames con geometrías distintas conviven en la misma ventana sin mezclarse. Cero ramas de degradación que mantener después.

El resto fue portar lo que ya funcionaba en la otra vista: el modo dual del mapa (raster estático o pool de frames), el filtro por origen del `moveend` (sin él, el propio render de OpenLayers emite un evento que la máquina de estados lee como un gesto del usuario y pausa el play recién arrancado) y la máquina de animación en la página.

## La máquina de estados no se tocó

Durante la reproducción la URL no se modifica — contrato del proyecto desde hace rebanadas. Eso significa que el evento de ruta no llega, y las regiones de celdas, viento y rayos se congelan solas. Al pausar, la selección del instante visible las despierta por la vía normal. La otra vista necesita un temporizador para resincronizar sus overlays porque viven en otra máquina que no se entera de la ruta; aquí no hizo falta ni una línea.

## Qué sí sigue al frame

La máscara de cobertura — qué radares compusieron cada instante — y la hora del satélite. El dato de cobertura ya viaja dentro de la propia fila del frame: no cuesta una sola petición, y congelarlo habría mentido sobre lo que el usuario está viendo. La regla no es "los overlays se congelan" sino "lo que cuesta red se congela".

## Pruebas: cuatro GeoTIFF de 11 KB

El compuesto no tenía ni un fichero en nuestros fixtures, así que ninguna prueba end-to-end había verificado jamás un píxel de esa vista. Un generador escribe un TIFF por instante con la geometría de su propia fila (Byte, deflate, ~11 KB; 45 KB en total) y el núcleo de reflectividad desplazándose entre uno y otro, así que el avance de frames se comprueba de verdad. Al último se le pone a propósito la malla recalculada: el caso que dábamos por no verificable ahora corre en cada commit.

Verificado además en navegador: la máscara de cobertura pasa de 856 619 a 887 622 píxeles al entrar en el instante parcial, donde solo uno de los dos radares aportó.

## Lo que aprendimos

- Un bloqueador documentado hace meses merece una segunda mirada antes de construirle la mitigación alrededor. Lo que escribimos entonces era honesto y correcto para el código de entonces, pero "el pool asume una única proyección" describía una decisión nuestra, no una ley de la física. La mitigación habría sido más código que la solución.
- La frontera correcta no siempre es la obvia. "Congelar todos los overlays" sonaba consistente; "congelar lo que cuesta red" es lo que el usuario necesita.
- Un fixture sintético de 11 KB puede cerrar un hueco de pruebas que llevaba meses abierto.

Pendiente: medir el presupuesto de frames del mosaico contra datos vivos, que es la puerta real de esta fase.

#openlayers #webgl #typescript #xstate #meteorologia #radar
