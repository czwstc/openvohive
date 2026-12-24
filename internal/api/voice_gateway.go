package api

import (
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/openvohive/openvohive/internal/config"
)

type voiceGatewaySIPDTO struct {
	Listen     string `json:"listen"`
	Transport  string `json:"transport"`
	Realm      string `json:"realm"`
	ExternalIP string `json:"external_ip"`
}

type voiceGatewayMediaDTO struct {
	RTPPortMin int      `json:"rtp_port_min"`
	RTPPortMax int      `json:"rtp_port_max"`
	Codecs     []string `json:"codecs"`
}

type voiceGatewayUserDTO struct {
	Username    string `json:"username"`
	Password    string `json:"password"`
	DisplayName string `json:"display_name"`
	DeviceID    string `json:"device_id"`
}

type voiceGatewayRegistrationDTO struct {
	Username    string `json:"username"`
	DeviceID    string `json:"device_id"`
	DisplayName string `json:"display_name"`
	ContactURI  string `json:"contact_uri"`
	Transport   string `json:"transport"`
	UserAgent   string `json:"user_agent"`
	ExpiresAt   string `json:"expires_at"`
}

type voiceGatewayDeviceDTO struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	AudioDevice string `json:"audio_device"`
	Online      bool   `json:"online"`
}

type voiceGatewaySettingsResponse struct {
	Enabled       bool                          `json:"enabled"`
	Running       bool                          `json:"running"`
	SIP           voiceGatewaySIPDTO            `json:"sip"`
	Media         voiceGatewayMediaDTO          `json:"media"`
	Users         []voiceGatewayUserDTO         `json:"users"`
	Registrations []voiceGatewayRegistrationDTO `json:"registrations"`
	Devices       []voiceGatewayDeviceDTO       `json:"devices"`
}

type updateVoiceGatewaySettingsRequest struct {
	Enabled bool                  `json:"enabled"`
	SIP     voiceGatewaySIPDTO    `json:"sip"`
	Media   voiceGatewayMediaDTO  `json:"media"`
	Users   []voiceGatewayUserDTO `json:"users"`
}

func (s *Server) handleGetVoiceGatewaySettings(c *gin.Context) {
	vg := s.fullCfg.VoiceGateway
	listen := strings.TrimSpace(vg.SIP.Listen)
	transport := strings.TrimSpace(vg.SIP.Transport)
	if transport == "" {
		transport = "udp"
	}
	realm := strings.TrimSpace(vg.SIP.Realm)
	if realm == "" {
		realm = "vohive.local"
	}
	rtpMin := vg.Media.RTPPortMin
	if rtpMin == 0 {
		rtpMin = 10000
	}
	rtpMax := vg.Media.RTPPortMax
	if rtpMax == 0 {
		rtpMax = 20000
	}
	codecs := append([]string(nil), vg.Media.Codecs...)
	if len(codecs) == 0 {
		codecs = []string{"PCMU/8000", "PCMA/8000"}
	}

	users := make([]voiceGatewayUserDTO, 0, len(vg.Users))
	for _, u := range vg.Users {
		users = append(users, voiceGatewayUserDTO{
			Username:    u.Username,
			Password:    u.Password,
			DisplayName: u.DisplayName,
			DeviceID:    u.DeviceID,
		})
	}

	regs := make([]voiceGatewayRegistrationDTO, 0)
	running := false
	if s.pool != nil {
		if reg := s.pool.GetSIPRegistrar(); reg != nil {
			running = true
			for _, ru := range reg.GetAllUsers() {
				if ru == nil {
					continue
				}
				regs = append(regs, voiceGatewayRegistrationDTO{
					Username:    ru.Username,
					DeviceID:    ru.DeviceID,
					DisplayName: ru.DisplayName,
					ContactURI:  ru.ContactURI,
					Transport:   ru.Transport,
					UserAgent:   ru.UserAgent,
					ExpiresAt:   ru.Expires.Format(time.RFC3339),
				})
			}
		}
	}

	managed := config.ListDevices()
	devices := make([]voiceGatewayDeviceDTO, 0, len(managed))
	for _, d := range managed {
		name := d.Name
		if name == "" {
			name = d.ID
		}
		audioDev := strings.TrimSpace(d.AudioDevice)
		online := false
		if s.pool != nil {
			if w := s.pool.GetWorker(d.ID); w != nil {
				online = true
				if strings.TrimSpace(w.Config.AudioDevice) != "" {
					audioDev = strings.TrimSpace(w.Config.AudioDevice)
				}
			}
		}
		devices = append(devices, voiceGatewayDeviceDTO{
			ID:          d.ID,
			Name:        name,
			AudioDevice: audioDev,
			Online:      online,
		})
	}

	c.JSON(http.StatusOK, voiceGatewaySettingsResponse{
		Enabled: listen != "",
		Running: running,
		SIP: voiceGatewaySIPDTO{
			Listen:     listen,
			Transport:  transport,
			Realm:      realm,
			ExternalIP: strings.TrimSpace(vg.SIP.ExternalIP),
		},
		Media: voiceGatewayMediaDTO{
			RTPPortMin: rtpMin,
			RTPPortMax: rtpMax,
			Codecs:     codecs,
		},
		Users:         users,
		Registrations: regs,
		Devices:       devices,
	})
}

