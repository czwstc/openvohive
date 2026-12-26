package cscall

import (
	"testing"

	"github.com/openvohive/openvohive/pkg/quectel-qmi/qmi"
)

func TestQMICallDirectionAndEventType(t *testing.T) {
	if got := qmiDirection(qmi.VoiceCallDirection(1)); got != "out" {
		t.Fatalf("MO direction(1) = %q, want out", got)
	}
	if got := qmiDirection(qmi.VoiceCallDirection(2)); got != "in" {
		t.Fatalf("MT direction(2) = %q, want in", got)
	}
	if ev, ok := qmiCallEventType(qmi.VoiceCallState(0x02), qmi.VoiceCallDirection(2)); !ok || ev != EventIncoming {
		t.Fatalf("state=0x02 dir=2 => (%q, %v), want (%q, true)", ev, ok, EventIncoming)
	}
	if ev, ok := qmiCallEventType(qmi.VoiceCallState(0x0A), qmi.VoiceCallDirection(2)); !ok || ev != EventIncoming {
		t.Fatalf("state=0x0A dir=2 => (%q, %v), want (%q, true)", ev, ok, EventIncoming)
	}
	if ev, ok := qmiCallEventType(qmi.VoiceCallState(0x05), qmi.VoiceCallDirection(1)); !ok || ev != EventRinging {
		t.Fatalf("state=0x05 dir=1 => (%q, %v), want (%q, true)", ev, ok, EventRinging)
	}
}
