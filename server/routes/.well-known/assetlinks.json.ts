// GET /.well-known/assetlinks.json — Digital Asset Links. Es lo que hace que
// Android verifique la TWA: sin esto la app abre una Custom Tab con barra de
// Chrome en vez de pantalla completa, y los deep links de las notificaciones
// se van al navegador en lugar de a la app.
//
// Dinámico y no un fichero de public/ porque la huella del certificado de
// firma es un secreto de despliegue, no del repo: Play App Signing la rota y
// hornearla en build obligaría a reconstruir la imagen para actualizarla.
//
// NUXT_ANDROID_PACKAGE=com.ladetec.lamula
// NUXT_ANDROID_FINGERPRINTS=AA:BB:…,CC:DD:…   (SHA-256, separadas por comas;
//   hacen falta DOS: la de subida y la de Play App Signing)
export default defineEventHandler((event) => {
  const config = useRuntimeConfig(event)
  const pkg = config.androidPackage?.trim()
  const fingerprints = (config.androidFingerprints ?? '')
    .split(',')
    .map(f => f.trim())
    .filter(Boolean)

  setResponseHeader(event, 'Content-Type', 'application/json; charset=utf-8')

  if (!pkg || fingerprints.length === 0) {
    // Lista vacía, no 404: un 404 aquí es indistinguible de «el dominio no
    // sirve asset links», mientras que `[]` dice «sirvo esto, no autorizo a
    // nadie todavía» — y es lo que Android espera leer sin romperse.
    setResponseHeader(event, 'Cache-Control', 'public, max-age=60')
    return []
  }

  setResponseHeader(event, 'Cache-Control', 'public, max-age=3600')
  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: pkg,
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ]
})
