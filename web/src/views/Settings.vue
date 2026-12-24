<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useSettingsStore } from '../stores/settings'
import PageHeader from '../components/PageHeader.vue'
import FieldRow from '../components/FieldRow.vue'
import { 
  Key24Regular, 
  Save24Regular,
  Server24Regular,
  Alert24Regular,
  Add20Regular,
  Delete20Regular,
  DocumentText24Regular,
  Call24Regular,
  ArrowSync24Regular
} from '@vicons/fluent'

const settingsStore = useSettingsStore()
const {
  systemInfo,
  loadingNotifications,
  savingNotifications,
  testingWebhook,
  testingEmail,
  changingPassword,
  passwordForm,
  telegramForm,
  webhookSettings,
  emailForm,
  voiceGatewayForm,
  voiceGatewayRunning,
  voiceGatewayRegistrations,
  voiceGatewayDevices,
  loadingVoiceGateway,
  savingVoiceGateway
} = storeToRefs(settingsStore)
const activeNotifyTab = ref('telegram')

const SIP_CODEC_OPTIONS = ['PCMU/8000', 'PCMA/8000']
const SIP_TRANSPORT_OPTIONS = [
  { label: 'UDP (推荐)', value: 'udp' },
  { label: 'TCP', value: 'tcp' },
  { label: 'TLS', value: 'tls' }
]

const sipRegistrationMap = computed(() => {
  const m: Record<string, typeof voiceGatewayRegistrations.value[number]> = {}
  for (const reg of voiceGatewayRegistrations.value) {
    m[reg.username] = reg
  }
  return m
})

async function loadVoiceGateway() {
  const result = await settingsStore.fetchVoiceGateway()
  if (!result.ok) {
    ElMessage.error(result.error.message || 'SIP 语音网关配置加载失败')
  }
}

async function saveVoiceGateway() {
  try {
    const result = await settingsStore.saveVoiceGatewayFromForm()
    if (!result.ok) throw new Error(result.error.message || 'SIP 配置保存失败')
    if (result.data.applied === false && result.data.warning) {
      ElMessage.warning(result.data.warning)
    } else {
      ElMessage.success('SIP 语音网关配置已保存并热重载')
    }
    await loadVoiceGateway()
  } catch (e: unknown) {
    ElMessage.error(e instanceof Error ? e.message : 'SIP 配置保存失败')
  }
}

function addSipUser() {
  const nextExt = 1001 + voiceGatewayForm.value.users.length
  const defaultDev = voiceGatewayDevices.value[0]?.id || ''
  voiceGatewayForm.value.users.push({
    username: String(nextExt),
    password: '',
    display_name: defaultDev ? (voiceGatewayDevices.value.find(d => d.id === defaultDev)?.name || `分机 ${nextExt}`) : `分机 ${nextExt}`,
    device_id: defaultDev
  })
}

function removeSipUser(index: number) {
  voiceGatewayForm.value.users.splice(index, 1)
}



const hasValidWebhookURLs = computed(() => {
  if (!Array.isArray(webhookSettings.value.urls)) {
    return false
  }
  return webhookSettings.value.urls.some((u) => String(u || '').trim().length > 0)
})

const hasValidEmailConfig = computed(() => {
  return !!(
    emailForm.value.smtp_host &&
    emailForm.value.smtp_port &&
    emailForm.value.username &&
    emailForm.value.password &&
    emailForm.value.from_address &&
    emailForm.value.to_addresses
  )
})


async function changePassword() {
  if (passwordForm.value.new_password !== passwordForm.value.confirm_password) {
    ElMessage.error('两次输入的新密码不一致')
    return
  }
  
  try {
     const result = await settingsStore.changePasswordFromForm()
     if (!result.ok) throw new Error(result.error.message || '更新失败')
     ElMessage.success('密码已更新')
     settingsStore.resetPasswordForm()
  } catch {
     ElMessage.error('失败：后端尚未实现该功能或请求失败')
  }
}

async function loadSystemInfo() {
  const result = await settingsStore.fetchSystemInfo()
  if (!result.ok) {
    console.error('系统信息读取失败', result.error)
  }
}


