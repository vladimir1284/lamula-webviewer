<script setup lang="ts">
// Selector del plano demo (lamula-jobs, F4): token de acceso → caso preparado o radar/día/rango → estimación → lanzar.
// Todo pasa por /api/demo/*, que pone el token desde una cookie httpOnly; esta página nunca lo reenvía.
import { computed, onMounted, ref } from 'vue'
import { isoToPath } from '#shared/url/time-path'
import { loadPrefs } from '../../composables/useViewerPrefs'
import { hhmm, localDate, tzShortName, utcDaysForLocalDay } from '../../utils/demo-local-day'
import { stateKey, type DemoJob } from '../../utils/demo-jobs'

interface Caso { id: string, titulo: string, icao: string, site_id: string, desde: string, hasta: string, n_volumes: number }
interface Vol { key: string, bytes: number, time: string }

const { t } = useI18n()
// Página de servicio (token/estado de un job), nada que indexar.
useHead({ meta: [{ name: 'robots', content: 'noindex' }] })
const localePath = useLocalePath()
const token = ref('')
const entered = ref(false)
const casos = ref<Caso[]>([])
const casosUrl = useRuntimeConfig().public.casosUrl.replace(/\/$/, '')
const err = ref('')
const jobs = ref<DemoJob[] | null>(null)
const busy = ref(false)

const day = ref(new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10))
const sites = ref<string[] | null>(null)
const site = ref('')
const vols = ref<Vol[]>([])
const iFrom = ref(0)
const iTo = ref(0)

// Horas del selector en el mismo reloj que el visor (pref `clock`, por defecto local), con la zona escrita.
// El día elegido es de ese reloj: se piden los días UTC que lo tocan y se filtra por fecha local.
const clock = ref<'utc' | 'local'>('local')
onMounted(() => { clock.value = loadPrefs()?.clock ?? 'local' })
const tz = computed(() => clock.value === 'utc' ? 'UTC' : undefined)
const zone = computed(() => {
  const at = vols.value.length ? Date.parse(vols.value[0]!.time) : Date.now()
  return clock.value === 'utc' ? 'UTC' : t('job.selLocalTz', { tz: tzShortName(at) })
})
function catalogDays(): string[] {
  const todayUtc = new Date().toISOString().slice(0, 10)
  return utcDaysForLocalDay(day.value, tz.value).filter(d => d <= todayUtc)
}

const picked = computed(() => vols.value.slice(Math.min(iFrom.value, iTo.value), Math.max(iFrom.value, iTo.value) + 1))
const MIN_POR_VOLUMEN = 80 / 12 // el mismo que catalogo.py: no se inventa otra estimación
const estimate = computed(() => ({
  n: picked.value.length,
  min: Math.round(picked.value.length * MIN_POR_VOLUMEN),
  mb: Math.round(picked.value.reduce((a, v) => a + v.bytes, 0) / 1e6),
}))

function msg(e: unknown): string {
  const x = e as { statusCode?: number, statusMessage?: string }
  if (x.statusCode === 409) return t('job.selBusy')
  if (x.statusCode === 429) return t('job.selQuota')
  return t('job.selError', { msg: x.statusMessage ?? String(e) })
}

async function guard<T>(fn: () => Promise<T>): Promise<T | undefined> {
  err.value = ''
  busy.value = true
  try { return await fn() }
  catch (e) { err.value = msg(e) }
  finally { busy.value = false }
}

// Los casos preparados son públicos (D19): se listan sin token y cada uno es un enlace a la instancia de casos.
try { casos.value = await $fetch<Caso[]>('/api/demo/cases') }
catch { /* sin lista, la página sigue sirviendo para observaciones propias */ }

// Mis trabajos: la cookie de acceso dura 7 días, así que quien vuelve entra sin pegar el token otra vez.
// Un 401 solo significa «sin sesión»: se queda el formulario del token. `null` = no se pudo leer la lista, que no es
// lo mismo que no tener trabajos.
async function loadJobs() {
  try {
    jobs.value = await $fetch<DemoJob[]>('/api/demo/jobs')
    entered.value = true
  }
  catch (e) {
    // 404 = esta instancia no es la del demo
    if (![401, 404].includes((e as { statusCode?: number }).statusCode ?? 0)) err.value = msg(e)
  }
}
onMounted(loadJobs)

