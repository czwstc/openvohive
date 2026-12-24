<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { ElMessage, ElMessageBox } from 'element-plus'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import ListSkeleton from '../components/ListSkeleton.vue'
import ErrorState from '../components/ErrorState.vue'
import { usePollingScheduler } from '../composables/usePollingScheduler'
import { useProxyStore } from '../stores/proxy'
import type { ProxyInstance, ProxyDevice, ProxyMode } from '../types/api'
import { toAppError } from '../services/http'
import {
  Add24Regular,
  Play24Regular,
  Stop24Regular,
  ArrowSync24Regular,
  Edit24Regular,
  Delete24Regular,
  Router24Regular
} from '@vicons/fluent'

const proxyStore = useProxyStore()
const { statusMap } = storeToRefs(proxyStore)

const initialLoading = ref(true)
const refreshing = ref(false)
const loadError = ref<{ message: string; status?: number } | null>(null)
const instances = ref<ProxyInstance[]>([])
const devices = ref<ProxyDevice[]>([])
const saving = ref(false)

const drawerOpen = ref(false)
const editingInstance = ref<ProxyInstance | null>(null)
const instanceForm = ref<ProxyInstance>({
  id: '',
  name: '',
  device_id: '',
  enabled: true,
  mode: 'socks5',
  listen_addr: '0.0.0.0',
  listen_port: 1080,
  auth_enabled: false,
  username: '',
  password: ''
})

const modeOptions: Array<{ label: string; value: ProxyMode }> = [
  { label: 'SOCKS5', value: 'socks5' },
  { label: 'HTTP', value: 'http' }
]

const instancesWithStatus = computed(() => {
  return instances.value.map((inst) => ({
    ...inst,
    status: statusMap.value[inst.id] || { id: inst.id, running: false }
  }))
})

watch(
  () => instanceForm.value.auth_enabled,
  (enabled) => {
    if (!enabled) {
      instanceForm.value.username = ''
      instanceForm.value.password = ''
    }
  }
)

function formatModeLabel(mode?: string) {
  return String(mode || 'socks5').toUpperCase()
}

function deviceLabel(deviceId: string) {
  const d = devices.value.find((item) => item.id === deviceId)
  if (!d) return deviceId
  return d.interface ? `${d.name} (${d.interface})` : d.name
}

async function fetchOverview(opts: { silent?: boolean; initial?: boolean } = {}) {
  const isInitial = opts.initial === true
  const silent = opts.silent === true
  if (isInitial) {
    initialLoading.value = true
  } else if (!silent) {
    refreshing.value = true
  }
  loadError.value = null

  try {
    const result = await proxyStore.fetchOverview()
    if (!result.ok) throw new Error(result.error.message)
    instances.value = proxyStore.instances.map((inst) => ({
      ...inst,
      mode: inst.mode || 'socks5'
    }))
    devices.value = proxyStore.devices
  } catch (e: unknown) {
    const err = toAppError(e)
    loadError.value = {
      message: err.message || '加载代理配置失败',
      status: err.status
    }
  } finally {
    if (isInitial) {
      initialLoading.value = false
    } else if (!silent) {
      refreshing.value = false
    }
  }
}

async function saveConfig() {
  saving.value = true
  try {
    const result = await proxyStore.saveConfig(instances.value)
    if (!result.ok) throw new Error(result.error.message || '保存失败')
    if (result.data?.applied === false && result.data?.warning) {
      ElMessage.warning(`配置已保存，但应用存在警告：${result.data.warning}`)
    } else {
      ElMessage.success('配置已保存并应用')
    }
    await fetchOverview()
  } catch (e: unknown) {
    const err = toAppError(e)
    ElMessage.error(err.message || '保存失败')
  } finally {
    saving.value = false
  }
}

async function startInstance(id: string) {
  try {
    const result = await proxyStore.startInstance(id)
    if (!result.ok) throw new Error(result.error.message || '启动失败')
    ElMessage.success('已启动')
    await fetchOverview()
  } catch (e: unknown) {
    const err = toAppError(e)
    ElMessage.error(err.message || '启动失败')
  }
}

