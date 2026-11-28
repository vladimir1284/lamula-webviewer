# 21 KB para dibujar la costa: capas de referencia geográfica sin pagar por ellas

Un visor de radar sobre un mapa base ya trae costa y fronteras horneadas. Entonces, ¿para qué añadir capas vectoriales de costa, fronteras y ríos? Por dos casos concretos: cuando el usuario apaga el mapa base ("solo dato", radar sobre negro) no queda ninguna referencia geográfica, y cuando el satélite GOES se pone con opacidad alta tapa el mapa base y la costa desaparece con él.

El ticket decía "prioridad baja, abrir solo si se confirma alguno de los dos casos". Los dos existen en el producto hoy, así que lo hicimos, pero con un presupuesto: no puede costarle nada a quien no las use.

## Datos

Natural Earth 1:50m (dominio público): costa, fronteras terrestres y ríos principales. El fichero completo de costa pesa 1,6 MB. Un script (`scripts/make-geo.mjs`) lo recorta a la caja de los sitios del visor más 6° de margen, parte las líneas que salen de la caja, redondea a 2 decimales (~1 km, invisible a esta escala) y deja la geometría sin propiedades.

Resultado, medido y fijado con un test:

| capa | gzip |
|---|---|
| costa | 12 KB |
| fronteras | 2 KB |
| ríos | 7 KB |
| **total** | **21 KB** (umbral: 500 KB) |

## Carga

Una `VectorLayer` por tipo. OpenLayers solo consulta la URL de una fuente cuando su capa es visible, así que **no se descarga nada hasta encender el interruptor**: el primer render del radar no espera por ellas y quien no las activa no paga ni un byte. Sin lógica de carga diferida propia: es el comportamiento por defecto, usado a propósito.

## Detalles que importaron

- **Color según el tema del mapa** (el de los otros dos artículos): costa y fronteras con la línea del tema, ríos con la línea tenue; fronteras discontinuas para distinguirlas de la costa.
- **zIndex 17**: sobre raster, viento y retícula; bajo los nombres del mapa base y los fenómenos. Nada que importe queda tapado.
- **Atribución**: aunque el dominio público no la exige, citamos "Natural Earth" en la franja de la exportación PNG/GIF cuando alguna de las tres capas está activa.
- **Un test de presupuesto**: si alguien regenera los datos y el peso se dispara, falla el CI.

## Lo que aprendimos

- Antes de añadir una capa "porque la otra app la tiene", pregunta qué caso de uso la justifica; aquí había dos reales.
- Recortar datos públicos a tu zona es casi gratis y convierte 1,6 MB en 12 KB.
- Lo más barato de cargar es lo que no se carga.

Pendiente: revisar a ojo el aspecto sobre mapa apagado y satélite (en esta sesión no pudimos abrir un navegador) y un golden con `base=off`.

#openlayers #gis #rendimiento #naturalearth #nuxt
