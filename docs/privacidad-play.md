# Google Play: privacidad

Borrador para rellenar la ficha de Google Play. Sale de lo que el código guarda hoy, no de una
plantilla. **Necesita revisión legal antes de enviarse.**

Política pública: `https://webviewer.ladetec.com/privacy` (español) y `/en/privacy` (inglés). El
texto vive en `i18n/locales/{es,en}/privacy.json`.

## Data Safety: respuestas propuestas

| Pregunta | Respuesta |
|---|---|
| ¿La app recopila o comparte datos? | Sí, recopila |
| ¿Van cifrados en tránsito? | Sí, HTTPS |
| ¿Se puede pedir que se borren? | Sí: desactivar los avisos borra al momento; el resto, por contacto |
| ¿Se venden o usan para publicidad? | No |

| Tipo de dato | Qué es | ¿Obligatorio? | Finalidad |
|---|---|---|---|
| Ubicación precisa | El punto de una regla, redondeado a unos 100 m | Opcional | Funcionalidad |
| Ubicación aproximada | La de la conexión en la primera visita. No se guarda | Procesado efímero | Funcionalidad |
| Identificadores del dispositivo | Dirección de envío de los avisos | Opcional | Funcionalidad |
| Nombre, correo | Solo si se escriben al opinar | Opcional | Comunicación, funcionalidad |
| Otros datos aportados por el usuario | Mensaje y valoración de la opinión | Opcional | Comunicación |
| Diagnóstico | Página, navegador e IP en el registro de errores, si está activado | Automático | Diagnóstico |

Google define como **precisa** una ubicación con un área menor de 3 km². Redondear a 100 m sigue
siendo precisa: no hay que declararla como aproximada.

«Compartir» excluye en general a los proveedores que tratan datos por cuenta nuestra. Que
Cloudflare, CARTO y NOAA entren en esa excepción es una **pregunta para la revisión legal**: los dos
últimos reciben la IP al servir las imágenes del mapa.

## Lo que falta y no puede hacer el código

1. Revisión legal del texto, del nombre legal del responsable (ahora «Ladetec») y de la edad mínima.
2. Un correo de contacto en `NUXT_PUBLIC_CONTACT_EMAIL`. Sin él, la página remite al formulario de
   opinión, y Google Play pide un medio de contacto.
3. Decidir cuánto tiempo se guardan las opiniones. Hoy no caducan y la política lo dice.
4. Rellenar *Data Safety* y la URL de la política en la consola.

## Cuándo hay que actualizarla

Al añadir una columna con datos de usuarios a `viewer.*`, un servicio externo nuevo o un cambio de
retención: política (los dos idiomas y su fecha), este documento y la ficha de Play.