function jobRange(j: DemoJob): string {
  const from = Date.parse(j.vol_from)
  const zoneName = clock.value === 'utc' ? 'UTC' : tzShortName(from)
  return `${localDate(from, tz.value)} ${hhmm(j.vol_from, tz.value)}–${hhmm(j.vol_to, tz.value)} (${zoneName})`
}

function casoHref(c: Caso): string {
  return casosUrl + localePath(`/${c.site_id}/153/${isoToPath(c.desde.slice(0, 19))}`)
}

async function enter() {
  err.value = ''
  busy.value = true
  try {
    await $fetch('/api/demo/session', { method: 'POST', body: { token: token.value.trim() } })
    await $fetch('/api/demo/catalog/sites', { query: { day: day.value } })
    entered.value = true
    await loadJobs()
  }
  catch (e) {
    err.value = (e as { statusCode?: number }).statusCode === 401 ? t('job.selTokenBad') : msg(e)
  }
  finally { busy.value = false }
}

async function loadSites() {
  sites.value = null
  vols.value = []
  const r = await guard(() => Promise.all(catalogDays().map(d =>
    $fetch<{ sites: string[] }>('/api/demo/catalog/sites', { query: { day: d } }))))
  if (r) {
    sites.value = [...new Set(r.flatMap(x => x.sites))].sort()
    site.value = sites.value[0] ?? ''
    if (site.value) await loadVols()
  }
}

async function loadVols() {
  const r = await guard(() => Promise.all(catalogDays().map(d =>
    $fetch<{ volumes: Vol[] }>('/api/demo/catalog/volumes', { query: { site: site.value, day: d } }))))
  if (r) {
    vols.value = r.flatMap(x => x.volumes)
      .filter(v => localDate(Date.parse(v.time), tz.value) === day.value)
      .sort((a, b) => Date.parse(a.time) - Date.parse(b.time))
    iFrom.value = 0
    iTo.value = Math.min(11, vols.value.length - 1)
  }
}

async function launch(icao: string, keys: string[]) {
  const r = await guard(() => $fetch<{ result_token: string }>('/api/demo/jobs', { method: 'POST', body: { icao, source_keys: keys } }))
  if (r) await navigateTo(localePath(`/j/${r.result_token}`))
}

</script>

