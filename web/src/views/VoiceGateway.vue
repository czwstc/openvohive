<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { storeToRefs } from 'pinia'
import { ElMessage } from 'element-plus'
import PageHeader from '../components/PageHeader.vue'
import { usePollingScheduler } from '../composables/usePollingScheduler'
import { useSettingsStore } from '../stores/settings'
import {
  Save24Regular,
  Add20Regular,
  Delete20Regular,
  Call24Regular,
  ArrowSync24Regular
} from '@vicons/fluent'

const settingsStore = useSettingsStore()
const {
  voiceGatewayForm,
  voiceGatewayRunning,
  voiceGatewayRegistrations,
  voiceGatewayDevices,
  loadingVoiceGateway,
  savingVoiceGateway
} = storeToRefs(settingsStore)

const SIP_CODEC_OPTIONS = ['PCMU/8000', 'PCMA/8000']
const SIP_TRANSPORT_OPTIONS = [
  { label: 'UDP (推荐)', value: 'udp' },
  { label: 'TCP', value: 'tcp' },
  { label: 'TLS', value: 'tls' }
]

const sipRegistrationMap = computed(() => {
  const m: Record<string, (typeof voiceGatewayRegistrations.value)[number]> = {}
  for (const reg of voiceGatewayRegistrations.value) {
    m[reg.username] = reg
  }
  return m
})

async function loadVoiceGateway(opts: { silent?: boolean } = {}) {
  const result = await settingsStore.fetchVoiceGateway()
  if (!result.ok && !opts.silent) {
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
    await loadVoiceGateway({ silent: true })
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
    display_name: defaultDev
      ? voiceGatewayDevices.value.find((d) => d.id === defaultDev)?.name || `分机 ${nextExt}`
      : `分机 ${nextExt}`,
    device_id: defaultDev
  })
}

function removeSipUser(index: number) {
  voiceGatewayForm.value.users.splice(index, 1)
}

onMounted(() => {
  loadVoiceGateway()
})

const pollEnabled = computed(() => !loadingVoiceGateway.value && !savingVoiceGateway.value)
usePollingScheduler(() => loadVoiceGateway({ silent: true }), 15000, {
  enabled: pollEnabled,
  maxIntervalMs: 60000,
  backgroundIntervalMs: 30000
})
</script>

<template>
  <div class="max-w-6xl mx-auto">
    <PageHeader title="SIP 语音网关" subtitle="管理内置 SIP Registrar、软电话分机账号与模组 CS 域语音桥接" />

    <div class="ui-card p-6 sm:p-8 relative overflow-hidden">
      <div class="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div class="flex items-center gap-3">
          <div class="w-11 h-11 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-lg shadow-emerald-500/20">
            <el-icon size="22"><Call24Regular /></el-icon>
          </div>
          <div>
            <div class="flex items-center gap-2">
              <h3 class="text-lg font-bold text-gray-800 dark:text-gray-100">SIP 服务配置</h3>
              <el-tag size="small" :type="voiceGatewayRunning ? 'success' : 'info'">
                {{ voiceGatewayRunning ? `运行中 · ${voiceGatewayRegistrations.length} 在线` : '已停用' }}
              </el-tag>
            </div>
            <p class="text-xs text-gray-500">支持 Linphone 等标准 SIP 软电话，通过模组 USB 音频（UAC）接打电话</p>
          </div>
        </div>

        <div class="flex items-center gap-2">
          <el-button :loading="loadingVoiceGateway" @click="loadVoiceGateway()">
            <el-icon class="mr-1"><ArrowSync24Regular /></el-icon>
            刷新
          </el-button>
          <el-button type="primary" :loading="savingVoiceGateway" @click="saveVoiceGateway" class="!border-0">
            <el-icon class="mr-1"><Save24Regular /></el-icon>
            保存并应用
          </el-button>
        </div>
      </div>

      <div class="space-y-6" v-loading="loadingVoiceGateway && voiceGatewayDevices.length === 0">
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
              <div class="text-[11px] text-gray-400">每个分机绑定一个模组设备，软电话使用「用户名 + 密码 + 服务器 IP:端口」注册</div>
            </div>
            <el-button size="small" type="primary" plain :disabled="!voiceGatewayForm.enabled" @click="addSipUser">
              <el-icon><Add20Regular /></el-icon>
              <span class="ml-1">添加分机</span>
            </el-button>
          </div>

          <div v-if="voiceGatewayForm.users.length === 0" class="text-xs text-gray-400 py-6 border border-dashed border-gray-200 dark:border-white/10 rounded-xl text-center bg-gray-50/30 dark:bg-white/5">
            尚未配置 SIP 分机，点击右侧「添加分机」创建。
          </div>

          <div v-for="(user, idx) in voiceGatewayForm.users" :key="idx" class="ui-panel-muted p-4 rounded-xl space-y-3">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0 flex-wrap">
                <span class="w-2.5 h-2.5 rounded-full shrink-0" :class="sipRegistrationMap[user.username] ? 'bg-green-500' : 'bg-gray-300'" />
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
</template>