func (s *Server) handleUpdateVoiceGatewaySettings(c *gin.Context) {
	var req updateVoiceGatewaySettingsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"status": "error", "message": "参数错误: " + err.Error()})
		return
	}

	listen := strings.TrimSpace(req.SIP.Listen)
	if !req.Enabled {
		listen = ""
	} else if listen == "" {
		listen = "0.0.0.0:5060"
	}

	transport := strings.ToLower(strings.TrimSpace(req.SIP.Transport))
	if transport == "" {
		transport = "udp"
	}
	if transport != "udp" && transport != "tcp" && transport != "tls" {
		c.JSON(http.StatusBadRequest, gin.H{"status": "error", "message": "SIP 传输协议仅支持 udp、tcp 或 tls"})
		return
	}

	realm := strings.TrimSpace(req.SIP.Realm)
	if realm == "" {
		realm = "vohive.local"
	}

	rtpMin := req.Media.RTPPortMin
	rtpMax := req.Media.RTPPortMax
	if rtpMin <= 0 {
		rtpMin = 10000
	}
	if rtpMax <= 0 {
		rtpMax = 20000
	}
	if rtpMin > 65535 || rtpMax > 65535 || rtpMin >= rtpMax {
		c.JSON(http.StatusBadRequest, gin.H{"status": "error", "message": "RTP 端口范围无效"})
		return
	}

	codecs := make([]string, 0, len(req.Media.Codecs))
	for _, codec := range req.Media.Codecs {
		codec = strings.TrimSpace(codec)
		if codec != "" {
			codecs = append(codecs, codec)
		}
	}
	if len(codecs) == 0 {
		codecs = []string{"PCMU/8000", "PCMA/8000"}
	}

	oldPassByUser := make(map[string]string, len(s.fullCfg.VoiceGateway.Users))
	for _, u := range s.fullCfg.VoiceGateway.Users {
		oldPassByUser[u.Username] = u.Password
	}

	seenUsers := make(map[string]bool, len(req.Users))
	users := make([]config.VoiceGatewayUserConfig, 0, len(req.Users))
	for _, u := range req.Users {
		username := strings.TrimSpace(u.Username)
		password := strings.TrimSpace(u.Password)
		if password == "******" {
			password = oldPassByUser[username]
		}
		displayName := strings.TrimSpace(u.DisplayName)
		deviceID := strings.TrimSpace(u.DeviceID)
		if username == "" {
			c.JSON(http.StatusBadRequest, gin.H{"status": "error", "message": "SIP 分机用户名不能为空"})
			return
		}
		if seenUsers[username] {
			c.JSON(http.StatusBadRequest, gin.H{"status": "error", "message": "SIP 分机用户名重复: " + username})
			return
		}
		seenUsers[username] = true
		if password == "" {
			c.JSON(http.StatusBadRequest, gin.H{"status": "error", "message": "SIP 分机密码不能为空: " + username})
			return
		}
		if deviceID == "" {
			c.JSON(http.StatusBadRequest, gin.H{"status": "error", "message": "SIP 分机必须绑定设备: " + username})
			return
		}
		users = append(users, config.VoiceGatewayUserConfig{
			Username:    username,
			Password:    password,
			DisplayName: displayName,
			DeviceID:    deviceID,
		})
	}

	var vg config.VoiceGatewayConfig
	vg.SIP.Listen = listen
	vg.SIP.Transport = transport
	vg.SIP.Realm = realm
	vg.SIP.ExternalIP = strings.TrimSpace(req.SIP.ExternalIP)
	vg.Media.RTPPortMin = rtpMin
	vg.Media.RTPPortMax = rtpMax
	vg.Media.Codecs = codecs
	vg.Users = users
	vg.LinphonePush = s.fullCfg.VoiceGateway.LinphonePush

	if err := config.UpdateVoiceGatewayInFile(s.configPath, vg); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"status": "error", "message": "保存配置失败: " + err.Error()})
		return
	}
	s.fullCfg.VoiceGateway = vg
	_ = config.ReloadFromFile()

	if s.voiceGWReloadFn != nil {
		if err := s.voiceGWReloadFn(vg); err != nil {
			c.JSON(http.StatusOK, gin.H{"status": "ok", "applied": false, "warning": "配置已保存，但热重载 SIP 网关失败: " + err.Error()})
			return
		}
	}

	c.JSON(http.StatusOK, gin.H{"status": "ok", "applied": true})
}
