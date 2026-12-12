// Synthetic window used by the unit tests: BTCUSDT 15m, 40 bars, 5 precompute
// segments of 8 bars each (inclusive pl_end_ms, as the real precompute emits).
import type { Manifest, Precompute, WindowEntry } from '../types/manifest'
import { useLabelSession } from '../stores/labelSessionStore'

export const STEP = 900_000
export const START = 1_650_672_000_000
export const N_BARS = 40
export const N_SEGS = 5

export function makePrecompute(): Precompute {
  const bars = Array.from({ length: N_BARS }, (_, i) => ({
    ms: START + i * STEP,
    o: 100 + i, h: 101 + i, l: 99 + i, c: 100.5 + i, v: 10,
  }))
  const pl_segments = Array.from({ length: N_SEGS }, (_, k) => ({
    start_ms: START + 8 * k * STEP,
    end_ms: START + (8 * k + 7) * STEP,
    slope: k % 2 === 0 ? 0.5 : -0.25,
    start_price: 100 + 8 * k,
    end_price: 107 + 8 * k,
  }))
  return {
    market: 'BTCUSDT',
    interval: '15m',
    is_range: { start_ms: START, end_ms: START + (N_BARS - 1) * STEP },
    segmenter: { algo: 'zigzag_ruptures', version: 'zigzag_ruptures_v1', params_hash: 'fd93d9bffe297ca1', code_git_sha: 'test' },
    bars,
    pl_segments,
    ht_trendline: bars.map((b, i) => ({ ms: b.ms, value: 100 + i * 0.5 })),
  }
}

export function makeWindow(precompute: Precompute = makePrecompute()): WindowEntry {
  return {
    window_id: 'test-window-1',
    market: precompute.market,
    interval: precompute.interval,
    is_range: { ...precompute.is_range },
    precompute_path: 'precomputes/test-window-1.json',
  }
}

export function makeManifest(window: WindowEntry): Manifest {
  return {
    manifest_version: 'test-manifest',
    segmenter: makePrecompute().segmenter,
    windows: [window],
    content_hash_sha256: '',
  }
}

// Put the real store into a fresh `ready` session on the fixture window.
export function loadFixtureSession(): { precompute: Precompute; window: WindowEntry } {
  const precompute = makePrecompute()
  const window = makeWindow(precompute)
  const s = useLabelSession.getState()
  s.beginLoading('test-manifest', window.window_id)
  s.setReady(makeManifest(window), window, precompute)
  useLabelSession.setState({ sessionAuditMode: 'blind', overlayVisible: false })
  return { precompute, window }
}
