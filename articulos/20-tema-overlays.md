# Un mapa claro, un mapa oscuro y un halo blanco que desaparece: temas para overlays en un visor de radar

Nuestro visor de radar meteorológico dibuja celdas de tormenta, anillos de cobertura, anotaciones y partículas de viento sobre un mapa base. Los colores de cada capa estaban escritos a mano dentro de su módulo, pensados para fondo oscuro. Funcionaba, hasta que alguien eligió CARTO Positron: el halo blanco de la celda seleccionada se fundía con el fondo.

## El problema real

No era un color mal elegido. Era que **el color de un overlay depende de lo que hay debajo**, y eso lo decidía cada capa por su cuenta: seis módulos con literales como `#0f172a` o `rgba(15, 23, 42, 0.55)`.

## Lo que hicimos

1. **Tono por mapa base.** Cada mapa del catálogo declara si es claro u oscuro. "Sin mapa" cuenta como oscuro (radar sobre negro).
2. **Un objeto de tema** (`OverlayTheme`) con dos variantes, en un módulo puro sin dependencias de OpenLayers ni Vue: contornos, halos, relleno de la celda seleccionada, máscara, partículas de viento.
3. **Las fábricas de estilo reciben el tema** por parámetro. Las cachés de estilos se indexan por tono, para que dos temas no se pisen.
4. **Los colores semánticos no cambian**: mesociclón ámbar, severo rojo, el color que el usuario elige en una anotación, el color por radar en el mosaico. Un tema que cambiara el significado de un color sería peor que ningún tema.
5. **El satélite fuerza fondo oscuro.** Con la imagen GOES encima, el mapa base casi no se ve, así que el tono efectivo es oscuro aunque el base sea claro. Es una regla de una línea, pero salió de preguntarse "¿qué hay realmente debajo?".

El cambio de tema repinta las capas con `layer.changed()`: no se reconstruyen fuentes ni se recarga nada.

## Lo que aprendimos

- **Los literales de color son una deuda silenciosa.** Cada uno es una decisión de contraste tomada sin saber el fondo. Un criterio de aceptación útil fue un simple `grep` que debe volver vacío fuera del módulo de tema.
- **Probar lo semántico y lo temático por separado.** Los tests comprueban que el halo cambia con el tema y que el color elegido por el usuario o el ámbar del meso no.
- **Los valores por defecto preservan el comportamiento.** Cada función acepta un tema opcional con el valor anterior, así que ningún llamador existente cambió.

Pendiente: baselines visuales sobre positron y dark (los goldens están desactivados mientras el layout se estabiliza).

#openlayers #vue #nuxt #ux #accesibilidad #meteorologia
