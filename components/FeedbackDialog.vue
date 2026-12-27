<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type {
  FeedbackContext,
  FeedbackKind,
  FeedbackProfile,
  FeedbackRole,
  FeedbackSubmission,
  FeedbackThreadItem,
} from '#shared/contract'
import { FEEDBACK_KINDS, FEEDBACK_ROLES } from '#shared/contract'

const { t } = useI18n()
const config = useRuntimeConfig()

const props = defineProps<{
  open: boolean
  activeTab: 'submit' | 'mine'
  profile?: FeedbackProfile
  items: FeedbackThreadItem[]
  mapContext?: FeedbackContext
  submitting: boolean
  submissionError?: string | null
}>()

const emit = defineEmits<{
  close: []
  'switch-tab': [tab: 'submit' | 'mine']
  submit: [payload: FeedbackSubmission]
  'mark-read': []
}>()

const dialogRef = ref<HTMLDialogElement>()
const turnstileWidgetRef = ref<{ reset: () => void }>()

const role = ref<FeedbackRole>(props.profile?.role ?? 'meteorologo')
const roleOther = ref(props.profile?.roleOther ?? '')
const kind = ref<FeedbackKind>('mejora')
const rating = ref<number | null>(null)
const message = ref('')
const turnstileToken = ref<string | null>(null)

const showAboutMe = ref(false)
const displayName = ref(props.profile?.displayName ?? '')
const email = ref(props.profile?.email ?? '')
const organization = ref(props.profile?.organization ?? '')
const country = ref(props.profile?.country ?? '')

const hasTurnstileSiteKey = computed(() => !!config.public.turnstileSiteKey)

watch(() => props.open, (isOpen) => {
  if (isOpen) {
    if (!dialogRef.value?.open) dialogRef.value?.showModal()
  }
  else {
    if (dialogRef.value?.open) dialogRef.value?.close()
    resetCaptcha()
  }
})

watch(() => props.activeTab, (tab) => {
  if (tab === 'mine') {
    emit('mark-read')
  }
})

function resetCaptcha() {
  turnstileToken.value = null
  if (turnstileWidgetRef.value) {
    turnstileWidgetRef.value.reset()
  }
}

function onRoleChange(e: Event) {
  role.value = (e.target as HTMLSelectElement).value as FeedbackRole
}

function onKindChange(e: Event) {
  kind.value = (e.target as HTMLSelectElement).value as FeedbackKind
}

function setRating(val: number) {
  rating.value = rating.value === val ? null : val
}

const canSubmit = computed(() => {
  if (role.value === 'otro' && !roleOther.value.trim()) return false
  if (!message.value.trim()) return false
  if (hasTurnstileSiteKey.value && !turnstileToken.value) return false
  return !props.submitting
})

function onSubmit() {
  if (!canSubmit.value) return

  const payload: FeedbackSubmission = {
    app: 'webviewer',
    role: role.value,
    roleOther: role.value === 'otro' ? roleOther.value.trim() : null,
    kind: kind.value,
    rating: rating.value,
    message: message.value.trim(),
    profile: {
      role: role.value,
      roleOther: role.value === 'otro' ? roleOther.value.trim() : null,
      displayName: displayName.value.trim() || null,
      email: email.value.trim() || null,
      organization: organization.value.trim() || null,
      country: country.value.trim() || null,
    },
    context: props.mapContext,
    turnstileToken: turnstileToken.value,
  }

  emit('submit', payload)
}
</script>

