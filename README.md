# OpenVoHive (Private LAN & Local AI Gateway)

[![Go](https://img.shields.io/badge/Go-1.26%2B-00ADD8?logo=go)](go.mod)
[![Vue 3](https://img.shields.io/badge/Vue-3-42b883?logo=vue.js)](web/package.json)
[![License](https://img.shields.io/badge/License-PolyForm--Noncommercial--1.0.0-blue.svg)](LICENSE)

面向个人内网环境的 **4G/LTE/5G 蜂窝模组综合网关**（基于 Quectel EC20 / EC25 等高通模组），整合了 **SIP/RTP 双向语音通话、短信收发与 Webhook 推送、基于蜂窝网卡的局域网 HTTP/SOCKS5 代理、eSIM 管理与 AT/USSD 控制**。

本仓库作为**私有内网自用版本**维护，重点服务于 **本地 AI Agent / 自动化工作流集成**，为本地大模型与语音/工具 Agent 提供真实电话号码的语音通道、短信接码与回复通道，以及独立蜂窝 IP 出口。

> **Fork 与许可说明**：本项目基于 [openvohive/openvohive](https://github.com/openvohive/openvohive)（fork 自 [iniwex5/vohive](https://github.com/iniwex5/vohive)）二次整合，已彻底移除原闭源 VoWiFi 依赖，合入并完善了 SIP 语音网关（含独立 Web 管理页与热重载）和开源 HTTP/SOCKS5 出站代理引擎。源码遵循原项目 [PolyForm Noncommercial License 1.0.0](LICENSE)（仅限个人非商业使用）。

---

## 目录

- [核心能力与架构](#核心能力与架构)
- [本地 AI 集成指南](#本地-ai-集成指南)
  - [1. API 鉴权与 OpenAPI 文档](#1-api-鉴权与-openapi-文档)
  - [2. AI 语音通话集成（SIP + RTP）](#2-ai-语音通话集成sip--rtp)
  - [3. AI 短信收发集成（REST API + Webhook）](#3-ai-短信收发集成rest-api--webhook)
  - [4. AI 独立蜂窝出口（SOCKS5 / HTTP 代理）](#4-ai-独立蜂窝出口socks5--http-代理)
  - [5. 常用 REST API 速查](#5-常用-rest-api-速查)
- [完整依赖清单](#完整依赖清单)
  - [硬件与模组要求](#硬件与模组要求)
  - [Linux 运行时依赖（关键）](#linux-运行时依赖关键)
  - [编译环境依赖](#编译环境依赖)
  - [Go 后端核心依赖](#go-后端核心依赖)
  - [Web 前端核心依赖](#web-前端核心依赖)
- [模组准备与部署配置指南](#模组准备与部署配置指南)
  - [1. 新模组首次接入检查（Quectel EC20F 实测）](#1-新模组首次接入检查quectel-ec20f-实测)
  - [2. 禁用 ModemManager 避免端口冲突](#2-禁用-modemmanager-避免端口冲突)
  - [3. config.yaml 完整配置示例](#3-configyaml-完整配置示例)
  - [4. 编译与跨平台交叉编译](#4-编译与跨平台交叉编译)
  - [5. systemd 服务部署](#5-systemd-服务部署)
- [常见问题排查](#常见问题排查)
- [参考链接](#参考链接)

---

## 核心能力与架构

```text
                       ┌──────────────────────────────────────────────┐
                       │                 OpenVoHive                   │
  Web UI (:7575) ◄────►│  Gin API + SQLite (vohive.db) + SSE 日志     │
  Local AI / Bot ◄────►│  REST API / Webhook / Telegram / Email       │
  SIP Agent/Phone◄────►│  SIP Registrar (:5060) + ALSA↔RTP Bridge     │
  LAN Client/AI  ◄────►│  SOCKS5 (:1080) / HTTP (:8080) 代理引擎       │
                       └──────────┬─────────────┬─────────────┬───────┘
                                  │             │             │
                          /dev/ttyUSB2     hw:1,0 (UAC)   /dev/cdc-wdm0
                          (AT + URC)      (arecord/aplay)  (QMI + wwan)
                                  └─────────────┴─────────────┘
                                       Quectel EC20F 4G 模组
```

| 模块 | 能力说明 | Web 入口 |
| --- | --- | --- |
| **设备管理** | USB 热插拔自动发现、多模组状态/信号/运营商监控、AT 终端、USSD、飞行模式、数据网络开关、eSIM Profile 管理 | `/#/devices` |
| **短信中心** | AT/QMI 短信收发、长短信自动重组、联系人会话管理、SQLite 持久化、实时通知推送 | `/#/sms` |
| **SIP 语音网关** | 内置 SIP Registrar（UDP/TCP）、CS 域/VoLTE 通话桥接、ALSA UAC ↔ G.711 μ-law (PCMU/8000) RTP 双向媒体、Web 热重载配置 | `/#/sip` |
| **代理管理** | 多实例 SOCKS5 / HTTP 代理、基于 `SO_BINDTODEVICE` 强绑定蜂窝网卡出口、可选账号认证、实例启停与状态监控 | `/#/proxy` |
| **通知与设置** | Webhook（HMAC-SHA256 签名 + 自定义 Header + 模板）、Telegram Bot、Email SMTP、管理员密码管理 | `/#/settings` |

---

## 本地 AI 集成指南

本仓库设计为内网单二进制服务，AI Agent 可以通过 **REST API + Webhook + SIP/RTP + SOCKS5/HTTP Proxy** 四种标准协议直接集成，无需修改 VoHive 核心代码。

### 1. API 鉴权与 OpenAPI 文档

- **Swagger UI**：`http://<VoHive_IP>:7575/api/docs`
- **OpenAPI Schema**（可直接喂给 AI / MCP 生成工具）：
  - `GET /api/openapi.json`
  - `GET /api/openapi.yaml`
- **获取 Bearer Token**（有效期 30 天，HMAC 签发，重启不失效除非改密码）：

```bash
TOKEN=$(curl -sS -X POST http://<VoHive_IP>:7575/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"your-password"}' | jq -r .token)
```

后续请求在 Header 中携带 `Authorization: Bearer $TOKEN`。

---

### 2. AI 语音通话集成（SIP + RTP）

OpenVoHive 内建标准 SIP Registrar，与模组的 USB Audio (UAC) 声卡做双向 PCM ↔ RTP 桥接。本地语音 AI（例如 **LiveKit SIP + Agents**、**Pipecat**、**Asterisk/FreeSWITCH + Realtime API**，或自研 Python/Go SIP UAC）只需作为一个标准 SIP 分机注册进来即可打通真实手机网络：

- **媒体规格**：`PCMU/8000`（G.711 μ-law，Payload Type `0`，8kHz 单声道，20ms / 160 bytes 每包）。
- **配置入口**：Web 左侧 **「SIP 语音网关」**（`/#/sip`）或 `PUT /api/settings/voice-gateway`（支持热重载）。
- **AI 主动外呼流程**：
  1. AI SIP 客户端使用分机号（如 `1001`）向 `<VoHive_IP>:5060` 完成 `REGISTER`（MD5 Digest 鉴权）。
  2. 发送 `INVITE sip:<被叫号码>@<VoHive_IP>`（SDP 携带 `PCMU/8000`）。
  3. VoHive 自动确认 `AT+QPCMV=1,2` 并执行 `ATD<号码>;`，回复 `180 Ringing`。
  4. 通过 `AT+CLCC` 轮询检测到对端接听后，VoHive 回复 `200 OK`（携带本地 RTP 端口）并启动 `arecord/aplay` 双向音频桥接。
  5. AI 客户端直接收发 PCMU RTP 流（对接本地 Whisper/FunASR → LLM → CosyVoice/Kokoro/Edge-TTS 或端到端语音模型）。
  6. 任意一方发送 `BYE` 或蜂窝侧 `NO CARRIER` 自动清理挂断。
- **AI 自动接听来电流程**：
  1. **重要**：内网无 APNs/FCM 推送时，AI SIP 客户端必须**保持 `REGISTER` 在线并定期续租**。
  2. 外部来电时，模组上报 `RING` + `+CLIP`（主叫号码）→ VoHive 立即向绑定该设备的在线 SIP 分机发起 `INVITE`（`From: <主叫号码>@cscall.vohive`）。若 3 秒内无 `+CLIP`，则以 `Unknown` 发起；若客户端不在线，VoHive 最多等待 **30 秒**，超时自动 `ATH` 挂断。
  3. AI 回复 `200 OK`（携带 RTP SDP）→ VoHive 回 `ACK`、下发 `AT+QPCMV=1,2` 与 `ATA` 接听并建立双向 RTP 语音通道。
  4. 若 AI 拒接（返回 `486`/`603` 等 `>=300` 响应），VoHive 会立即向模组下发 `ATH` 拒接来电。

---

### 3. AI 短信收发集成（REST API + Webhook）

- **实时接收（推荐：Webhook 推送给本地 AI）**：
  - 在 Web **「系统设置 → 通知设置 → Webhook」** 填写本地 AI 服务的接收端点（如 `http://10.145.5.x:9000/vohive/webhook`）。
  - 支持自定义 Header（如 `Authorization: Bearer ...`）和 `Secret`（自动附加 `X-Vohive-Signature` HMAC-SHA256 签名）。
  - 收到新短信或来电时，VoHive 自动 POST JSON 载荷（含 `event: sms_received` / `incoming_call`、设备标识、发送方号码、完整重组后的短信正文与时间戳）。
- **主动查询历史短信 / 验证码**：
  - `GET /api/sms/contacts?limit=50`
  - `GET /api/sms/thread?imsi=<imsi>&peer=<sender>&limit=20`
- **AI 主动发短信**：

```bash
curl -sS -X POST http://<VoHive_IP>:7575/api/sms/send \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"device_id":"modem-1","phone":"10001","message":"108"}'
```

---

### 4. AI 独立蜂窝出口（SOCKS5 / HTTP 代理）

- 在 **「设备管理」** 开启对应模组的数据网络（或调用 `PATCH /api/devices/modem-1/network` 传 `{"enabled": true}`），模组会通过 QMI 拉起独立网卡（如 `wwp0s5u3i4`，路由 metric 5000，不抢占宿主机原有内网默认路由）。
- 在 **「代理管理」**（`/#/proxy`）或 `PUT /api/proxy-instances/config` 创建绑定该设备的代理实例（支持同时运行 SOCKS5 与 HTTP 多个实例，支持开启账号密码认证）。
- 本地 AI 工具 / 浏览器 / 爬虫直接指定代理即可走 4G 蜂窝出口：

```bash
# SOCKS5（建议 socks5h 让远端解析 DNS）
curl --socks5-hostname <VoHive_IP>:1080 https://myip.ipip.net

# HTTP / HTTPS CONNECT
curl -x http://<VoHive_IP>:8080 https://myip.ipip.net
```

---

### 5. 常用 REST API 速查

| 分类 | 方法与路径 | 用途 |
| --- | --- | --- |
| **认证** | `POST /api/auth/login` | 登录换取 Bearer Token |
| **健康与状态** | `GET /api/health`、`GET /api/dashboard/devices` | 检查服务与模组在线/信号/公网 IP |
| **设备与数据网** | `GET /api/devices`、`PATCH /api/devices/:device_id/network` | 查看设备、开关 4G 数据拨号 |
| **AT / USSD** | `POST /api/devices/:device_id/actions/at`、`POST /api/devices/:device_id/actions/ussd` | 执行自定义 AT 指令或 USSD 交互 |
| **短信** | `POST /api/sms/send`、`GET /api/sms/contacts`、`GET /api/sms/thread` | 发短信、查会话与历史短信 |
| **SIP 网关** | `GET /api/settings/voice-gateway`、`PUT /api/settings/voice-gateway` | 查询 SIP 在线分机/声卡、修改并热重载 SIP 配置 |
| **代理引擎** | `GET /api/proxy-instances/overview`、`PUT /api/proxy-instances/config` | 查询、保存并热应用 SOCKS5/HTTP 代理实例 |
| **代理启停** | `POST /api/proxy-instances/:instance_id/actions/{start,stop,restart}` | 单个代理实例启停/重启 |
| **通知** | `GET/PUT /api/settings/notifications` | 配置 Webhook / Telegram / Email 推送 |
| **日志** | `GET /api/logs/history`、`GET /api/logs/stream` | 拉取历史日志或订阅 SSE 实时日志 |

---

## 完整依赖清单

### 硬件与模组要求

- **推荐模组**：支持标准 QMI + AT + **UAC (USB Audio Class)** + VoLTE 的高通模组，例如 **Quectel EC20F**（实测固件 `EC20CEFAGR08A03M4G`，USB `2c7c:0125`）、EC25、EC21、EG25 等。
- **避坑提示**：部分定制数据卡模组（如大疆 `DJI-QDC507`）阉割了语音/音频通道，仅适合短信与数据，**无法用于 SIP 通话**。

### Linux 运行时依赖（关键）

| 依赖 | 必需程度 | 说明 |
| --- | --- | --- |
| **Linux 内核驱动**：`option`、`qmi_wwan`、`cdc_wdm`、`snd-usb-audio` | **必需** | 分别提供 `/dev/ttyUSB*`（AT）、`/dev/cdc-wdm*` + `wwp*`（QMI 数据面）、`/dev/snd/*`（UAC 声卡）。标准 Ubuntu/Debian 内核均已内置。 |
| **`alsa-utils`**（`arecord`、`aplay`） | **语音必需** | `internal/cscall/audio.go` 直接调用 `arecord` / `aplay` 读写模组 ALSA 声卡（如 `hw:1,0`）。安装：`sudo apt install -y alsa-utils`。 |
| **权限要求**（`root` 或 `CAP_NET_ADMIN` + `CAP_NET_RAW` + `dialout` + `audio`） | **必需** | 代理出口网卡绑定（`SO_BINDTODEVICE`）、配置 `wwp*` IP/路由、读写串口与音频设备均需要特权。建议以 systemd root 服务运行。 |
| **禁用 `ModemManager`** | **强烈必需** | `ModemManager` 会抢占 `/dev/ttyUSB2` 和 `/dev/cdc-wdm0` 导致串口读写冲突或掉线。 |
| `usbutils`、`libqmi-utils`、`curl`、`python3` | 可选（排查用） | 用于 `lsusb -t`、`qmicli`、手工发 AT 指令及代理出口测试。 |

### 编译环境依赖

- **Go**：`1.26.3+`（见 [go.mod](file:///Users/zwei/Github/openvohive/go.mod)）
- **前端构建**：**Bun**（推荐，对应 `web/bun.lock`）或 **Node.js 20+ / npm**（使用 `npx vue-tsc --noEmit && npx vite build`）
- **纯 Go 零 CGO 编译**：数据库使用 `glebarez/sqlite`（`modernc.org/sqlite`），支持 `CGO_ENABLED=0` 跨平台直接编译出静态单文件（含嵌入的前端静态资源 `web/dist`）。

### Go 后端核心依赖

完整列表见 [go.mod](file:///Users/zwei/Github/openvohive/go.mod)：

| 依赖包 | 用途 |
| --- | --- |
| `github.com/gin-gonic/gin` | HTTP REST API 与嵌入 Web 静态资源服务 |
| `gorm.io/gorm` + `github.com/glebarez/sqlite` | 纯 Go SQLite ORM（短信、设备、卡策略、代理实例、流量统计持久化） |
| `github.com/emiago/sipgo` | SIP Registrar、Digest 认证、INVITE/ACK/CANCEL/BYE 信令栈 |
| `github.com/things-go/go-socks5` | SOCKS5 代理服务端（配合自定义 `SO_BINDTODEVICE` Dialer） |
| `github.com/damonto/euicc-go` | eSIM (SGP.22) Profile 管理与下载 |
| `go.bug.st/serial` | AT 串口通信与 URC 监听 |
| `github.com/warthog618/sms` | SMS PDU 编解码与长短信分片重组 |
| `github.com/vishvananda/netlink` | Linux 蜂窝网卡（`wwan`/`wwp*`）IP 与路由管理 |
| `pkg/quectel-qmi`（已内置） | 高通 QMI 协议栈（DMS/NAS/UIM/WDS/WMS/VOICE），无外部私有依赖 |
| `github.com/spf13/viper` + `go.yaml.in/yaml/v3` | YAML 配置加载与热保存 |
| `go.uber.org/zap` + `file-rotatelogs` | 结构化日志与按日切分 |
| `github.com/go-telegram-bot-api/telegram-bot-api/v5` | Telegram 通知推送 |

### Web 前端核心依赖

完整列表见 [web/package.json](file:///Users/zwei/Github/openvohive/web/package.json)：

- **框架与构建**：Vue 3.5、Vite 5、TypeScript 5.8、Vue Router 4、Pinia 3
- **UI 与图表**：Element Plus、TailwindCSS 3、@vicons/fluent、ECharts 6 / vue-echarts、Axios

---

## 模组准备与部署配置指南

### 1. 新模组首次接入检查（Quectel EC20F 实测）

刚买回来的新模组有两项出厂默认设置**必须确认**，否则无法打电话或收不到短信：

1. **开启 USB Audio (UAC) 声卡**（出厂默认关闭）：
   ```text
   AT+QCFG="usbcfg"
   # 若返回最后一位为 0，例如: +QCFG: "usbcfg",0x2C7C,0x0125,1,1,1,1,1,0,0
   # 将最后一位改为 1 并重启模组：
   AT+QCFG="usbcfg",0x2C7C,0x0125,1,1,1,1,1,0,1
   AT+CFUN=1,1
   ```
   重启后确认系统识别出 USB 声卡（若运行在 UTM/QEMU 虚拟机中，模组重启断开 USB 后需在宿主机重新挂载 USB 设备）：
   ```bash
   lsusb -t            # 应看到 Audio 接口绑定 snd-usb-audio
   aplay -l            # 应看到 card 1: Android [Android], device 0: USB Audio
   arecord -l
   ```
2. **确认 URC 上报口为 `usbat`**（部分模组出厂默认 `uart1`，会导致收不到短信 `+CMTI` 与来电 `RING`/`+CLIP`）：
   ```text
   AT+QURCCFG="urcport"
   # 应返回 +QURCCFG: "urcport","usbat"；若不是则执行（持久生效）：
   AT+QURCCFG="urcport","usbat"
   ```
   > 本仓库 [internal/modem/manager.go](file:///Users/zwei/Github/openvohive/internal/modem/manager.go) 已在 AT 初始化序列中自动下发该指令。
3. **检查 SIM / VoLTE / IMS 注册状态**：
   ```text
   AT+CPIN?          # +CPIN: READY
   AT+COPS?          # 运营商已注册
   AT+QCFG="ims"     # 末位为 1 表示 IMS/VoLTE 已注册
   AT+QPCMV=?        # 应包含 (0,1),(0-2) 支持 UAC 模式
   ```

### 2. 禁用 ModemManager 避免端口冲突

```bash
sudo systemctl stop ModemManager
sudo systemctl disable ModemManager
```

### 3. `config.yaml` 完整配置示例

创建 `config/config.yaml`（权限建议 `600`）：

```yaml
server:
  port: "7575"
  debug: false          # 排查 AT/QMI/SIP 问题时可设为 true

web:
  username: "admin"
  password: "change-me" # 首次登录后可在「系统设置」改为 bcrypt 加密存储

devices:
  - id: "modem-1"
    name: "Quectel-EC20F"
    modem_imei: "862810044764271"  # 替换为 AT+CGSN 查到的实际 IMEI
    device_backend: "at"           # AT 模式同时支持短信、AT 通话、UAC 语音与 QMI 数据网

voice_gateway:
  sip:
    listen: "0.0.0.0:5060"         # 留空则关闭 SIP 网关；可在 Web「SIP 语音网关」页面热修改
    transport: "udp"               # udp / tcp / tls
    realm: "vohive.local"
    external_ip: "10.145.5.108"    # 填写本机内网 IP（用于 SDP 媒体地址）
  media:
    rtp_port_min: 10000
    rtp_port_max: 20000
    codecs:
      - "PCMU/8000"
      - "PCMA/8000"
  users:
    - username: "1001"
      password: "sip-password"
      display_name: "Quectel-EC20F"
      device_id: "modem-1"

webhook:
  enabled: false
  urls:
    - "http://10.145.5.10:9000/vohive/webhook"
  secret: ""
  timeout_ms: 5000
  retry_max: 3
  text_template: "{{device_label}} {{text}}"
  headers: {}
```

> 注：代理实例（SOCKS5/HTTP）和 SIM 卡网络策略（`card_policies`）持久化在 `data/vohive.db` SQLite 数据库中，直接通过 Web UI 或 API 管理即可。

### 4. 编译与跨平台交叉编译

```bash
# 1. 构建嵌入前端（生成 web/dist）
cd web
bun install && bun run build
# 若无 bun，可用 npm：npm install && npx vue-tsc --noEmit && npx vite build
cd ..

# 2. 编译本机或目标架构单文件二进制
# Linux ARM64（如树莓派 / Apple Silicon UTM Ubuntu VM）
CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -ldflags="-s -w" -trimpath -o dist/openvohive-linux-arm64 .

# Linux AMD64（x86_64 服务器 / 软路由）
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -ldflags="-s -w" -trimpath -o dist/openvohive-linux-amd64 .
```

### 5. systemd 服务部署

创建 `/etc/systemd/system/openvohive.service`：

```ini
[Unit]
Description=OpenVoHive Modem, SIP & Proxy Gateway
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=/home/zchen/openvohive
ExecStart=/home/zchen/openvohive/openvohive -c /home/zchen/openvohive/config/config.yaml
Restart=always
RestartSec=5
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
```

启用并运行：

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now openvohive
sudo systemctl status openvohive
```

---

## 常见问题排查

- **收不到短信 / 来电不响铃**：
  检查 `AT+QURCCFG="urcport"` 是否为 `"usbat"`，并确认 `fuser -v /dev/ttyUSB*` 只有 `openvohive` 占用 `/dev/ttyUSB2`（无 `ModemManager`）。
- **接通电话没声音 / 日志提示未启用 CS 域语音桥接**：
  1. 检查 `cat /proc/asound/cards` 是否存在 `USB-Audio`（若无，需开启 `AT+QCFG="usbcfg"` UAC 位并重启模组）。
  2. 检查 `which arecord aplay` 是否已安装 `alsa-utils`。
  3. 查看日志中是否出现 `[modem-1] 已启用 CS 域语音桥接 (AudioDev: hw:1,0)` 及 `AudioBridge: 下行 ALSA 检测到非静音 PCM 音频数据`。
- **代理实例运行中，但连接报 `502` / `network is unreachable`**：
  检查目标模组的蜂窝网卡（如 `ip addr show wwp0s5u3i4`）是否处于 `UP` 且已获取 IP；若为 `DOWN`，在 Web「设备管理」点击启用数据网络或调用 `PATCH /api/devices/modem-1/network`（`{"enabled": true}`）。
- **查看实时日志**：
  ```bash
  tail -f /home/zchen/openvohive/logs/app.log
  journalctl -u openvohive -n 100 -f
  ```

---

## 参考链接

### 项目与核心库
- **上游仓库**：[openvohive/openvohive](https://github.com/openvohive/openvohive) · [iniwex5/vohive](https://github.com/iniwex5/vohive)
- **SIP 协议栈**：[emiago/sipgo](https://github.com/emiago/sipgo)
- **SOCKS5 引擎**：[things-go/go-socks5](https://github.com/things-go/go-socks5)
- **eSIM / LPA**：[damonto/euicc-go](https://github.com/damonto/euicc-go)
- **SMS PDU 编解码**：[warthog618/sms](https://github.com/warthog618/sms)

### 本地 AI 语音与集成生态
- **LiveKit SIP & Agents**（开源实时语音 AI 框架，原生支持 SIP Trunk / 分机接入）：[livekit/sip](https://github.com/livekit/sip) · [livekit/agents](https://github.com/livekit/agents)
- **Pipecat**（Python 实时语音/多模态 AI Pipeline，支持 SIP/RTP 与本地 ASR/LLM/TTS）：[pipecat-ai/pipecat](https://github.com/pipecat-ai/pipecat)
- **Linphone**（用于手工调试 SIP 通话的开源跨平台软电话）：[linphone.org](https://www.linphone.org/)
- **MCP (Model Context Protocol)**（可将 OpenVoHive REST API 封装为本地 AI Tool）：[modelcontextprotocol.io](https://modelcontextprotocol.io/)

### 协议与模组文档
- **Quectel EC20/EC25 AT Commands & Audio/UAC 文档**：[Quectel Download Zone](https://www.quectel.com/download-zone/)（检索 `EC20 AT Commands Manual`、`Quectel_LTE_Standard_Audio_Design_Note`、`QPCMV` / `QCFG="usbcfg"`）
- **SIP 核心规范 (RFC 3261)**：[datatracker.ietf.org/doc/html/rfc3261](https://datatracker.ietf.org/doc/html/rfc3261)
- **RTP 音频载荷规范 PCMU/8000 (RFC 3551)**：[datatracker.ietf.org/doc/html/rfc3551](https://datatracker.ietf.org/doc/html/rfc3551)
- **SOCKS5 规范 (RFC 1928)**：[datatracker.ietf.org/doc/html/rfc1928](https://datatracker.ietf.org/doc/html/rfc1928)

---

## License

遵循上游 [PolyForm Noncommercial License 1.0.0](LICENSE)（仅限非商业个人使用）。

> Required Notice: Copyright iniwex5 (https://github.com/iniwex5/vohive)
