import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { AppError } from '../types/domain'
import {
  systemService,
  type NotificationsSettingsResponse,
  type SaveNotificationsPayload,
  type SaveNotificationsResponse,
  type SaveVoiceGatewayPayload,
  type SystemInfo,
  type TestWebhookResponse,
  type VoiceGatewayDevice,
  type VoiceGatewayRegistration,
  type VoiceGatewayUser,
  type WebhookSettings,
  type TestEmailResponse
} from '../services/system'

const DEFAULT_SYSTEM_INFO: SystemInfo = {
  version: '',
  build_time: '',
  config: '',
  docs: {
    swagger_ui: '',
    openapi_yaml: '',
    openapi_json: ''
  }
}

type PasswordForm = {
  old_password: string
  new_password: string
  confirm_password: string
}

type TelegramForm = {
  enabled: boolean
  bot_token: string
  chat_id: number | null
  admin_id: number | null
  base_url: string
  proxy: string
}



type EmailForm = {
  enabled: boolean
  use_ssl: boolean
  smtp_host: string
  smtp_port: number | null
  username: string
  password: string
  from_address: string
  to_addresses: string
}


const DEFAULT_PASSWORD_FORM: PasswordForm = {
  old_password: '',
  new_password: '',
  confirm_password: ''
}

const DEFAULT_TELEGRAM_FORM: TelegramForm = {
  enabled: false,
  bot_token: '',
  chat_id: null,
  admin_id: null,
  base_url: '',
  proxy: ''
}

const DEFAULT_EMAIL_FORM: EmailForm = {
  enabled: false,
  use_ssl: false,
  smtp_host: '',
  smtp_port: null,
  username: '',
  password: '',
  from_address: '',
  to_addresses: ''
}

const DEFAULT_WEBHOOK_SETTINGS: WebhookSettings = {
  enabled: false,
  urls: [],
  secret: '',
  timeout_ms: 5000,
  retry_max: 3,
  text_template: '{{device_label}} {{text}}',
  headers: {}
}

// 受保护的系统头（小写），与后端保持一致：自定义头不可覆盖这些
const PROTECTED_WEBHOOK_HEADERS = new Set(['content-type', 'x-vohive-signature'])

// sanitizeWebhookHeaders 去除空白 key、丢弃受保护的系统头，返回干净的 headers map
function sanitizeWebhookHeaders(headers: Record<string, string> | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  if (!headers) return out
  for (const [rawKey, rawVal] of Object.entries(headers)) {
    const key = String(rawKey || '').trim()
    if (!key || PROTECTED_WEBHOOK_HEADERS.has(key.toLowerCase())) continue
    out[key] = String(rawVal ?? '')
  }
  return out
}

