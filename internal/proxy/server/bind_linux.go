//go:build linux

package server

import (
	"fmt"
	"net"
	"strings"
	"syscall"
	"time"

	"github.com/openvohive/openvohive/pkg/logger"
)

func newBoundDialer(id, iface string) *net.Dialer {
	iface = strings.TrimSpace(iface)
	return &net.Dialer{
		Timeout: 30 * time.Second,
		Control: func(network, address string, c syscall.RawConn) error {
			if iface == "" {
				return nil
			}
			var sockErr error
			if err := c.Control(func(fd uintptr) {
				sockErr = syscall.SetsockoptString(int(fd), syscall.SOL_SOCKET, syscall.SO_BINDTODEVICE, iface)
			}); err != nil {
				return err
			}
			if sockErr != nil {
				logger.Error(fmt.Sprintf("[%s] 绑定设备失败", id), "iface", iface, "err", sockErr)
				return fmt.Errorf("SO_BINDTODEVICE(%s) 失败: %w", iface, sockErr)
			}
			return nil
		},
	}
}
