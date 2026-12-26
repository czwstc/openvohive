package cscall

import (
	"math"
	"testing"
)

func TestG711UlawRoundTripNoOverflow(t *testing.T) {
	samples := []int16{-32768, -32000, -16000, -8000, -1000, -100, 0, 100, 1000, 8000, 16000, 32000, 32767}
	for _, s := range samples {
		u := LinearToUlaw(s)
		got := UlawToLinear(u)
		// Sign must match (except near zero)
		if s > 200 && got <= 0 {
			t.Fatalf("sign wrap/overflow for %d: ulaw=0x%02x got=%d", s, u, got)
		}
		if s < -200 && got >= 0 {
			t.Fatalf("sign wrap/overflow for %d: ulaw=0x%02x got=%d", s, u, got)
		}
		// Quantization error for ITU-T G.711 mu-law is bounded (~<4% for large signals, <=64 for small)
		diff := math.Abs(float64(int32(got) - int32(s)))
		limit := math.Max(128, math.Abs(float64(s))*0.05)
		if diff > limit {
			t.Fatalf("round-trip error too large for %d: ulaw=0x%02x got=%d diff=%.1f limit=%.1f", s, u, got, diff, limit)
		}
	}
}