<template>
  <main class="mx-auto flex min-h-screen max-w-xl flex-col gap-6 p-6">
    <h1 class="text-2xl font-semibold">
      {{ t('job.selTitle') }}
    </h1>

    <section v-if="casos.length">
      <h2 class="mb-2 font-medium">
        {{ t('job.selCases') }}
      </h2>
      <ul class="flex flex-col gap-2">
        <li v-for="c in casos" :key="c.id">
          <a :href="casoHref(c)" class="block w-full rounded-lm-sm border px-3 py-2 text-left" :data-testid="`demo-case-${c.id}`">
            <span class="font-medium">{{ c.titulo }}</span>
            <span class="block text-xs opacity-70">{{ c.icao }} · {{ c.desde.slice(0, 16).replace('T', ' ') }} → {{ c.hasta.slice(0, 16).replace('T', ' ') }} UTC · {{ t('job.selCaseDetail', { n: c.n_volumes, min: Math.round(c.n_volumes * MIN_POR_VOLUMEN) }) }}</span>
          </a>
        </li>
      </ul>
    </section>

    <h2 class="font-medium">
      {{ t('job.selCustom') }}
    </h2>
    <form v-if="!entered" class="flex gap-2" @submit.prevent="enter">
      <input v-model="token" type="password" autocomplete="off" :placeholder="t('job.selToken')" :aria-label="t('job.selToken')" class="flex-1 rounded-lm-sm border px-3 py-2" data-testid="demo-token">
      <button type="submit" :disabled="busy || !token" class="rounded-lm-sm border px-4 py-2" data-testid="demo-enter">
        {{ t('job.selTokenGo') }}
      </button>
    </form>

    <details v-if="!entered" class="rounded-lm-sm border px-3 py-2" data-testid="req-details">
      <summary class="cursor-pointer font-medium">
        {{ t('job.reqTitle') }}
      </summary>
      <p class="my-3 text-sm opacity-80">
        {{ t('job.reqIntro') }}
      </p>
      <DemoRequestForm />
    </details>

    <template v-else>
      <section v-if="jobs" data-testid="demo-my-jobs">
        <h2 class="mb-2 font-medium">
          {{ t('job.myJobs') }}
        </h2>
        <p v-if="!jobs.length" class="text-sm opacity-70">
          {{ t('job.myJobsEmpty') }}
        </p>
        <ul v-else class="flex flex-col gap-2">
          <li v-for="j in jobs" :key="j.id">
            <component
              :is="j.result_token ? 'a' : 'div'"
              :href="j.result_token ? localePath(`/j/${j.result_token}`) : undefined"
              class="block w-full rounded-lm-sm border px-3 py-2 text-left"
              :class="{ 'opacity-60': !j.result_token }"
              :data-testid="`demo-job-${j.id}`"
            >
              <span class="font-medium">{{ j.icao }}</span>
              <span class="ml-2 text-xs">{{ t(stateKey(j.state)) }}</span>
              <span class="block text-xs opacity-70">{{ jobRange(j) }} · {{ t('job.myJobVolumes', { n: j.n_volumes }) }}</span>
            </component>
          </li>
        </ul>
      </section>

      <section class="flex flex-col gap-3">
        <div class="flex items-end gap-2">
          <label class="flex flex-col text-sm">{{ t('job.selDay', { zone }) }}
            <input v-model="day" type="date" class="rounded-lm-sm border px-2 py-1" data-testid="demo-day">
          </label>
          <button type="button" :disabled="busy || !day" class="rounded-lm-sm border px-3 py-1" data-testid="demo-load" @click="loadSites">
            {{ t('job.selLoad') }}
          </button>
        </div>
        <p v-if="sites && !sites.length">
          {{ t('job.selNoSites') }}
        </p>
        <template v-if="sites?.length">
          <label class="flex flex-col text-sm">{{ t('job.selSite') }}
            <select v-model="site" class="rounded-lm-sm border px-2 py-1" data-testid="demo-site" @change="loadVols">
              <option v-for="s in sites" :key="s" :value="s">{{ s }}</option>
            </select>
          </label>
          <div v-if="vols.length" class="flex gap-2">
            <label class="flex flex-1 flex-col text-sm">{{ t('job.selFrom', { zone }) }}
              <select v-model.number="iFrom" class="rounded-lm-sm border px-2 py-1" data-testid="demo-from">
                <option v-for="(v, i) in vols" :key="v.key" :value="i">{{ hhmm(v.time, tz) }}</option>
              </select>
            </label>
            <label class="flex flex-1 flex-col text-sm">{{ t('job.selTo', { zone }) }}
              <select v-model.number="iTo" class="rounded-lm-sm border px-2 py-1" data-testid="demo-to">
                <option v-for="(v, i) in vols" :key="v.key" :value="i">{{ hhmm(v.time, tz) }}</option>
              </select>
            </label>
          </div>
          <p v-if="picked.length" class="text-sm" data-testid="demo-estimate">
            {{ t('job.selEstimate', estimate) }}
          </p>
          <button type="button" :disabled="busy || !picked.length" class="rounded-lm-sm border px-4 py-2" data-testid="demo-launch" @click="launch(site, picked.map(v => v.key))">
            {{ busy ? t('job.selLaunching') : t('job.selLaunch') }}
          </button>
        </template>
      </section>
    </template>

    <p v-if="err" role="alert" class="text-sm text-lm-alert" data-testid="demo-error">
      {{ err }}
    </p>
    <p class="text-xs opacity-60">
      {{ t('job.notOfficial') }}
    </p>
  </main>
</template>
