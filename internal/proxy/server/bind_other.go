//go:build !linux

package server

import (
	"fmt"
	"net"
	"strings"
	"syscall"
	"time"
)

func newBoundDialer(id, iface string) *net.Dialer {
	iface = strings.TrimSpace(iface)
	return &net.Dialer{
		Timeout: 30 * time.Second,
		Control: func(network, address string, c syscall.RawConn) error {
			if iface == "" {
				return nil
			}
			return fmt.Errorf("当前平台不支持 SO_BINDTODEVICE(%s)", iface)
		},
	}
}
