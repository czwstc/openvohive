import { api } from '../stores/auth'
import { callService } from './http'

export type DocsLinks = {
  swagger_ui: string
  openapi_yaml: string
  openapi_json: string
}

export type UpdateInfo = {
  has_update: boolean
  current_version: string
  latest_version: string
  release_note: string
  is_docker: boolean
}

export type SystemInfo = {
  version: string
  build_time: string
  config: string
  docs: DocsLinks
}

export type TelegramSettings = {
  enabled: boolean
  bot_token: string
  chat_id: number | null
  admin_id: number | null
  base_url: string
  proxy: string
}

export type WebhookSettings = {
  enabled: boolean
  urls: string[]
  secret: string
  timeout_ms: number
  retry_max: number
  text_template: string
  headers: Record<string, string>
}

export type EmailSettings = {
  enabled: boolean
  use_ssl: boolean
  smtp_host: string
  smtp_port: number
  username: string
  password: string
  from_address: string
  to_addresses: string[]
}

export type NotificationsSettingsResponse = {
  telegram?: Partial<TelegramSettings>
  email?: Partial<EmailSettings>
  webhook?: Partial<WebhookSettings>
}

export type SaveNotificationsPayload = {
  telegram: {
    enabled: boolean
    bot_token: string
    chat_id: number
    admin_id: number
    base_url: string
    proxy: string
  }
  email: {
    enabled: boolean
    use_ssl: boolean
    smtp_host: string
    smtp_port: number
    username: string
    password: string
    from_address: string
    to_addresses: string[]
  }
  webhook: {
    enabled: boolean
    urls: string[]
    secret: string
    timeout_ms: number
    retry_max: number
    text_template: string
    headers?: Record<string, string>
  }
}

export type SaveNotificationsResponse = {
  applied?: boolean
  warning?: string
}

export type TestWebhookPayload = {
  enabled: boolean
  urls: string[]
  secret: string
  timeout_ms: number
  retry_max: number
  text_template: string
  headers?: Record<string, string>
}

export type TestWebhookResponse = {
  ok: boolean
  message: string
  failed_urls?: string[]
}

export type TestEmailPayload = {
  enabled: boolean
  use_ssl: boolean
  smtp_host: string
  smtp_port: number
  username: string
  password: string
  from_address: string
  to_addresses: string[]
}

export type TestEmailResponse = {
  ok: boolean
  message: string
}

export type VoiceGatewaySIP = {
  listen: string
  transport: string
  realm: string
  external_ip: string
}

export type VoiceGatewayMedia = {
  rtp_port_min: number
  rtp_port_max: number
  codecs: string[]
}

export type VoiceGatewayUser = {
  username: string
  password: string
  display_name: string
  device_id: string
}

export type VoiceGatewayRegistration = {
  username: string
  device_id: string
  display_name: string
  contact_uri: string
  transport: string
  user_agent: string
  expires_at: string
}

export type VoiceGatewayDevice = {
  id: string
  name: string
  audio_device: string
  online: boolean
}

export type VoiceGatewaySettingsResponse = {
  enabled: boolean
  running: boolean
  sip: VoiceGatewaySIP
  media: VoiceGatewayMedia
  users: VoiceGatewayUser[]
  registrations: VoiceGatewayRegistration[]
  devices: VoiceGatewayDevice[]
}

export type SaveVoiceGatewayPayload = {
  enabled: boolean
  sip: VoiceGatewaySIP
  media: VoiceGatewayMedia
  users: VoiceGatewayUser[]
}

export const systemService = {
  getInfo() {
    return callService(async () => {
      const res = await api.get('/system/info')
      return res.data as SystemInfo
    })
  },
  changePassword(payload: { old_password: string; new_password: string; confirm_password: string }) {
    return callService(async () => {
      await api.post('/settings/password', payload)
      return true
    })
  },
  getNotifications() {
    return callService(async () => {
      const res = await api.get('/settings/notifications')
      return (res.data || {}) as NotificationsSettingsResponse
    })
  },
  saveNotifications(payload: SaveNotificationsPayload) {
    return callService(async () => {
      const res = await api.put<SaveNotificationsResponse>('/settings/notifications', payload)
      return {
        applied: res.data?.applied,
        warning: res.data?.warning
      }
    })
  },
  testWebhook(payload: TestWebhookPayload) {
    return callService(async () => {
      const res = await api.post<TestWebhookResponse>('/settings/notifications/webhook/test', payload)
      return res.data
    })
  },
  testEmail(payload: TestEmailPayload) {
    return callService(async () => {
      const res = await api.post<TestEmailResponse>('/settings/notifications/email/test', payload)
      return res.data
    })
  },
  getVoiceGateway() {
    return callService(async () => {
      const res = await api.get('/settings/voice-gateway')
      return res.data as VoiceGatewaySettingsResponse
    })
  },
  saveVoiceGateway(payload: SaveVoiceGatewayPayload) {
    return callService(async () => {
      const res = await api.put<SaveNotificationsResponse>('/settings/voice-gateway', payload)
      return {
        applied: res.data?.applied,
        warning: res.data?.warning
      }
    })
  }
}