export const useSettingsStore = defineStore('settings', () => {
  const systemInfo = ref<SystemInfo>({ ...DEFAULT_SYSTEM_INFO })
  const notifications = ref<NotificationsSettingsResponse>({})
  const passwordForm = ref<PasswordForm>({ ...DEFAULT_PASSWORD_FORM })
  const telegramForm = ref<TelegramForm>({ ...DEFAULT_TELEGRAM_FORM })
  const webhookSettings = ref<WebhookSettings>({ ...DEFAULT_WEBHOOK_SETTINGS })
  const emailForm = ref<EmailForm>({ ...DEFAULT_EMAIL_FORM })

  const loadingSystemInfo = ref(false)
  const loadingNotifications = ref(false)
  const savingNotifications = ref(false)
  const testingWebhook = ref(false)
  const testingEmail = ref(false)
  const changingPassword = ref(false)

  const voiceGatewayForm = ref<{
    enabled: boolean
    listen: string
    transport: string
    realm: string
    external_ip: string
    rtp_port_min: number
    rtp_port_max: number
    codecs: string[]
    users: VoiceGatewayUser[]
  }>({
    enabled: false,
    listen: '0.0.0.0:5060',
    transport: 'udp',
    realm: 'vohive.local',
    external_ip: '',
    rtp_port_min: 10000,
    rtp_port_max: 20000,
    codecs: ['PCMU/8000', 'PCMA/8000'],
    users: []
  })
  const voiceGatewayRunning = ref(false)
  const voiceGatewayRegistrations = ref<VoiceGatewayRegistration[]>([])
  const voiceGatewayDevices = ref<VoiceGatewayDevice[]>([])
  const loadingVoiceGateway = ref(false)
  const savingVoiceGateway = ref(false)

  const error = ref<AppError | null>(null)

  async function fetchSystemInfo() {
    loadingSystemInfo.value = true
    const result = await systemService.getInfo()
    if (result.ok) {
      systemInfo.value = result.data
      error.value = null
    } else {
      error.value = result.error
    }
    loadingSystemInfo.value = false
    return result
  }

  async function fetchNotifications() {
    loadingNotifications.value = true
    const result = await systemService.getNotifications()
    if (result.ok) {
      notifications.value = result.data || {}
      const tg = result.data.telegram || {}
      const webhook = result.data.webhook || {}
      telegramForm.value = {
        enabled: !!tg.enabled,
        bot_token: tg.bot_token || '',
        chat_id: tg.chat_id ?? null,
        admin_id: tg.admin_id ?? null,
        base_url: tg.base_url || '',
        proxy: tg.proxy || ''
      }
      webhookSettings.value = {
        enabled: !!webhook.enabled,
        urls: Array.isArray(webhook.urls) ? webhook.urls : [],
        secret: webhook.secret || '',
        timeout_ms: webhook.timeout_ms ?? 5000,
        retry_max: webhook.retry_max ?? 3,
        text_template: webhook.text_template ?? '{{device_label}} {{text}}',
        headers: webhook.headers && typeof webhook.headers === 'object' ? { ...webhook.headers } : {}
      }
      const email = result.data.email || {}
      emailForm.value = {
        enabled: !!email.enabled,
        use_ssl: !!email.use_ssl,
        smtp_host: email.smtp_host || '',
        smtp_port: email.smtp_port ?? null,
        username: email.username || '',
        password: email.password || '',
        from_address: email.from_address || '',
        to_addresses: Array.isArray(email.to_addresses) ? email.to_addresses.join(',') : ''
      }
      error.value = null
    } else {
      error.value = result.error
    }
    loadingNotifications.value = false
    return result
  }

  async function saveNotifications(payload: SaveNotificationsPayload) {
    savingNotifications.value = true
    const result = await systemService.saveNotifications(payload)
    if (!result.ok) {
      error.value = result.error
    }
    savingNotifications.value = false
    return result as { ok: true; data: SaveNotificationsResponse } | { ok: false; error: AppError }
  }

  function buildNotificationsPayload(): SaveNotificationsPayload {
    return {
      telegram: {
        enabled: !!telegramForm.value.enabled,
        bot_token: telegramForm.value.bot_token || '',
        chat_id: telegramForm.value.chat_id ? Number(telegramForm.value.chat_id) : 0,
        admin_id: telegramForm.value.admin_id ? Number(telegramForm.value.admin_id) : 0,
        base_url: telegramForm.value.base_url || '',
        proxy: telegramForm.value.proxy || ''
      },
      email: {
        enabled: !!emailForm.value.enabled,
        use_ssl: !!emailForm.value.use_ssl,
        smtp_host: emailForm.value.smtp_host || '',
        smtp_port: Number(emailForm.value.smtp_port) || 0,
        username: emailForm.value.username || '',
        password: emailForm.value.password || '',
        from_address: emailForm.value.from_address || '',
        to_addresses: emailForm.value.to_addresses
          ? emailForm.value.to_addresses.split(',').map(s => s.trim()).filter(Boolean)
          : []
      },
      webhook: {
        enabled: !!webhookSettings.value.enabled,
        urls: Array.isArray(webhookSettings.value.urls) ? webhookSettings.value.urls : [],
        secret: webhookSettings.value.secret || '',
        timeout_ms: Number(webhookSettings.value.timeout_ms) || 5000,
        retry_max: Number(webhookSettings.value.retry_max) || 3,
        text_template: String(webhookSettings.value.text_template || ''),
        headers: sanitizeWebhookHeaders(webhookSettings.value.headers)
      },
    }
  }

  async function saveNotificationsFromForms() {
    return saveNotifications(buildNotificationsPayload())
  }

  async function testWebhookFromForm() {
    testingWebhook.value = true
    const payload = {
      enabled: !!webhookSettings.value.enabled,
      urls: (Array.isArray(webhookSettings.value.urls) ? webhookSettings.value.urls : [])
        .map(s => String(s || '').trim())
        .filter(Boolean),
      secret: webhookSettings.value.secret || '',
      timeout_ms: Number(webhookSettings.value.timeout_ms) || 5000,
      retry_max: Number(webhookSettings.value.retry_max) || 3,
      text_template: String(webhookSettings.value.text_template || ''),
      headers: sanitizeWebhookHeaders(webhookSettings.value.headers)
    }
    const result = await systemService.testWebhook(payload)
    if (!result.ok) {
      error.value = result.error
    }
    testingWebhook.value = false
    return result as { ok: true; data: TestWebhookResponse } | { ok: false; error: AppError }
  }


  async function testEmailFromForm() {
    testingEmail.value = true
    const payload = {
      enabled: !!emailForm.value.enabled,
      use_ssl: !!emailForm.value.use_ssl,
      smtp_host: String(emailForm.value.smtp_host || '').trim(),
      smtp_port: Number(emailForm.value.smtp_port) || 0,
      username: String(emailForm.value.username || '').trim(),
      password: String(emailForm.value.password || '').trim(),
      from_address: String(emailForm.value.from_address || '').trim(),
      to_addresses: emailForm.value.to_addresses
        ? emailForm.value.to_addresses.split(',').map(s => s.trim()).filter(Boolean)
        : []
    }
    const result = await systemService.testEmail(payload)
    if (!result.ok) {
      error.value = result.error
    }
    testingEmail.value = false
    return result as { ok: true; data: TestEmailResponse } | { ok: false; error: AppError }
  }

  async function changePassword(payload: { old_password: string; new_password: string; confirm_password: string }) {
    changingPassword.value = true
    const result = await systemService.changePassword(payload)
    if (!result.ok) {
      error.value = result.error
    }
    changingPassword.value = false
    return result
  }

  async function changePasswordFromForm() {
    return changePassword(passwordForm.value)
  }

  async function fetchVoiceGateway() {
    loadingVoiceGateway.value = true
    const result = await systemService.getVoiceGateway()
    if (result.ok) {
      const data = result.data
      voiceGatewayRunning.value = !!data.running
      voiceGatewayRegistrations.value = data.registrations || []
      voiceGatewayDevices.value = data.devices || []
      voiceGatewayForm.value = {
        enabled: !!data.enabled,
        listen: data.sip?.listen || '0.0.0.0:5060',
        transport: data.sip?.transport || 'udp',
        realm: data.sip?.realm || 'vohive.local',
        external_ip: data.sip?.external_ip || '',
        rtp_port_min: Number(data.media?.rtp_port_min) || 10000,
        rtp_port_max: Number(data.media?.rtp_port_max) || 20000,
        codecs: Array.isArray(data.media?.codecs) && data.media.codecs.length > 0
          ? [...data.media.codecs]
          : ['PCMU/8000', 'PCMA/8000'],
        users: (data.users || []).map((u) => ({
          username: u.username || '',
          password: u.password || '',
          display_name: u.display_name || '',
          device_id: u.device_id || ''
        }))
      }
    } else {
      error.value = result.error
    }
    loadingVoiceGateway.value = false
    return result
  }

  async function saveVoiceGatewayFromForm() {
    savingVoiceGateway.value = true
    const payload: SaveVoiceGatewayPayload = {
      enabled: !!voiceGatewayForm.value.enabled,
      sip: {
        listen: String(voiceGatewayForm.value.listen || '').trim(),
        transport: String(voiceGatewayForm.value.transport || 'udp').trim(),
        realm: String(voiceGatewayForm.value.realm || 'vohive.local').trim(),
        external_ip: String(voiceGatewayForm.value.external_ip || '').trim()
      },
      media: {
        rtp_port_min: Number(voiceGatewayForm.value.rtp_port_min) || 10000,
        rtp_port_max: Number(voiceGatewayForm.value.rtp_port_max) || 20000,
        codecs: (voiceGatewayForm.value.codecs || []).map((c) => String(c || '').trim()).filter(Boolean)
      },
      users: (voiceGatewayForm.value.users || []).map((u) => ({
        username: String(u.username || '').trim(),
        password: String(u.password || '').trim(),
        display_name: String(u.display_name || '').trim(),
        device_id: String(u.device_id || '').trim()
      }))
    }
    const result = await systemService.saveVoiceGateway(payload)
    if (!result.ok) {
      error.value = result.error
    }
    savingVoiceGateway.value = false
    return result
  }

  function resetPasswordForm() {
    passwordForm.value = { ...DEFAULT_PASSWORD_FORM }
  }

  return {
    systemInfo,
    notifications,
    passwordForm,
    telegramForm,
    webhookSettings,
    emailForm,
    voiceGatewayForm,
    voiceGatewayRunning,
    voiceGatewayRegistrations,
    voiceGatewayDevices,
    loadingSystemInfo,
    loadingNotifications,
    savingNotifications,
    loadingVoiceGateway,
    savingVoiceGateway,
    testingWebhook,
    testingEmail,
    changingPassword,
    error,
    fetchSystemInfo,
    fetchNotifications,
    saveNotifications,
    saveNotificationsFromForms,
    fetchVoiceGateway,
    saveVoiceGatewayFromForm,
    testWebhookFromForm,
    testEmailFromForm,
    changePassword,
    changePasswordFromForm,
    resetPasswordForm
  }
})
