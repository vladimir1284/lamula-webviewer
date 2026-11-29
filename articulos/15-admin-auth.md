# Una sola clave para dos trabajos: lo que encontramos en el login de nuestro panel admin

Al cablear las variables de entorno de un servicio nuevo en un Docker Swarm, nos topamos con algo que ningún test había señalado: el panel de administración de nuestro visor de radar usaba **el mismo secreto como contraseña y como clave de firma de la sesión**.

## Qué estaba mal

1. **Un secreto, dos funciones.** La contraseña que se teclea en el formulario era también la clave HMAC con la que se firmaba la cookie de sesión. Quien se enterase de la contraseña no necesitaba ni siquiera iniciar sesión: podía fabricar una cookie válida. Y rotar una obligaba a rotar la otra, cerrando todas las sesiones.
2. **La sesión no caducaba en el servidor.** La cookie llevaba una marca de tiempo en el payload, pero nadie la leía. El `maxAge` de 7 días era solo una sugerencia al navegador: una cookie copiada de un log o de un perfil respaldado valía para siempre.
3. **Una fuga sutil por tiempo de respuesta.** La comparación hacía `longitudA === longitudB && timingSafeEqual(...)`. El cortocircuito de la longitud delata, por tiempo, cuántos caracteres tiene la contraseña, justo lo que `timingSafeEqual` existe para evitar.

## Cómo lo arreglamos

- Dos claves independientes en la configuración: `NUXT_ADMIN_PASSWORD` y `NUXT_ADMIN_SESSION_SECRET`, cada una con su propio secreto de Swarm. El antiguo `NUXT_ADMIN_TOKEN` queda como respaldo temporal para no romper despliegues que aún no migraron.
- La verificación de sesión ahora lee el timestamp y rechaza lo vencido (más de 7 días) y lo "del futuro" (reloj desajustado). La firma también se compara en tiempo constante.
- La contraseña se compara tras pasar ambos lados por SHA-256: siempre 32 bytes, sin filtrar longitud.
- Toda la lógica salió a un módulo puro de ~70 líneas con 9 tests deterministas (el reloj se inyecta, así que la caducidad se prueba sin esperar).

## Lo que aprendimos

- **El fallo no estaba en el algoritmo, estaba en la configuración.** HMAC y `timingSafeEqual` estaban bien usados; lo que falló fue reutilizar un valor para dos propósitos. Las preguntas de "¿para qué más sirve este secreto?" valen tanto como las de criptografía.
- **Un dato firmado que nadie valida es decoración.** Si el token lleva una fecha, algún código tiene que leerla.
- **Hay decisiones de producto escondidas en un arreglo de seguridad.** Seguimos con contraseña compartida porque el panel es de una sola persona; si lo usa un equipo, la respuesta correcta son usuarios reales (y el esquema ya tiene un campo `author` esperando). No lo resolvimos por adelantado: lo dejamos documentado.

Pendiente: guardar la contraseña hasheada (scrypt/argon2) en vez de en claro en el secreto de Swarm.

#seguridad #nuxt #docker #devsecops #desarrollo
