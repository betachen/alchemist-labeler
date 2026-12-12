import { beforeEach, describe, expect, it } from 'vitest'
import {
  DRAFT_VERSION,
  DraftImportError,
  buildDraft,
  restoreDraft,
  restoreFromImportedText,
  restoreLabelSet,
} from './draft'
import type { DraftContext, LabelDraft } from './draft'
import { buildAndSignLabelSet } from './exporter'
import { recomputeLabelSetHash } from './labelSetValidator'
import { deriveSegments, useLabelSession } from '../stores/labelSessionStore'
import { STEP, loadFixtureSession } from '../test/fixtures'

const st = () => useLabelSession.getState()

function ctx(): DraftContext {
  const s = st()
  return { manifestVersion: s.manifestVersion, window: s.window!, precompute: s.precompute!, barStepMs: s.barStepMs }
}

function labelSomeWithEdit(): void {
  st().toggleStructureTag('deep_valley')
  st().assignPrimaryLabel('oscillation')        // seg 0
  st().assignPrimaryLabel('downtrend')          // seg 1
  st().prevSegment()
  st().enterEdit()
  st().shiftEditEnd(+2)
  st().commitEdit()                             // seg 1 edited (+2 bars)
  st().setCurrentIdx(3)
  st().toggleStructureTag('deep_peak')          // seg 3: tagged, unreviewed
  st().cycleConfidence()                        // no-op on unreviewed
}

function sameLabelLayer() {
  return st().segments.map((s) => ({
    end: s.end_ms_override, label: s.primary_label, tags: s.structure_tags, conf: s.label_confidence,
    mode: s.audit_mode, state: s.state, at: s.reviewed_at_ms,
  }))
}

describe('draft round trip', () => {
  beforeEach(() => { loadFixtureSession() })

  it('build → JSON → restore reproduces the partial label layer exactly', () => {
    labelSomeWithEdit()
    const before = sameLabelLayer()
    const draft = buildDraft(ctx(), st().segments, st().currentIdx, st().sessionAuditMode)
    const text = JSON.stringify(draft)

    loadFixtureSession() // simulate reload: fresh, empty session
    expect(st().segments.every((s) => s.state === 'unreviewed')).toBe(true)
    const restored = restoreDraft(JSON.parse(text), ctx(), deriveSegments(st().precompute!))
    st().restoreSegments(restored.segments, restored.currentIdx, restored.sessionAuditMode ?? st().sessionAuditMode)

    expect(sameLabelLayer()).toEqual(before)
    expect(restored.terminal).toBe(2)
    expect(restored.tagged).toBe(2)
    expect(st().currentIdx).toBe(3)
    expect(st().revision).toBeGreaterThan(st().savedRevision) // restored work counts as unsaved
  })

  it('refuses a draft for another window, another grid, or with unknown values', () => {
    labelSomeWithEdit()
    const good = buildDraft(ctx(), st().segments, 0, 'blind')
    const base = deriveSegments(st().precompute!)
    const bad = (mutate: (d: LabelDraft) => void) => {
      const d = JSON.parse(JSON.stringify(good)) as LabelDraft
      mutate(d)
      return () => restoreDraft(d, ctx(), base)
    }
    expect(bad((d) => { d.window_id = 'local22-9' })).toThrow(DraftImportError)
    expect(bad((d) => { d.is_range.end_ms += STEP })).toThrow(/is_range/)
    expect(bad((d) => { d.segmenter = { ...d.segmenter, params_hash: 'other' } })).toThrow(/segmenter/)
    expect(bad((d) => { d.segments[2].pl_end_ms += STEP })).toThrow(/does not match/)
    expect(bad((d) => { (d.segments[0].structure_tags as string[]).push('double_bottom') })).toThrow(/unknown tags/)
    expect(bad((d) => { d.segments[4].end_ms_override = d.segments[4].pl_end_ms - STEP })).toThrow(/last segment/)
    expect(bad((d) => { d.segments[0].primary_label = null })).toThrow(/without primary_label/)
    expect(bad((d) => { d.segments.pop(); d.segment_count -= 1 })).toThrow(/segments/)
  })
})