<template>
  <dialog
    ref="dialogRef"
    data-testid="feedback-dialog"
    aria-labelledby="feedback-dialog-title"
    class="w-full max-w-lg rounded-xl border border-lm-border bg-lm-surface p-0 text-lm-text shadow-2xl backdrop:bg-lm-canvas/70"
    @cancel.prevent="emit('close')"
  >
    <div class="flex items-center justify-between border-b border-lm-border px-5 py-4">
      <h2 id="feedback-dialog-title" class="text-base font-bold text-lm-text">
        {{ t('feedback.dialog.title') }}
      </h2>
      <button
        type="button"
        data-testid="feedback-dialog-close"
        class="rounded-lm-md p-1 text-lm-text-muted hover:bg-lm-surface-muted hover:text-lm-text"
        @click="emit('close')"
      >
        ✕
      </button>
    </div>

    <!-- Tabs -->
    <div class="flex border-b border-lm-border px-5">
      <button
        type="button"
        data-testid="feedback-tab-submit"
        class="border-b-2 py-2.5 px-3 text-sm font-semibold transition-colors"
        :class="activeTab === 'submit' ? 'border-lm-accent text-lm-accent' : 'border-transparent text-lm-text-muted hover:text-lm-text'"
        @click="emit('switch-tab', 'submit')"
      >
        {{ t('feedback.dialog.tabSubmit') }}
      </button>
      <button
        type="button"
        data-testid="feedback-tab-mine"
        class="border-b-2 py-2.5 px-3 text-sm font-semibold transition-colors"
        :class="activeTab === 'mine' ? 'border-lm-accent text-lm-accent' : 'border-transparent text-lm-text-muted hover:text-lm-text'"
        @click="emit('switch-tab', 'mine')"
      >
        {{ t('feedback.dialog.tabMine', { n: items.length }) }}
      </button>
    </div>

    <!-- Tab 1: Formulario -->
    <div v-if="activeTab === 'submit'" class="space-y-4 p-5 text-sm">
      <div class="grid grid-cols-2 gap-3">
        <label class="block">
          <span class="mb-1 block text-lm-text-muted font-medium">{{ t('feedback.form.roleLabel') }} <span class="text-lm-accent">*</span></span>
          <select
            :value="role"
            data-testid="feedback-role-select"
            class="w-full rounded-lm-md border border-lm-border bg-lm-surface-muted p-2 text-lm-text focus:border-lm-accent"
            @change="onRoleChange"
          >
            <option v-for="r in FEEDBACK_ROLES" :key="r" :value="r">
              {{ t(`feedback.roles.${r}`) }}
            </option>
          </select>
        </label>

        <label class="block">
          <span class="mb-1 block text-lm-text-muted font-medium">{{ t('feedback.form.kindLabel') }}</span>
          <select
            :value="kind"
            data-testid="feedback-kind-select"
            class="w-full rounded-lm-md border border-lm-border bg-lm-surface-muted p-2 text-lm-text focus:border-lm-accent"
            @change="onKindChange"
          >
            <option v-for="k in FEEDBACK_KINDS" :key="k" :value="k">
              {{ t(`feedback.kinds.${k}`) }}
            </option>
          </select>
        </label>
      </div>

      <label v-if="role === 'otro'" class="block">
        <span class="mb-1 block text-lm-text-muted font-medium">{{ t('feedback.form.roleOtherLabel') }} <span class="text-lm-accent">*</span></span>
        <input
          v-model="roleOther"
          type="text"
          class="w-full rounded-lm-md border border-lm-border bg-lm-surface-muted p-2 text-lm-text focus:border-lm-accent"
          :placeholder="t('feedback.form.roleOtherPlaceholder')"
        >
      </label>

      <div>
        <span class="mb-1 block text-lm-text-muted font-medium">{{ t('feedback.form.ratingLabel') }}</span>
        <div class="flex items-center gap-1">
          <button
            v-for="star in 5"
            :key="star"
            type="button"
            :data-testid="`rating-star-${star}`"
            class="text-xl transition-transform hover:scale-110"
            :class="(rating && star <= rating) ? 'text-lm-late' : 'text-lm-icon-subtle'"
            @click="setRating(star)"
          >
            ★
          </button>
        </div>
      </div>

      <label class="block">
        <span class="mb-1 block text-lm-text-muted font-medium">{{ t('feedback.form.messageLabel') }} <span class="text-lm-accent">*</span></span>
        <textarea
          v-model="message"
          data-testid="feedback-message-input"
          rows="4"
          class="w-full rounded-lm-md border border-lm-border bg-lm-surface-muted p-2.5 text-lm-text placeholder-lm-text-muted focus:border-lm-accent"
          :placeholder="t('feedback.form.messagePlaceholder')"
        />
      </label>

      <!-- Sobre ti (Plegable) -->
      <div class="rounded-lm-md border border-lm-border bg-lm-canvas/40 p-3">
        <button
          type="button"
          class="flex w-full items-center justify-between text-left text-xs font-semibold text-lm-text-muted hover:text-lm-text"
          @click="showAboutMe = !showAboutMe"
        >
          <span>{{ t('feedback.form.aboutMeToggle') }}</span>
          <span>{{ showAboutMe ? '▲' : '▼' }}</span>
        </button>

        <div v-if="showAboutMe" class="mt-3 grid grid-cols-2 gap-3 text-xs">
          <label class="block">
            <span class="mb-1 block text-lm-text-muted">{{ t('feedback.form.nameLabel') }}</span>
            <input
              v-model="displayName"
              type="text"
              class="w-full rounded-lm-sm border border-lm-border bg-lm-surface-muted p-1.5 text-lm-text"
            >
          </label>
          <label class="block">
            <span class="mb-1 block text-lm-text-muted">{{ t('feedback.form.emailLabel') }}</span>
            <input
              v-model="email"
              type="email"
              class="w-full rounded-lm-sm border border-lm-border bg-lm-surface-muted p-1.5 text-lm-text"
            >
          </label>
          <label class="block">
            <span class="mb-1 block text-lm-text-muted">{{ t('feedback.form.organizationLabel') }}</span>
            <input
              v-model="organization"
              type="text"
              class="w-full rounded-lm-sm border border-lm-border bg-lm-surface-muted p-1.5 text-lm-text"
            >
          </label>
          <label class="block">
            <span class="mb-1 block text-lm-text-muted">{{ t('feedback.form.countryLabel') }}</span>
            <input
              v-model="country"
              type="text"
              class="w-full rounded-lm-sm border border-lm-border bg-lm-surface-muted p-1.5 text-lm-text"
            >
          </label>
        </div>
      </div>

      <!-- Cloudflare Turnstile -->
      <TurnstileWidget
        ref="turnstileWidgetRef"
        v-model="turnstileToken"
      />

      <p v-if="submissionError" class="rounded-lm-sm bg-lm-alert-soft/60 p-2 text-xs text-lm-alert">
        {{ submissionError }}
      </p>

      <div class="flex justify-end gap-2 pt-2">
        <button
          type="button"
          class="rounded-lm-md px-4 py-2 text-lm-text-muted hover:bg-lm-surface-muted hover:text-lm-text"
          @click="emit('close')"
        >
          {{ t('feedback.form.cancel') }}
        </button>
        <button
          type="button"
          data-testid="feedback-submit-btn"
          :disabled="!canSubmit"
          class="rounded-lm-md bg-lm-accent px-5 py-2 font-bold text-lm-on-accent transition-colors hover:brightness-110 disabled:opacity-50"
          @click="onSubmit"
        >
          {{ submitting ? t('feedback.form.submitting') : t('feedback.form.submit') }}
        </button>
      </div>
    </div>

    <!-- Tab 2: Mis mensajes -->
    <div v-else-if="activeTab === 'mine'" class="max-h-96 overflow-y-auto space-y-3 p-5 text-sm">
      <p v-if="items.length === 0" class="py-6 text-center text-lm-text-muted">
        {{ t('feedback.messages.empty') }}
      </p>

      <div
        v-for="item in items"
        :key="item.id"
        data-testid="feedback-item-thread"
        class="rounded-lm-md border border-lm-border bg-lm-surface-muted p-4 space-y-2"
      >
        <div class="flex items-center justify-between text-xs text-lm-text-muted">
          <span class="rounded-lm-sm bg-lm-surface-muted px-2 py-0.5 font-semibold text-lm-text uppercase">{{ item.kind }}</span>
          <span>{{ item.createdAt.slice(0, 16).replace('T', ' ') }}</span>
        </div>

        <p class="text-lm-text whitespace-pre-wrap">{{ item.message }}</p>

        <!-- Respuestas del administrador -->
        <div v-if="item.replies.length > 0" class="mt-3 space-y-2 border-t border-lm-border/60 pt-2 pl-3">
          <div
            v-for="reply in item.replies"
            :key="reply.id"
            class="rounded-lm-sm bg-lm-surface p-2.5 text-xs text-lm-accent border-l-2 border-lm-accent"
          >
            <div class="flex justify-between font-bold text-lm-accent mb-1">
              <span>{{ reply.author }}</span>
              <span class="text-[10px] text-lm-text-muted">{{ reply.createdAt.slice(0, 16).replace('T', ' ') }}</span>
            </div>
            <p class="whitespace-pre-wrap text-lm-text">{{ reply.body }}</p>
          </div>
        </div>
      </div>
    </div>
  </dialog>
</template>