async function stopInstance(id: string) {
  try {
    const result = await proxyStore.stopInstance(id)
    if (!result.ok) throw new Error(result.error.message || '停止失败')
    ElMessage.success('已停止')
    await fetchOverview()
  } catch (e: unknown) {
    const err = toAppError(e)
    ElMessage.error(err.message || '停止失败')
  }
}

async function restartInstance(id: string) {
  try {
    const result = await proxyStore.restartInstance(id)
    if (!result.ok) throw new Error(result.error.message || '重启失败')
    ElMessage.success('已重启')
    await fetchOverview()
  } catch (e: unknown) {
    const err = toAppError(e)
    ElMessage.error(err.message || '重启失败')
  }
}

function resetForm() {
  instanceForm.value = {
    id: '',
    name: '',
    device_id: devices.value[0]?.id || '',
    enabled: true,
    mode: 'socks5',
    listen_addr: '0.0.0.0',
    listen_port: 1080,
    auth_enabled: false,
    username: '',
    password: ''
  }
}

async function openDrawer(inst?: ProxyInstance) {
  if (!inst) {
    editingInstance.value = null
    resetForm()
    instanceForm.value.id = `proxy-${Date.now()}`
    instanceForm.value.listen_port = 10800 + instances.value.length
    drawerOpen.value = true
    return
  }

  editingInstance.value = inst
  instanceForm.value = { ...inst, mode: inst.mode || 'socks5' }
  drawerOpen.value = true

  try {
    const result = await proxyStore.fetchInstance(inst.id)
    if (result.ok) {
      instanceForm.value = { ...result.data, mode: result.data.mode || 'socks5' }
    }
  } catch {
    ElMessage.warning('读取完整实例配置失败，已使用概览数据')
  }
}

async function saveForm() {
  const form = { ...instanceForm.value }

  if (!form.id) {
    ElMessage.warning('实例 ID 不能为空')
    return
  }
  if (!form.device_id) {
    ElMessage.warning('必须绑定设备')
    return
  }
  if (form.mode !== 'socks5' && form.mode !== 'http') {
    ElMessage.warning('代理模式仅支持 SOCKS5 或 HTTP')
    return
  }
  if (form.listen_port <= 0 || form.listen_port > 65535) {
    ElMessage.warning('监听端口无效')
    return
  }
  if (!form.listen_addr) {
    form.listen_addr = '0.0.0.0'
  }

  if (form.auth_enabled) {
    form.username = (form.username || '').trim()
    form.password = (form.password || '').trim()
    if (!form.username || !form.password) {
      ElMessage.warning('启用认证时必须填写用户名和密码')
      return
    }
  } else {
    form.username = ''
    form.password = ''
  }

  if (editingInstance.value) {
    const idx = instances.value.findIndex((i) => i.id === editingInstance.value!.id)
    if (idx >= 0) {
      instances.value[idx] = form
    }
  } else {
    if (instances.value.some((i) => i.id === form.id)) {
      ElMessage.warning('实例 ID 已存在')
      return
    }
    instances.value.push(form)
  }

  drawerOpen.value = false
  await saveConfig()
}

async function deleteInstance(id: string) {
  const confirmed = await ElMessageBox.confirm(`确认删除代理实例 ${id}？`, '删除确认', {
    confirmButtonText: '删除',
    cancelButtonText: '取消',
    type: 'warning'
  })
    .then(() => true)
    .catch(() => false)

  if (!confirmed) return
  instances.value = instances.value.filter((i) => i.id !== id)
  await saveConfig()
}

onMounted(() => {
  fetchOverview({ initial: true })
})

const pollEnabled = computed(() => !initialLoading.value)
usePollingScheduler(() => fetchOverview({ silent: true }), 10000, {
  enabled: pollEnabled,
  maxIntervalMs: 60000,
  backgroundIntervalMs: 30000
})
</script>