describe('import a signed label_set (resume a saved window)', () => {
  beforeEach(() => { loadFixtureSession() })

  async function exportCurrent() {
    const s = st()
    return buildAndSignLabelSet({
      window: s.window!, precompute: s.precompute!, segments: s.segments, barStepMs: s.barStepMs, reviewerId: s.reviewerId,
    })
  }

  it('saved file → import → re-export is byte-identical (same hash)', async () => {
    labelSomeWithEdit()
    st().setCurrentIdx(2); st().assignPrimaryLabel('uptrend')
    st().setCurrentIdx(3); st().assignPrimaryLabel('transition')
    st().setCurrentIdx(4); st().assignPrimaryLabel('sideways')
    const saved = await exportCurrent()
    const text = JSON.stringify(saved, null, 2)

    loadFixtureSession()
    const restored = await restoreFromImportedText(text, ctx(), deriveSegments(st().precompute!), st().reviewerId)
    expect(restored.source).toBe('label_set')
    expect(restored.terminal).toBe(5)
    expect(restored.warnings).toEqual([])
    st().restoreSegments(restored.segments, restored.currentIdx, restored.sessionAuditMode ?? st().sessionAuditMode)
    const again = await exportCurrent()
    expect(again.content_hash_sha256).toBe(saved.content_hash_sha256)

    // …and then adding a deep tag is a normal edit.
    st().setCurrentIdx(2)
    st().toggleStructureTag('deep_valley')
    const tagged = await exportCurrent()
    expect(tagged.segments[2].structure_tags).toEqual(['deep_valley'])
    expect(tagged.content_hash_sha256).not.toBe(saved.content_hash_sha256)
  })

  it('an old 4-tag file imports with a "never assessed" warning for the deep tags', async () => {
    for (let i = 0; i < 5; i++) { st().setCurrentIdx(i); st().assignPrimaryLabel('oscillation') }
    const saved = (await exportCurrent()) as unknown as Record<string, unknown>
    const old = JSON.parse(JSON.stringify(saved)) as Record<string, unknown>
    old.structure_tag_vocabulary = (old.structure_tag_vocabulary as string[]).slice(0, 4)
    for (const k of ['tradable_structure_bars_all_confidence', 'tradable_structure_bars_high_confidence']) {
      const block = (old.coverage as Record<string, Record<string, number>>)[k]
      delete block.deep_valley
      delete block.deep_peak
    }
    old.content_hash_sha256 = await recomputeLabelSetHash(old)

    loadFixtureSession()
    const restored = await restoreLabelSet(old, ctx(), deriveSegments(st().precompute!), st().reviewerId)
    expect(restored.terminal).toBe(5)
    expect(restored.warnings.join()).toMatch(/never assessed/)
  })

  it('refuses a tampered or mismatched label_set', async () => {
    for (let i = 0; i < 5; i++) { st().setCurrentIdx(i); st().assignPrimaryLabel('uptrend') }
    const saved = JSON.parse(JSON.stringify(await exportCurrent())) as Record<string, unknown>
    const base = deriveSegments(st().precompute!)

    const tampered = JSON.parse(JSON.stringify(saved)) as Record<string, unknown>
    ;(tampered.segments as { primary_label: string }[])[0].primary_label = 'downtrend'
    await expect(restoreLabelSet(tampered, ctx(), base, 'betachen')).rejects.toThrow(/does not verify/)

    const otherMarket = JSON.parse(JSON.stringify(saved)) as Record<string, unknown>
    otherMarket.market = 'ETHUSDT'
    otherMarket.content_hash_sha256 = await recomputeLabelSetHash(otherMarket)
    await expect(restoreLabelSet(otherMarket, ctx(), base, 'betachen')).rejects.toThrow(/ETHUSDT/)

    await expect(restoreFromImportedText('{"hello":1}', ctx(), base, 'betachen')).rejects.toThrow(DRAFT_VERSION)
  })
})
