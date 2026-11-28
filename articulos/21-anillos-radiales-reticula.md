# Leer distancias y rumbos en un mapa de radar: anillos, radiales y retícula

Los meteorólogos que usan un radar leen dos cosas constantemente: **a qué distancia** está una tormenta y **en qué rumbo**. Nuestra otra aplicación de radar ya traía anillos de rango, radiales de azimut y una retícula lat/lon. El visor web no: había que estimar a ojo sobre el mapa. Este es el resumen de cómo los añadimos y de las decisiones que importaron.

## Tres capas, geometría pura

- **Anillos** cada 25/50/100 (nm o km según las unidades del usuario), hasta el alcance del producto, con la distancia escrita en el extremo norte.
- **Radiales** cada 15/30/45/90°, discontinuos y más tenues que los anillos, con el azimut en la punta.
- **Retícula** cada 0,5/1/2/5°, con la etiqueta en el borde del recuadro.

Toda la matemática vive en un módulo sin OpenLayers (`reference-geometry.ts`): recibe latitud, longitud, alcance y paso, y devuelve radios, azimuts y líneas con su etiqueta. La capa de OpenLayers solo proyecta. Eso permitió tests de unidad de lo que de verdad puede salir mal: cuántos anillos caben en 460 km, que el anillo que coincide con el alcance se incluya, que 0° esté y 360° no, que `-0` no aparezca como etiqueta.

## Decisiones

1. **Anillos geodésicos, no círculos en Mercator.** Un círculo plano en EPSG:3857 se deforma con la latitud y a más de 200 km el error se nota. Usamos el círculo sobre la esfera, igual que la máscara de cobertura que ya teníamos.
2. **Millas náuticas para el sistema imperial.** El resto del visor ya habla de nudos y kft; nm es lo coherente. Queda anotado para confirmar con el experto.
3. **On/off en la URL, espaciados en una preferencia local.** Activar una capa es parte de "lo que estoy mirando" y se comparte (`?layers=rings,grid`). El espaciado es gusto personal. Lo guardamos en su propia clave de `localStorage` en vez de ampliar el esquema de preferencias general: subir esa versión implicaba migración y tocar una máquina de estados que no consume el dato.
4. **Color del tema del mapa (ver el artículo anterior).** Las líneas y etiquetas toman el color del tema claro/oscuro, así que se leen igual sobre OSM, CARTO oscuro o el satélite.
5. **La geometría no se recalcula por frame.** Depende del sitio y del alcance, no del volumen mostrado. Durante la animación no cuesta nada.

## Lo que aprendimos

- **Separar la matemática del render paga enseguida**: se probó todo sin canvas ni navegador.
- **"Dónde vive el estado" es la decisión más barata de equivocar.** URL para lo compartible, preferencia local para lo personal, máquina de estados solo para lo que la máquina necesita saber.
- Un detalle de OpenLayers: el declutter descarta etiquetas por solape, lo que en una capa de referencia es lo deseable; las líneas nunca se descartan.

Pendiente: golden/e2e con los tres overlays sobre mapa base apagado y confirmar la unidad imperial con el experto.

#openlayers #nuxt #meteorologia #radar #gis
