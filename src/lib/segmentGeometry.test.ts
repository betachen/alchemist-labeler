import { beforeEach, describe, expect, it } from 'vitest'
import { closesByMs, segmentLines } from './segmentGeometry'
import { buildAndSignLabelSet } from './exporter'
import { deriveSegments, useLabelSession } from '../stores/labelSessionStore'
import { loadFixtureSession, makePrecompute, START, STEP } from '../test/fixtures'

// Fixture: bar i closes at 100.5 + i; segment k spans bars 8k..8k+7 and its
// precompute slope (0.5 / -0.25) deliberately does NOT match the closes, so a
// recomputed value is distinguishable from the precompute one.
const close = (bar: number) => 100.5 + bar
const st = () => useLabelSession.getState()

describe('segmentLines', () => {
  const pc = makePrecompute()
  const closes = closesByMs(pc)

  it('unedited segments keep the precompute line and slope exactly', () => {
    const segs = deriveSegments(pc)
    const lines = segmentLines(segs, closes, STEP)
    lines.forEach((l, k) => {
      expect(l.moved).toBe(false)
      expect([l.startPrice, l.endPrice, l.slope]).toEqual([pc.pl_segments[k].start_price, pc.pl_segments[k].end_price, pc.pl_segments[k].slope])
    })
  })

  it('a moved end re-anchors that segment and the next one on bar closes', () => {
    const segs = deriveSegments(pc)
    segs[1] = { ...segs[1], end_ms_override: START + 13 * STEP } // end 2 bars earlier (bar 15 → 13)
    const lines = segmentLines(segs, closes, STEP)
    expect(lines[1]).toMatchObject({ moved: true, firstBarMs: START + 8 * STEP, lastBarMs: START + 13 * STEP,
      startPrice: close(8), endPrice: close(13), slope: (close(13) - close(8)) / 5 })
    expect(lines[2]).toMatchObject({ moved: true, firstBarMs: START + 14 * STEP, lastBarMs: START + 23 * STEP,
      startPrice: close(14), endPrice: close(23), slope: (close(23) - close(14)) / 9 })
    for (const k of [0, 3, 4]) expect(lines[k].slope).toBe(pc.pl_segments[k].slope)
  })

  it('a pending (uncommitted) end is shown live without touching the segments', () => {
    const segs = deriveSegments(pc)
    const lines = segmentLines(segs, closes, STEP, { segIdx: 0, endMs: START + 5 * STEP })
    expect(lines[0]).toMatchObject({ moved: true, endPrice: close(5), slope: (close(5) - close(0)) / 5 })
    expect(lines[1]).toMatchObject({ moved: true, startPrice: close(6) })
    expect(segs[0].end_ms_override).toBeNull()
  })
})

describe('export pl_slope after a boundary edit', () => {
  beforeEach(() => { loadFixtureSession() })

  it('edited segment and its neighbour carry the recomputed slope; others unchanged', async () => {
    for (let k = 0; k < 5; k++) { st().setCurrentIdx(k); st().assignPrimaryLabel('oscillation') }
    st().setCurrentIdx(1); st().enterEdit(); st().shiftEditEnd(-2); st().commitEdit()
    expect(st().segments[1].state).toBe('edited')
    const s = st()
    const doc = await buildAndSignLabelSet({
      window: s.window!, precompute: s.precompute!, segments: s.segments, barStepMs: s.barStepMs, reviewerId: s.reviewerId,
    })
    const slopes = doc.segments.map((g) => g.pl_slope)
    expect(slopes).toEqual([0.5, (close(13) - close(8)) / 5, (close(23) - close(14)) / 9, -0.25, 0.5])
  })
})