async function loadNotifications() {
  try {
    const result = await settingsStore.fetchNotifications()
    if (!result.ok) throw new Error(result.error.message || '通知配置加载失败')
    syncWebhookHeaderRowsFromSettings()
  } catch {
    ElMessage.error('通知配置加载失败')
  }
}

function openAPIDocs() {
  const docsURL = String(systemInfo.value.docs?.swagger_ui || '').trim()
  if (!docsURL) {
    ElMessage.warning('API 文档入口暂不可用')
    return
  }
  window.open(docsURL, '_blank', 'noopener,noreferrer')
}

async function saveNotifications() {
  try {
    const result = await settingsStore.saveNotificationsFromForms()
    if (!result.ok) throw new Error(result.error.message || '通知配置保存失败')
    const applied = result.data.applied
    const warning = result.data.warning
    if (applied === false && warning) {
      ElMessage.warning(warning)
    } else {
      ElMessage.success('通知配置已保存（已写入 config.yaml）')
    }
  } catch (e: unknown) {
    ElMessage.error(e instanceof Error ? e.message : '通知配置保存失败')
  }
}

async function testWebhookNotification() {
  try {
    const result = await settingsStore.testWebhookFromForm()
    if (!result.ok) {
      throw new Error(result.error.message || 'Webhook 测试失败')
    }
    const data = result.data
    if (data.ok) {
      ElMessage.success(data.message || '测试通知已发送')
      return
    }
    if (Array.isArray(data.failed_urls) && data.failed_urls.length > 0) {
      ElMessage.error(`${data.message}\n失败 URL: ${data.failed_urls.join(', ')}`)
      return
    }
    ElMessage.error(data.message || 'Webhook 测试失败')
  } catch (e: unknown) {
    ElMessage.error(e instanceof Error ? e.message : 'Webhook 测试失败')
  }
}

function addWebhookUrl() {
  if (!webhookSettings.value.urls) {
     webhookSettings.value.urls = []
  }
  webhookSettings.value.urls.push('')
}

function removeWebhookUrl(index: number) {
  webhookSettings.value.urls.splice(index, 1)
}

// 自定义请求头以「行」形式编辑（rows 为唯一编辑源），保存时单向回写为 map。
// 受保护的系统头由后端强制覆盖。
const PROTECTED_WEBHOOK_HEADERS = new Set(['content-type', 'x-vohive-signature'])
// 常用请求头预设，下拉可选；filterable + allow-create 也允许自行输入其它名称
const COMMON_WEBHOOK_HEADERS = [
  'Authorization',
  'X-Api-Key',
  'X-Auth-Token',
  'X-Webhook-Token',
  'X-Signature',
  'X-Request-Id',
  'Accept',
  'User-Agent'
]
// 每行带稳定 id，避免用数组下标作 v-for key 时，删除中间行后 el-select 复用实例残留选项
let webhookHeaderUid = 0
const webhookHeaderRows = ref<{ id: number; key: string; value: string }[]>([])

// 加载完成后调用，把已保存的 headers map 转换为可编辑的行
function syncWebhookHeaderRowsFromSettings() {
  const headers = webhookSettings.value.headers || {}
  webhookHeaderRows.value = Object.entries(headers).map(([key, value]) => ({
    id: webhookHeaderUid++,
    key,
    value: String(value ?? '')
  }))
}

// 行变化时单向回写为 map（丢弃空 key 与受保护头）。无反向 watch，故不会回环。
watch(
  webhookHeaderRows,
  (rows) => {
    const map: Record<string, string> = {}
    for (const row of rows) {
      const key = String(row.key || '').trim()
      if (!key || PROTECTED_WEBHOOK_HEADERS.has(key.toLowerCase())) continue
      map[key] = String(row.value ?? '')
    }
    webhookSettings.value.headers = map
  },
  { deep: true }
)

function addWebhookHeader() {
  webhookHeaderRows.value.push({ id: webhookHeaderUid++, key: '', value: '' })
}

function removeWebhookHeader(index: number) {
  webhookHeaderRows.value.splice(index, 1)
}


async function testEmailNotification() {
  try {
    const result = await settingsStore.testEmailFromForm()
    if (!result.ok) {
      throw new Error(result.error.message || 'Email 测试失败')
    }
    const data = result.data
    if (data.ok) {
      ElMessage.success(data.message || '测试邮件已发送')
      return
    }
    ElMessage.error(data.message || 'Email 测试失败')
  } catch (e: unknown) {
    ElMessage.error(e instanceof Error ? e.message : 'Email 测试失败')
  }
}



