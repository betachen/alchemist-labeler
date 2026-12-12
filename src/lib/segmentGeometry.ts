// Effective PL line of every segment after boundary edits.
//
// The precompute's pl_segments carry a straight line per segment: the close at
// its first bar, the close at its last bar (inclusive) and
// slope = (end_close - start_close) / bars_between, in price per bar
// (alchemist-weaklabel segment_metrics.pl_slope). When the reviewer moves a
// boundary (E), the moved segment and the one after it span different bars, so
// their line and slope are recomputed with the same rule from the bar closes.
// Segments whose first/last bar are unchanged keep the precompute's own values
// byte-for-byte (unedited exports stay identical).

import type { Precompute } from '../types/manifest'
import type { Segment } from '../types/segment'

export interface SegmentLine {
  firstBarMs: number   // first bar of the segment (inclusive)
  lastBarMs: number    // last bar of the segment (inclusive)
  startPrice: number
  endPrice: number
  slope: number        // price per bar
  moved: boolean       // first or last bar differs from the precompute
}

export interface PendingEnd {
  segIdx: number
  endMs: number        // pending last bar of segIdx while editing
}

const CLOSES = new WeakMap<Precompute, Map<number, number>>()

export function closesByMs(precompute: Precompute): Map<number, number> {
  let m = CLOSES.get(precompute)
  if (!m) {
    m = new Map(precompute.bars.map((b) => [b.ms, b.c]))
    CLOSES.set(precompute, m)
  }
  return m
}

export function segmentLines(
  segments: readonly Segment[],
  closes: ReadonlyMap<number, number>,
  barStepMs: number,
  pending: PendingEnd | null = null,
): SegmentLine[] {
  const out: SegmentLine[] = []
  let prevLast: number | null = null
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i]
    const first = prevLast === null ? seg.pl_start_ms : prevLast + barStepMs
    const last = pending !== null && pending.segIdx === i
      ? pending.endMs
      : seg.end_ms_override ?? seg.pl_end_ms
    const moved = first !== seg.pl_start_ms || last !== seg.pl_end_ms
    if (!moved) {
      out.push({
        firstBarMs: first, lastBarMs: last,
        startPrice: seg.pl_start_price, endPrice: seg.pl_end_price, slope: seg.pl_slope,
        moved: false,
      })
    } else {
      const startPrice = closes.get(first) ?? seg.pl_start_price
      const endPrice = closes.get(last) ?? seg.pl_end_price
      const bars = barStepMs > 0 ? (last - first) / barStepMs : 0
      out.push({
        firstBarMs: first, lastBarMs: last,
        startPrice, endPrice, slope: bars > 0 ? (endPrice - startPrice) / bars : 0,
        moved: true,
      })
    }
    prevLast = last
  }
  return out
}
