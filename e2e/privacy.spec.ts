import { expect, test } from '@playwright/test'

for (const [path, lang, title] of [['/privacy', 'es', 'Privacidad'], ['/en/privacy', 'en', 'Privacy']] as const) {
  // Google Play la visita sin ejecutar nada: tiene que venir en el HTML.
  test(`${path} se sirve completa sin JavaScript`, async ({ request }) => {
    const res = await request.get(path)
    expect(res.status()).toBe(200)
    const html = await res.text()
    expect(html).toContain(`lang="${lang}`)
    expect(html).toContain(`<h1 class="text-2xl font-bold">${title}</h1>`)
    expect(html).not.toContain('privacy.s.')
    expect(html.match(/<h2/g)).toHaveLength(8)
  })
}