<template>
  <div class="max-w-7xl mx-auto">
    <PageHeader title="代理管理" subtitle="管理基于蜂窝网卡出口的本地 SOCKS5 / HTTP 代理实例" />

    <ErrorState
      v-if="loadError"
      class="mb-6"
      title="加载代理配置失败"
      :message="loadError.message"
      :status-code="loadError.status"
      retry-text="重试"
      @retry="fetchOverview"
    />

    <div class="ui-card p-6">
      <div class="flex items-center justify-between mb-4">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-gradient-to-br from-[#5b5bd6] to-[#4a4ac2] text-white flex items-center justify-center shadow-lg shadow-indigo-500/25">
            <el-icon size="20"><Router24Regular /></el-icon>
          </div>
          <div>
            <div class="text-lg font-bold text-gray-900 dark:text-white">本地出站实例</div>
            <div class="text-xs text-gray-500">每个实例绑定指定模组的物理网络接口（SO_BINDTODEVICE），供局域网设备通过蜂窝网络上网</div>
          </div>
        </div>
        <div class="flex items-center gap-2">
          <el-button :loading="refreshing" @click="fetchOverview()">
            <el-icon class="mr-1"><ArrowSync24Regular /></el-icon>
            刷新
          </el-button>
          <el-button type="primary" @click="openDrawer()" class="!border-0">
            <el-icon class="mr-1.5"><Add24Regular /></el-icon>
            <span>新增实例</span>
          </el-button>
        </div>
      </div>

      <ListSkeleton v-if="initialLoading && instances.length === 0" :rows="3" />

      <EmptyState v-else-if="instances.length === 0" title="暂无代理实例" subtitle="点击「新增实例」创建 SOCKS5 或 HTTP 代理并绑定蜂窝设备" />

      <div v-else class="space-y-3">
        <div
          v-for="inst in instancesWithStatus"
          :key="inst.id"
          class="ui-panel-muted p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
        >
          <div class="flex items-center gap-3 min-w-0">
            <span class="w-2.5 h-2.5 rounded-full shrink-0" :class="inst.status.running ? 'bg-green-500' : 'bg-gray-300'" />
            <div class="min-w-0">
              <div class="font-bold text-gray-900 dark:text-white truncate">{{ inst.name || inst.id }}</div>
              <div class="text-xs text-gray-500 mt-0.5 truncate">
                {{ formatModeLabel(inst.mode) }} · <span class="font-mono">{{ inst.listen_addr }}:{{ inst.listen_port }}</span> · 绑定: {{ deviceLabel(inst.device_id) }}
              </div>
              <div v-if="inst.status.last_error" class="text-xs text-red-500 mt-1 truncate">
                {{ inst.status.last_error }}
              </div>
            </div>
          </div>

          <div class="flex items-center gap-2 shrink-0 flex-wrap">
            <el-tag size="small" :type="inst.enabled ? 'success' : 'info'">
              {{ inst.enabled ? '启用' : '禁用' }}
            </el-tag>
            <el-tag size="small" :type="inst.status.running ? 'success' : 'danger'">
              {{ inst.status.running ? '运行中' : '已停止' }}
            </el-tag>
            <el-tag size="small" type="info">
              {{ formatModeLabel(inst.mode) }}
            </el-tag>
            <el-tag size="small" :type="inst.auth_enabled ? 'warning' : 'info'">
              {{ inst.auth_enabled ? '账号认证' : '免认证' }}
            </el-tag>

            <el-button-group class="ml-2">
              <el-button v-if="!inst.status.running" size="small" :disabled="!inst.enabled" @click="startInstance(inst.id)">
                <el-icon><Play24Regular /></el-icon>
              </el-button>
              <el-button v-if="inst.status.running" size="small" @click="stopInstance(inst.id)">
                <el-icon><Stop24Regular /></el-icon>
              </el-button>
              <el-button size="small" @click="restartInstance(inst.id)" :disabled="!inst.enabled">
                <el-icon><ArrowSync24Regular /></el-icon>
              </el-button>
            </el-button-group>

            <el-button size="small" @click="openDrawer(inst)">
              <el-icon><Edit24Regular /></el-icon>
            </el-button>
            <el-button size="small" type="danger" @click="deleteInstance(inst.id)">
              <el-icon><Delete24Regular /></el-icon>
            </el-button>
          </div>
        </div>
      </div>
    </div>

    <el-drawer v-model="drawerOpen" :title="editingInstance ? '编辑代理实例' : '新增代理实例'" size="520px">
      <div class="space-y-6 pb-6">
        <div class="space-y-4">
          <div class="flex items-center gap-2 pb-2 border-b border-gray-100 dark:border-gray-800">
            <div class="w-1 h-4 bg-indigo-500 rounded-full"></div>
            <h3 class="text-sm font-bold text-gray-900 dark:text-gray-100">基础设置</h3>
          </div>

          <div class="grid grid-cols-2 gap-4">
            <div class="space-y-1">
              <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">实例 ID</label>
              <el-input v-model="instanceForm.id" :disabled="!!editingInstance" placeholder="唯一标识" />
            </div>
            <div class="space-y-1">
              <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">名称</label>
              <el-input v-model="instanceForm.name" placeholder="显示名称" />
            </div>
          </div>

          <div class="space-y-1">
            <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">绑定设备（必填）</label>
            <el-select v-model="instanceForm.device_id" placeholder="选择设备" class="w-full">
              <el-option
                v-for="d in devices"
                :key="d.id"
                :label="d.interface ? `${d.name} (${d.interface})` : `${d.name} (未就绪)`"
                :value="d.id"
              />
            </el-select>
          </div>

          <div class="space-y-1">
            <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">代理模式</label>
            <el-select v-model="instanceForm.mode" placeholder="选择代理模式" class="w-full">
              <el-option
                v-for="opt in modeOptions"
                :key="opt.value"
                :label="opt.label"
                :value="opt.value"
              />
            </el-select>
          </div>

          <div class="grid grid-cols-2 gap-4">
            <div class="space-y-1">
              <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">监听地址</label>
              <el-input v-model="instanceForm.listen_addr" placeholder="0.0.0.0" />
            </div>
            <div class="space-y-1">
              <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">监听端口</label>
              <el-input-number v-model="instanceForm.listen_port" :min="1" :max="65535" class="!w-full" />
            </div>
          </div>

          <div class="ui-panel-muted p-3 flex items-center justify-between rounded-lg">
            <div>
              <div class="text-sm font-bold text-gray-800 dark:text-gray-100">启用实例</div>
              <div class="text-xs text-gray-500">禁用后实例不会自动启动</div>
            </div>
            <el-switch v-model="instanceForm.enabled" />
          </div>
        </div>

        <div class="space-y-4">
          <div class="flex items-center gap-2 pb-2 border-b border-gray-100 dark:border-gray-800">
            <div class="w-1 h-4 bg-amber-500 rounded-full"></div>
            <h3 class="text-sm font-bold text-gray-900 dark:text-gray-100">认证设置</h3>
          </div>

          <div class="ui-panel-muted p-3 flex items-center justify-between rounded-lg">
            <div>
              <div class="text-sm font-bold text-gray-800 dark:text-gray-100">启用账号认证</div>
              <div class="text-xs text-gray-500">关闭后将允许局域网免认证连接</div>
            </div>
            <el-switch v-model="instanceForm.auth_enabled" />
          </div>

          <div v-if="instanceForm.auth_enabled" class="grid grid-cols-2 gap-4">
            <div class="space-y-1">
              <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">用户名</label>
              <el-input v-model="instanceForm.username" placeholder="代理用户名" />
            </div>
            <div class="space-y-1">
              <label class="text-xs font-bold text-gray-500 uppercase tracking-wider">密码</label>
              <el-input v-model="instanceForm.password" type="password" show-password placeholder="代理密码" />
            </div>
          </div>
        </div>
      </div>

      <template #footer>
        <div class="flex justify-end gap-2">
          <el-button @click="drawerOpen = false">取消</el-button>
          <el-button type="primary" :loading="saving" @click="saveForm">保存并应用</el-button>
        </div>
      </template>
    </el-drawer>
  </div>
</template>
