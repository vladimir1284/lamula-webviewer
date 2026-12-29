<script setup lang="ts">
import { onMounted, ref } from 'vue'
import type { FeedbackAdminItem, FeedbackStatus } from '#shared/contract'
import { FEEDBACK_APPS, FEEDBACK_ROLES, FEEDBACK_STATUSES } from '#shared/contract'

const { t } = useI18n()

useHead({
  title: t('admin.feedback.pageTitle'),
  meta: [{ name: 'robots', content: 'noindex' }],
})

const items = ref<FeedbackAdminItem[]>([])
const loading = ref(true)
const error = ref<string | null>(null)

const selectedStatus = ref<string>('')
const selectedRole = ref<string>('')
const selectedApp = ref<string>('')

const replyingId = ref<string | null>(null)
const replyText = ref('')
const submittingReply = ref(false)

async function loadFeedback() {
  loading.value = true
  error.value = null
  try {
    const query: Record<string, string> = {}
    if (selectedStatus.value) query.status = selectedStatus.value
    if (selectedRole.value) query.role = selectedRole.value
    if (selectedApp.value) query.app = selectedApp.value

    items.value = await $fetch<FeedbackAdminItem[]>('/api/admin/feedback', { query })
  }
  catch (err: unknown) {
    const errorObj = err as { statusCode?: number; statusMessage?: string; message?: string }
    if (errorObj.statusCode === 401) {
      await navigateTo('/admin/login')
    }
    else {
      error.value = errorObj.statusMessage || errorObj.message || t('admin.feedback.loadError')
    }
  }
  finally {
    loading.value = false
  }
}

onMounted(() => {
  loadFeedback()
})

async function onUpdateStatus(id: string, newStatus: FeedbackStatus) {
  try {
    await $fetch(`/api/admin/feedback/${id}/status`, {
      method: 'POST',
      body: { status: newStatus },
    })
    await loadFeedback()
  }
  catch (err: unknown) {
    const errorObj = err as { statusMessage?: string; message?: string }
    alert(errorObj.statusMessage || errorObj.message || t('admin.feedback.statusUpdateError'))
  }
}

async function onSendReply(id: string) {
  if (!replyText.value.trim() || submittingReply.value) return

  submittingReply.value = true
  try {
    await $fetch(`/api/admin/feedback/${id}/reply`, {
      method: 'POST',
      body: { body: replyText.value.trim(), author: 'Equipo LAMULA' },
    })
    replyText.value = ''
    replyingId.value = null
    await loadFeedback()
  }
  catch (err: unknown) {
    const errorObj = err as { statusMessage?: string; message?: string }
    alert(errorObj.statusMessage || errorObj.message || t('admin.feedback.replyError'))
  }
  finally {
    submittingReply.value = false
  }
}
</script>