watch(() => emailForm.value.smtp_port, (newPort) => {
  if (Number(newPort) === 465) {
    emailForm.value.use_ssl = true
  }
})

onMounted(() => {
  loadNotifications()
  loadVoiceGateway()
  loadSystemInfo()
})

onBeforeUnmount(() => {
})
</script>

<template>
  <div class="max-w-5xl mx-auto">
    <PageHeader title="系统设置" subtitle="管理网关参数与运行信息" />

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-8">
      <!-- Security Card -->
      <div class="ui-card p-8 relative overflow-hidden group">
         <div class="absolute top-0 right-0 w-40 h-40 bg-indigo-500/5 rounded-bl-full -mr-10 -mt-10 transition-transform group-hover:scale-110"></div>
         
         <div class="flex items-center gap-3 mb-6 relative z-10">
            <div class="w-12 h-12 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
               <el-icon size="24"><Key24Regular /></el-icon>
            </div>
            <div>
               <h3 class="text-lg font-bold text-gray-800 dark:text-gray-100">安全</h3>
               <p class="text-xs text-gray-500">更新访问凭证</p>
            </div>
         </div>

         <div class="space-y-4 relative z-10">
             <div class="space-y-1">
                <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">当前密码</label>
                <el-input v-model="passwordForm.old_password" type="password" show-password placeholder="••••••••" size="large" />
             </div>
             <div class="space-y-1">
                <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">新密码</label>
                <el-input v-model="passwordForm.new_password" type="password" show-password placeholder="••••••••" size="large" />
             </div>
             <div class="space-y-1">
                <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">确认新密码</label>
                <el-input v-model="passwordForm.confirm_password" type="password" show-password placeholder="••••••••" size="large" />
             </div>
             
             <div class="pt-4">
                 <el-button type="primary" :loading="changingPassword" @click="changePassword" size="large" class="w-full !border-0">
                   <el-icon><Save24Regular /></el-icon>
                   更新凭证
                 </el-button>
             </div>
         </div>
      </div>

      <!-- System Info Card -->
      <div class="ui-card p-8 relative overflow-hidden group">
         <div class="absolute top-0 right-0 w-40 h-40 bg-green-500/5 rounded-bl-full -mr-10 -mt-10 transition-transform group-hover:scale-110"></div>

         <div class="flex items-center gap-3 mb-6 relative z-10">
            <div class="w-12 h-12 rounded-xl bg-green-50 dark:bg-green-500/10 flex items-center justify-center text-green-600 dark:text-green-400">
               <el-icon size="24"><Server24Regular /></el-icon>
            </div>
            <div>
               <h3 class="text-lg font-bold text-gray-800 dark:text-gray-100">系统信息</h3>
               <p class="text-xs text-gray-500">运行环境</p>
            </div>
         </div>

         <div class="space-y-4 text-sm relative z-10">
            <div class="p-3 bg-gray-50 dark:bg-white/5 rounded-lg">
              <FieldRow label="版本" :value="systemInfo.version" monospace>
                <div class="flex items-center justify-end gap-3">
                  <span>{{ systemInfo.version || 'Unknown' }}</span>
                </div>
              </FieldRow>
            </div>
            
            <div class="p-3 bg-gray-50 dark:bg-white/5 rounded-lg">
              <FieldRow label="构建时间" :value="systemInfo.build_time" monospace />
            </div>
            <div class="p-3 bg-gray-50 dark:bg-white/5 rounded-lg">
              <FieldRow label="配置路径" :value="systemInfo.config" monospace copyable />
            </div>
            <div class="p-3 bg-gray-50 dark:bg-white/5 rounded-lg">
              <FieldRow label="交流群" value="https://t.me/vohive" monospace copyable />
            </div>
            <div class="ui-panel-muted px-4 py-4">
              <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div class="min-w-0">
                  <div class="flex items-center gap-3">
                    <div class="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-500/10 flex items-center justify-center text-blue-600 dark:text-blue-400">
                      <el-icon size="18"><DocumentText24Regular /></el-icon>
                    </div>
                    <div>
                      <div class="text-sm font-bold text-gray-800 dark:text-gray-100">API 文档</div>
                      <div class="text-xs text-gray-500">打开后端直出的 OpenAPI 页面</div>
                    </div>
                  </div>

                </div>
                <el-button
                  type="primary"
                  class="self-start sm:self-center shrink-0 !border-0"
                  :disabled="!systemInfo.docs?.swagger_ui"
                  @click="openAPIDocs"
                >
                  <el-icon><DocumentText24Regular /></el-icon>
                  打开 API 文档
                </el-button>
              </div>
            </div>
         </div>
      </div>

      <div class="notify-card ui-card p-8 relative overflow-hidden group lg:col-span-2">
         <div class="absolute top-0 right-0 w-40 h-40 bg-purple-500/5 rounded-bl-full -mr-10 -mt-10 transition-transform group-hover:scale-110"></div>

         <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6 relative z-10">
            <div class="flex items-center gap-3">
               <div class="w-12 h-12 rounded-xl bg-purple-50 dark:bg-purple-500/10 flex items-center justify-center text-purple-600 dark:text-purple-400">
                  <el-icon size="24"><Alert24Regular /></el-icon>
               </div>
               <div>
                  <h3 class="text-lg font-bold text-gray-800 dark:text-gray-100">通知</h3>
                  <p class="text-xs text-gray-500">Telegram / Webhook / Email</p>
               </div>
            </div>
            <el-button type="primary" :loading="savingNotifications" :disabled="loadingNotifications" @click="saveNotifications" class="!border-0">
              <el-icon><Save24Regular /></el-icon>
              保存通知配置
            </el-button>
         </div>

         <div v-if="loadingNotifications" class="p-6 text-sm text-gray-500 dark:text-gray-400">正在加载通知配置…</div>

         <div v-else class="relative z-10 w-full overflow-hidden">
            <el-tabs v-model="activeNotifyTab" class="settings-notify-tabs">
              <!-- Telegram -->
              <el-tab-pane label="Telegram Bot" name="telegram" class="pt-2">
                <div class="flex items-center justify-between mb-4">
                  <div class="flex items-center gap-2">
                    <div class="font-bold text-gray-800 dark:text-gray-100">启用 Telegram 机器人</div>
                  </div>
                  <el-switch v-model="telegramForm.enabled" />
                </div>

                <div class="space-y-4">
                  <div class="space-y-1">
                    <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">Bot Token</label>
                    <el-input v-model="telegramForm.bot_token" :disabled="!telegramForm.enabled" placeholder="xxxx:yyyy" />
                  </div>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div class="space-y-1">
                      <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">Chat ID</label>
                      <el-input v-model="telegramForm.chat_id" :disabled="!telegramForm.enabled" type="number" inputmode="numeric" placeholder="例如 123456" />
                    </div>
                    <div class="space-y-1">
                      <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">Admin ID</label>
                      <el-input v-model="telegramForm.admin_id" :disabled="!telegramForm.enabled" type="number" inputmode="numeric" placeholder="例如 123456" />
                    </div>
                  </div>
                  <div class="space-y-1">
                    <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">TG API 反代（可选）</label>
                    <el-input v-model="telegramForm.base_url" :disabled="!telegramForm.enabled" placeholder="留空直连 api.telegram.org；需要反代时填写" />
                    <div class="text-[10px] text-gray-400 mt-1">反向代理地址 (例如 https://api.telegram.org/bot%s/%s)</div>
                  </div>
                  <div class="space-y-1">
                    <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">HTTP 代理（可选）</label>
                    <el-input v-model="telegramForm.proxy" :disabled="!telegramForm.enabled" placeholder="例如 http://127.0.0.1:7890" />
                    <div class="text-[10px] text-gray-400 mt-1">用于连接 API 服务器的 HTTP 代理</div>
                  </div>
                </div>
              </el-tab-pane>

                            <!-- Email -->
              <el-tab-pane label="Email" name="email" class="pt-2">
                <div class="flex items-center justify-between mb-4">
                  <div class="flex items-center gap-2">
                    <div class="font-bold text-gray-800 dark:text-gray-100">启用 Email 推送</div>
                  </div>
                  <div class="flex items-center gap-2">
                    <el-button
                      size="small"
                      type="primary"
                      plain
                      :loading="testingEmail"
                      :disabled="!emailForm.enabled || !hasValidEmailConfig"
                      @click="testEmailNotification"
                    >
                      测试通知
                    </el-button>
                    <el-switch v-model="emailForm.enabled" />
                  </div>
                </div>

                <div class="space-y-4">
                  <div class="grid grid-cols-1 sm:grid-cols-10 gap-4">
                    <div class="space-y-1 sm:col-span-5">
                      <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">SMTP 主机</label>
                      <el-input v-model="emailForm.smtp_host" :disabled="!emailForm.enabled" placeholder="smtp.example.com" />
                    </div>
                    <div class="space-y-1 sm:col-span-3">
                      <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">SMTP 端口</label>
                      <el-input v-model="emailForm.smtp_port" :disabled="!emailForm.enabled" type="number" inputmode="numeric" placeholder="465 / 587" />
                    </div>
                    <div class="space-y-1 sm:col-span-2">
                      <label class="text-xs font-bold text-gray-500 uppercase tracking-wider block">使用 SSL/TLS </label>
                      <div class="h-10 flex items-center">
                        <el-switch v-model="emailForm.use_ssl" :disabled="!emailForm.enabled" />
                      </div>
                    </div>
                  </div>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div class="space-y-1">
                      <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">用户名 (Username)</label>
                      <el-input v-model="emailForm.username" :disabled="!emailForm.enabled" placeholder="邮箱账号" />
                    </div>
                    <div class="space-y-1">
                      <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">密码 (Password)</label>
                      <el-input v-model="emailForm.password" :disabled="!emailForm.enabled" type="password" show-password placeholder="邮箱密码或授权码" />
                    </div>
                  </div>
                  <div class="space-y-1">
                    <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">发件人地址 (From)</label>
                    <el-input v-model="emailForm.from_address" :disabled="!emailForm.enabled" placeholder="例如 noreply@example.com" />
                  </div>
                  <div class="space-y-1">
                    <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">收件人地址 (To)</label>
                    <el-input v-model="emailForm.to_addresses" :disabled="!emailForm.enabled" placeholder="多个收件人请用英文逗号分隔" />
                  </div>
                </div>
              </el-tab-pane>

                            <!-- Webhook -->
              <el-tab-pane label="Webhook" name="webhook" class="pt-2">
                <div class="flex items-center justify-between mb-4">
                  <div class="flex items-center gap-2">
                    <div class="font-bold text-gray-800 dark:text-gray-100">启用 Webhook 推送</div>
                  </div>
                  <div class="flex items-center gap-2">
                    <el-button
                      size="small"
                      type="primary"
                      plain
                      :loading="testingWebhook"
                      :disabled="!webhookSettings.enabled || !hasValidWebhookURLs"
                      @click="testWebhookNotification"
                    >
                      测试通知
                    </el-button>
                    <el-switch v-model="webhookSettings.enabled" />
                  </div>
                </div>

                <div class="space-y-4">
                  <div class="space-y-2">
                    <div class="flex items-center justify-between">
                      <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">目标 URLs</label>
                      <el-button size="small" type="primary" plain @click="addWebhookUrl" :disabled="!webhookSettings.enabled">
                         <el-icon><Add20Regular /></el-icon>
                         <span class="ml-1">添加 URL</span>
                      </el-button>
                    </div>
                    
                    <div v-if="webhookSettings.urls && webhookSettings.urls.length === 0" class="text-xs text-gray-400 py-2 border border-dashed border-gray-200 dark:border-white/10 rounded-lg text-center bg-gray-50/30 dark:bg-white/5">
                      尚未配置任何 Webhook URL，点击右侧添加按钮。
                    </div>

                    <div v-for="(url, index) in webhookSettings.urls" :key="index" class="flex items-center gap-2">
                       <!-- 注意：el-input v-model="webhookSettings.urls[index]" 处理基本类型数组在 Vue3 中可能会有失去焦点问题。
                            但在这里作为简单的响应式数组依然可用，或者用更复杂的方式包裹。 -->
                       <el-input v-model="webhookSettings.urls[index]" :disabled="!webhookSettings.enabled" placeholder="https://..." class="flex-1" />
                       <el-button type="danger" plain @click="removeWebhookUrl(index)" :disabled="!webhookSettings.enabled">
                          <el-icon><Delete20Regular /></el-icon>
                       </el-button>
                    </div>
                  </div>

                  <div class="space-y-1">
                    <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">数字签名密钥 (Secret)</label>
                    <el-input v-model="webhookSettings.secret" :disabled="!webhookSettings.enabled" placeholder="用于 HMAC-SHA256 签名，选填" />
                    <div class="text-[10px] text-gray-400 mt-1">若配置，将通过请求头 X-Vohive-Signature 提供 payload 验证。</div>
                  </div>

                  <div class="space-y-2">
                    <div class="flex items-center justify-between">
                      <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">自定义请求头 (Headers)</label>
                      <el-button size="small" type="primary" plain @click="addWebhookHeader" :disabled="!webhookSettings.enabled">
                        <el-icon><Add20Regular /></el-icon>
                        <span class="ml-1">添加 Header</span>
                      </el-button>
                    </div>

                    <div v-if="webhookHeaderRows.length === 0" class="text-xs text-gray-400 py-2 border border-dashed border-gray-200 dark:border-white/10 rounded-lg text-center bg-gray-50/30 dark:bg-white/5">
                      尚未配置自定义请求头，例如 Authorization、X-Api-Key 等。
                    </div>

                    <div v-for="(row, index) in webhookHeaderRows" :key="row.id" class="flex items-center gap-2">
                      <el-select
                        v-model="row.key"
                        :disabled="!webhookSettings.enabled"
                        filterable
                        allow-create
                        default-first-option
                        placeholder="选择或输入 Header 名"
                        class="flex-1"
                      >
                        <el-option v-for="name in COMMON_WEBHOOK_HEADERS" :key="name" :label="name" :value="name" />
                      </el-select>
                      <el-input v-model="row.value" :disabled="!webhookSettings.enabled" placeholder="值，如 Bearer xxx" class="flex-1" />
                      <el-button type="danger" plain @click="removeWebhookHeader(index)" :disabled="!webhookSettings.enabled">
                        <el-icon><Delete20Regular /></el-icon>
                      </el-button>
                    </div>
                    <div class="text-[10px] text-gray-400 mt-1">
                      Content-Type 与 X-Vohive-Signature 为系统保留头，自定义同名头会被忽略。
                    </div>
                  </div>

                  <div class="space-y-1">
                    <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">文本模板 (Text Template)</label>
                    <el-input
                      v-model="webhookSettings.text_template"
                      :disabled="!webhookSettings.enabled"
                      type="textarea"
                      :rows="2"
                      placeholder="{{device_label}} {{text}}"
                    />
                    <div class="text-[10px] text-gray-400 mt-1">
                      支持占位符：<code v-pre>{{text}}</code>、<code v-pre>{{event}}</code>、<code v-pre>{{timestamp}}</code>、<code v-pre>{{device_id}}</code>、<code v-pre>{{device_name}}</code>、<code v-pre>{{device_label}}</code>。留空则直接发送原始 text。
                    </div>
                  </div>
                  
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div class="space-y-1">
                      <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">请求超时 (ms)</label>
                      <el-input-number v-model="webhookSettings.timeout_ms" :min="1000" :max="60000" :disabled="!webhookSettings.enabled" class="w-full !w-full" controls-position="right" />
                    </div>
                    <div class="space-y-1">
                      <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">最大重试次数</label>
                      <el-input-number v-model="webhookSettings.retry_max" :min="0" :max="10" :disabled="!webhookSettings.enabled" class="w-full !w-full" controls-position="right" />
                    </div>
                  </div>
                </div>
              </el-tab-pane>
            </el-tabs>
         </div>
      </div>

      <!-- SIP Voice Gateway Card -->
      <div class="ui-card p-8 relative overflow-hidden group lg:col-span-2">
         <div class="absolute top-0 right-0 w-40 h-40 bg-emerald-500/5 rounded-bl-full -mr-10 -mt-10 transition-transform group-hover:scale-110"></div>

         <div class="flex flex-wrap items-center justify-between gap-4 mb-6 relative z-10">
            <div class="flex items-center gap-3">
               <div class="w-12 h-12 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                  <el-icon size="24"><Call24Regular /></el-icon>
               </div>
               <div>
                  <div class="flex items-center gap-2">
                    <h3 class="text-lg font-bold text-gray-800 dark:text-gray-100">SIP 语音网关</h3>
                    <el-tag size="small" :type="voiceGatewayRunning ? 'success' : 'info'">
                      {{ voiceGatewayRunning ? `运行中 · ${voiceGatewayRegistrations.length} 在线` : '已停用' }}
                    </el-tag>
                  </div>
                  <p class="text-xs text-gray-500">内置 SIP Registrar 与 CS 域语音桥接，支持 Linphone 等软电话通过模组 USB 音频接打电话</p>
               </div>
            </div>

            <div class="flex items-center gap-2">
               <el-button size="default" :loading="loadingVoiceGateway" @click="loadVoiceGateway">
                 <el-icon class="mr-1"><ArrowSync24Regular /></el-icon>
                 刷新
               </el-button>
               <el-button type="primary" :loading="savingVoiceGateway" @click="saveVoiceGateway" class="!border-0">
                 <el-icon class="mr-1"><Save24Regular /></el-icon>
                 保存并应用
               </el-button>
            </div>
         </div>

         <div class="space-y-6 relative z-10" v-loading="loadingVoiceGateway">
            <div class="ui-panel-muted p-4 rounded-xl flex items-center justify-between">
              <div>
                <div class="text-sm font-bold text-gray-800 dark:text-gray-100">启用 SIP 语音网关</div>
                <div class="text-xs text-gray-500">开启后监听 SIP 端口，并将已识别 USB 音频（UAC）的模组桥接到对应分机</div>
              </div>
              <el-switch v-model="voiceGatewayForm.enabled" />
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div class="space-y-1">
                <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">监听地址 (Listen)</label>
                <el-input v-model="voiceGatewayForm.listen" :disabled="!voiceGatewayForm.enabled" placeholder="0.0.0.0:5060" />
              </div>
              <div class="space-y-1">
                <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">传输协议</label>
                <el-select v-model="voiceGatewayForm.transport" :disabled="!voiceGatewayForm.enabled" class="w-full">
                  <el-option v-for="opt in SIP_TRANSPORT_OPTIONS" :key="opt.value" :label="opt.label" :value="opt.value" />
                </el-select>
              </div>
              <div class="space-y-1">
                <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">认证域 (Realm)</label>
                <el-input v-model="voiceGatewayForm.realm" :disabled="!voiceGatewayForm.enabled" placeholder="vohive.local" />
              </div>
              <div class="space-y-1">
                <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">对外 IP (External IP)</label>
                <el-input v-model="voiceGatewayForm.external_ip" :disabled="!voiceGatewayForm.enabled" placeholder="例如 10.145.5.108" />
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div class="space-y-1">
                <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">RTP 起始端口</label>
                <el-input-number v-model="voiceGatewayForm.rtp_port_min" :min="1024" :max="65534" :disabled="!voiceGatewayForm.enabled" class="!w-full" controls-position="right" />
              </div>
              <div class="space-y-1">
                <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">RTP 结束端口</label>
                <el-input-number v-model="voiceGatewayForm.rtp_port_max" :min="1025" :max="65535" :disabled="!voiceGatewayForm.enabled" class="!w-full" controls-position="right" />
              </div>
              <div class="space-y-1">
                <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">音频编码 (Codecs)</label>
                <el-select v-model="voiceGatewayForm.codecs" :disabled="!voiceGatewayForm.enabled" multiple filterable allow-create default-first-option class="w-full" placeholder="PCMU/8000">
                  <el-option v-for="c in SIP_CODEC_OPTIONS" :key="c" :label="c" :value="c" />
                </el-select>
              </div>
            </div>

            <div class="space-y-3">
              <div class="flex items-center justify-between">
                <div>
                  <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">SIP 分机账号</label>
                  <div class="text-[11px] text-gray-400">每个分机绑定一个模组设备，软电话使用「用户名 + 密码 + 监听 IP:端口」注册</div>
                </div>
                <el-button size="small" type="primary" plain :disabled="!voiceGatewayForm.enabled" @click="addSipUser">
                  <el-icon><Add20Regular /></el-icon>
                  <span class="ml-1">添加分机</span>
                </el-button>
              </div>

              <div v-if="voiceGatewayForm.users.length === 0" class="text-xs text-gray-400 py-4 border border-dashed border-gray-200 dark:border-white/10 rounded-lg text-center bg-gray-50/30 dark:bg-white/5">
                尚未配置 SIP 分机，点击右侧「添加分机」创建。
              </div>

              <div v-for="(user, idx) in voiceGatewayForm.users" :key="idx" class="ui-panel-muted p-4 rounded-xl space-y-3">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2 min-w-0">
                    <span class="w-2 h-2 rounded-full shrink-0" :class="sipRegistrationMap[user.username] ? 'bg-green-500' : 'bg-gray-300'" />
                    <span class="text-sm font-bold text-gray-800 dark:text-gray-100 truncate">分机 {{ user.username || `#${idx + 1}` }}</span>
                    <el-tag v-if="sipRegistrationMap[user.username]" size="small" type="success">
                      已注册 · {{ sipRegistrationMap[user.username].user_agent || sipRegistrationMap[user.username].contact_uri }}
                    </el-tag>
                    <el-tag v-else size="small" type="info">离线</el-tag>
                  </div>
                  <el-button size="small" type="danger" plain :disabled="!voiceGatewayForm.enabled" @click="removeSipUser(idx)">
                    <el-icon><Delete20Regular /></el-icon>
                  </el-button>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div class="space-y-1">
                    <label class="text-[11px] font-bold text-gray-500">用户名 (分机号)</label>
                    <el-input v-model="user.username" :disabled="!voiceGatewayForm.enabled" placeholder="例如 1001" />
                  </div>
                  <div class="space-y-1">
                    <label class="text-[11px] font-bold text-gray-500">密码</label>
                    <el-input v-model="user.password" :disabled="!voiceGatewayForm.enabled" type="password" show-password placeholder="SIP 注册密码" />
                  </div>
                  <div class="space-y-1">
                    <label class="text-[11px] font-bold text-gray-500">显示名称</label>
                    <el-input v-model="user.display_name" :disabled="!voiceGatewayForm.enabled" placeholder="例如 Quectel-EC20F" />
                  </div>
                  <div class="space-y-1">
                    <label class="text-[11px] font-bold text-gray-500">绑定模组设备</label>
                    <el-select v-model="user.device_id" :disabled="!voiceGatewayForm.enabled" filterable allow-create class="w-full" placeholder="选择模组">
                      <el-option
                        v-for="dev in voiceGatewayDevices"
                        :key="dev.id"
                        :label="dev.audio_device ? `${dev.name} (${dev.id} · ${dev.audio_device})` : `${dev.name} (${dev.id} · 无声卡)`"
                        :value="dev.id"
                      />
                    </el-select>
                  </div>
                </div>
              </div>
            </div>
         </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
:deep(.notify-card .el-input-number) {
  width: 100%;
}
:deep(.settings-notify-tabs) {
  border: none;
  background: transparent;
}
:deep(.settings-notify-tabs .el-tabs__header) {
  margin-bottom: 24px;
  background-color: var(--el-fill-color-light);
  border-radius: 12px;
  border-bottom: none;
  display: inline-flex;
  padding: 4px;
}
:deep(.settings-notify-tabs .el-tabs__nav-wrap::after) {
  display: none;
}
:deep(.settings-notify-tabs .el-tabs__active-bar) {
  display: none;
}
:deep(.settings-notify-tabs .el-tabs__item) {
  height: 38px;
  line-height: 38px;
  padding: 0 20px !important;
  border-radius: 8px;
  margin-right: 4px;
  color: var(--el-text-color-regular);
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  font-weight: 500;
}
:deep(.settings-notify-tabs .el-tabs__item:last-child) {
  margin-right: 0;
}
:deep(.settings-notify-tabs .el-tabs__item:hover) {
  color: var(--el-color-primary);
}
:deep(.settings-notify-tabs .el-tabs__item.is-active) {
  background-color: var(--el-bg-color);
  color: var(--el-color-primary);
  font-weight: 600;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.05), 0 2px 8px rgba(0, 0, 0, 0.03);
}
</style>
