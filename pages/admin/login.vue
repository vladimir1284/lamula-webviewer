<script setup lang="ts">
import { ref } from 'vue'

const { t } = useI18n()

useHead({
  title: 'Admin Login — LAMULA WebViewer',
  meta: [{ name: 'robots', content: 'noindex' }],
})

const password = ref('')
const error = ref<string | null>(null)
const loading = ref(false)

async function onLogin() {
  if (!password.value.trim() || loading.value) return

  loading.value = true
  error.value = null

  try {
    await $fetch('/api/admin/login', {
      method: 'POST',
      body: { password: password.value },
    })
    await navigateTo('/admin/feedback')
  }
  catch (err: unknown) {
    const errorObj = err as { statusMessage?: string; message?: string }
    error.value = errorObj.statusMessage || errorObj.message || t('admin.login.invalidPassword')
  }
  finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="flex min-h-screen items-center justify-center bg-lm-canvas text-lm-text p-4">
    <div class="w-full max-w-sm rounded-xl border border-lm-border bg-lm-surface p-6 shadow-xl">
      <h1 class="text-lg font-bold text-lm-accent mb-1">
        {{ t('admin.login.title') }}
      </h1>
      <p class="text-xs text-lm-text-muted mb-6">
        {{ t('admin.login.subtitle') }}
      </p>

      <form class="space-y-4" @submit.prevent="onLogin">
        <div>
          <label class="block text-xs font-semibold text-lm-text mb-1">{{ t('admin.login.passwordLabel') }}</label>
          <input
            v-model="password"
            type="password"
            data-testid="admin-password-input"
            class="w-full rounded-lm-md border border-lm-border bg-lm-surface-muted p-2 text-sm text-lm-text focus:border-lm-accent"
            placeholder="••••••••"
          >
        </div>

        <p v-if="error" class="text-xs text-lm-alert font-semibold">
          {{ error }}
        </p>

        <button
          type="submit"
          data-testid="admin-login-btn"
          :disabled="loading || !password.trim()"
          class="w-full rounded-lm-md bg-lm-accent py-2 text-sm font-bold text-lm-on-accent transition-colors hover:brightness-110 disabled:opacity-50"
        >
          {{ loading ? t('admin.login.loggingIn') : t('admin.login.submit') }}
        </button>
      </form>
    </div>
  </div>
</template>