<template>
  <div class="min-h-screen bg-lm-canvas text-lm-text p-6">
    <div class="mx-auto max-w-6xl space-y-6">
      <header class="flex items-center justify-between border-b border-lm-border pb-4">
        <div>
          <h1 class="text-xl font-bold text-lm-accent">
            {{ t('admin.feedback.title') }}
          </h1>
          <p class="text-xs text-lm-text-muted">
            {{ t('admin.feedback.subtitle') }}
          </p>
          <AdminNav class="mt-2" />
        </div>
        <button
          type="button"
          class="rounded-lm-sm border border-lm-border bg-lm-surface px-3 py-1.5 text-xs text-lm-text hover:bg-lm-surface-muted"
          @click="loadFeedback"
        >
          🔄 {{ t('admin.feedback.refresh') }}
        </button>
      </header>

      <!-- Filtros -->
      <div class="flex gap-4 bg-lm-surface p-4 rounded-lm-md border border-lm-border text-xs">
        <label class="block">
          <span class="block text-lm-text-muted mb-1">{{ t('admin.feedback.filters.statusLabel') }}</span>
          <select v-model="selectedStatus" class="rounded-lm-sm bg-lm-surface-muted border border-lm-border p-1.5 text-lm-text" @change="loadFeedback">
            <option value="">{{ t('admin.feedback.filters.allStatuses') }}</option>
            <option v-for="s in FEEDBACK_STATUSES" :key="s" :value="s">{{ t(`admin.statuses.${s}`) }}</option>
          </select>
        </label>

        <label class="block">
          <span class="block text-lm-text-muted mb-1">{{ t('admin.feedback.filters.roleLabel') }}</span>
          <select v-model="selectedRole" class="rounded-lm-sm bg-lm-surface-muted border border-lm-border p-1.5 text-lm-text" @change="loadFeedback">
            <option value="">{{ t('admin.feedback.filters.allRoles') }}</option>
            <option v-for="r in FEEDBACK_ROLES" :key="r" :value="r">{{ t(`feedback.roles.${r}`) }}</option>
          </select>
        </label>

        <label class="block">
          <span class="block text-lm-text-muted mb-1">{{ t('admin.feedback.filters.appLabel') }}</span>
          <select v-model="selectedApp" class="rounded-lm-sm bg-lm-surface-muted border border-lm-border p-1.5 text-lm-text" @change="loadFeedback">
            <option value="">{{ t('admin.feedback.filters.allApps') }}</option>
            <option v-for="a in FEEDBACK_APPS" :key="a" :value="a">{{ t(`admin.apps.${a}`) }}</option>
          </select>
        </label>
      </div>

      <p v-if="loading" class="text-xs text-lm-text-muted py-6 text-center">
        {{ t('admin.feedback.loading') }}
      </p>
      <p v-else-if="error" class="text-xs text-lm-alert py-6 text-center">
        {{ error }}
      </p>
      <p v-else-if="items.length === 0" class="text-xs text-lm-text-muted py-6 text-center">
        {{ t('admin.feedback.empty') }}
      </p>

      <!-- Lista de items -->
      <div v-else class="space-y-4">
        <div
          v-for="item in items"
          :key="item.id"
          class="rounded-xl border border-lm-border bg-lm-surface p-5 space-y-3"
        >
          <div class="flex items-start justify-between text-xs border-b border-lm-border/80 pb-3">
            <div class="space-y-1">
              <div class="flex items-center gap-2">
                <span class="font-bold text-lm-accent text-sm capitalize">{{ t(`feedback.roles.${item.user.role}`) }}</span>
                <span v-if="item.user.roleOther" class="text-lm-text-muted">({{ item.user.roleOther }})</span>
                <span class="rounded-lm-sm bg-lm-surface-muted px-2 py-0.5 font-mono text-[10px] text-lm-text uppercase">{{ t(`feedback.kinds.${item.kind}`) }}</span>
                <span
                  class="rounded-lm-sm px-2 py-0.5 font-mono text-[10px] uppercase"
                  :class="item.app === 'process' ? 'bg-lm-accent-soft text-lm-accent' : 'bg-lm-surface-muted text-lm-text-muted'"
                >{{ item.app }}</span>
                <span v-if="item.rating" class="text-lm-late">★ {{ item.rating }}/5</span>
              </div>
              <div class="text-lm-text-muted text-[11px]">
                <span v-if="item.user.displayName">{{ item.user.displayName }} · </span>
                <span v-if="item.user.email">{{ item.user.email }} · </span>
                <span v-if="item.user.organization">{{ item.user.organization }} · </span>
                <span v-if="item.user.country">{{ item.user.country }}</span>
              </div>
            </div>

            <div class="flex items-center gap-3">
              <span class="text-lm-text-muted text-[11px]">{{ item.createdAt.slice(0, 16).replace('T', ' ') }}</span>
              <select
                :value="item.status"
                class="rounded-lm-sm bg-lm-surface-muted border border-lm-border p-1 text-xs text-lm-text"
                @change="onUpdateStatus(item.id, ($event.target as HTMLSelectElement).value as FeedbackStatus)"
              >
                <option v-for="s in FEEDBACK_STATUSES" :key="s" :value="s">{{ t(`admin.statuses.${s}`) }}</option>
              </select>
            </div>
          </div>

          <!-- Mensaje principal -->
          <p class="text-sm text-lm-text whitespace-pre-wrap leading-relaxed">
            {{ item.message }}
          </p>

          <!-- Contexto capturado -->
          <details v-if="item.context && Object.keys(item.context).length > 0" class="text-xs text-lm-text-muted">
            <summary class="cursor-pointer hover:text-lm-text">
              {{ t('admin.feedback.contextSummary') }}
            </summary>
            <pre class="mt-2 rounded-lm-sm bg-lm-canvas p-2 font-mono text-[10px] text-lm-text-muted overflow-x-auto">{{ JSON.stringify(item.context, null, 2) }}</pre>
          </details>

          <!-- Respuestas existentes -->
          <div v-if="item.replies.length > 0" class="border-t border-lm-border pt-3 space-y-2">
            <div
              v-for="r in item.replies"
              :key="r.id"
              class="rounded-lm-sm bg-lm-canvas p-3 text-xs border-l-2 border-lm-accent"
            >
              <div class="flex justify-between font-bold text-lm-accent mb-1">
                <span>{{ r.author }}</span>
                <span class="text-[10px] text-lm-text-muted">{{ r.createdAt.slice(0, 16).replace('T', ' ') }} {{ r.readAt ? t('admin.feedback.read') : t('admin.feedback.pending') }}</span>
              </div>
              <p class="text-lm-text whitespace-pre-wrap">
                {{ r.body }}
              </p>
            </div>
          </div>

          <!-- Caja para responder -->
          <div class="pt-2">
            <button
              v-if="replyingId !== item.id"
              type="button"
              class="text-xs text-lm-accent font-semibold hover:underline"
              @click="replyingId = item.id; replyText = ''"
            >
              💬 {{ t('admin.feedback.replyButton') }}
            </button>

            <div v-else class="space-y-2 mt-2">
              <textarea
                v-model="replyText"
                rows="2"
                class="w-full rounded-lm-sm border border-lm-border bg-lm-surface-muted p-2 text-xs text-lm-text placeholder-lm-text-muted focus:border-lm-accent"
                :placeholder="t('admin.feedback.replyPlaceholder')"
              />
              <div class="flex justify-end gap-2">
                <button
                  type="button"
                  class="px-3 py-1 text-xs text-lm-text-muted hover:text-lm-text"
                  @click="replyingId = null"
                >
                  {{ t('admin.feedback.cancel') }}
                </button>
                <button
                  type="button"
                  :disabled="!replyText.trim() || submittingReply"
                  class="rounded-lm-sm bg-lm-accent px-3 py-1 text-xs font-bold text-lm-on-accent hover:brightness-110 disabled:opacity-50"
                  @click="onSendReply(item.id)"
                >
                  {{ t('admin.feedback.sendReply') }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
