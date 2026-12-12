import { beforeEach, describe, expect, it } from 'vitest'
import { buildAndSignLabelSet, canonicalLabelSetString } from './exporter'
import type { LabelSet } from './exporter'
import { recomputeLabelSetHash, structureTagStatus, validateLabelSet } from './labelSetValidator'
import { computeCoverage } from './coverage'
import { useLabelSession } from '../stores/labelSessionStore'
import { HISTORICAL_STRUCTURE_TAG_VOCABULARIES, STRUCTURE_TAG_ORDER, sortStructureTags } from '../types/segment'
import type { PrimaryLabel, StructureTag } from '../types/segment'
import { STEP, loadFixtureSession } from '../test/fixtures'
import { GOLDEN_OLD_HASH, GOLDEN_OLD_LABEL_SET } from '../test/goldenOldLabelSet'

const st = () => useLabelSession.getState()

// Label every fixture segment; optional tags per segment index.
function labelAll(labels: PrimaryLabel[], tags: Record<number, StructureTag[]> = {}): void {
  labels.forEach((label, i) => {
    st().setCurrentIdx(i)
    for (const t of tags[i] ?? []) st().toggleStructureTag(t)
    st().assignPrimaryLabel(label)
  })
}

async function exportCurrent(): Promise<LabelSet> {
  const s = st()
  return buildAndSignLabelSet({
    window: s.window!, precompute: s.precompute!, segments: s.segments, barStepMs: s.barStepMs, reviewerId: s.reviewerId,
  })
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

describe('vocabulary contract', () => {
  it('appends deep_valley / deep_peak after the unchanged original four', () => {
    expect(STRUCTURE_TAG_ORDER).toEqual([
      'bullish_pullback', 'bearish_rebound', 'bottom_absorption', 'top_absorption', 'deep_valley', 'deep_peak',
    ])
    expect(HISTORICAL_STRUCTURE_TAG_VOCABULARIES[0]).toEqual(STRUCTURE_TAG_ORDER.slice(0, 4))
    for (const v of HISTORICAL_STRUCTURE_TAG_VOCABULARIES) {
      expect(STRUCTURE_TAG_ORDER.slice(0, v.length)).toEqual(v)
    }
  })

  it('sorts tags canonically regardless of click order and de-duplicates', () => {
    expect(sortStructureTags(['deep_peak', 'bullish_pullback', 'deep_valley', 'deep_peak'])).toEqual([
      'bullish_pullback', 'deep_valley', 'deep_peak',
    ])
  })
})

describe('coverage', () => {
  beforeEach(() => { loadFixtureSession() })

  it('counts deep tags per bar on top of the primary axis; tags never gate export', () => {
    labelAll(['oscillation', 'uptrend', 'downtrend', 'sideways', 'transition'], { 0: ['deep_valley'], 2: ['deep_peak', 'bearish_rebound'] })
    const cov = computeCoverage(st().segments, STEP)
    expect(cov.can_export).toBe(true)
    expect(cov.tradable_structure_bars_all_confidence).toEqual({
      bullish_pullback: 0, bearish_rebound: 8, bottom_absorption: 0, top_absorption: 0, deep_valley: 8, deep_peak: 8,
    })
    expect(cov.core_regime_high_confidence_bars).toEqual({ uptrend: 8, downtrend: 8, oscillation: 8 })
  })

  it('a tagged but unlabeled segment still blocks export (completion is primary-label only)', () => {
    labelAll(['oscillation', 'uptrend', 'downtrend', 'sideways'])
    st().setCurrentIdx(4)
    st().toggleStructureTag('deep_valley')
    const cov = computeCoverage(st().segments, STEP)
    expect(cov.reviewed_segments).toBe(4)
    expect(cov.can_export).toBe(false)
  })

  it('removing every tag leaves completion unchanged', () => {
    labelAll(['oscillation', 'uptrend', 'downtrend', 'sideways', 'ambiguous'], { 1: ['deep_peak'] })
    const before = computeCoverage(st().segments, STEP)
    st().setCurrentIdx(1)
    st().toggleStructureTag('deep_peak')
    const after = computeCoverage(st().segments, STEP)
    expect(after.reviewed_coverage).toBe(before.reviewed_coverage)
    expect(after.can_export).toBe(true)
  })
})

describe('new exports: save → read → verify', () => {
  beforeEach(() => { loadFixtureSession() })

  it('exports a 6-tag vocabulary, canonical-sorted tags, and verifies', async () => {
    labelAll(['oscillation', 'uptrend', 'downtrend', 'sideways', 'ambiguous'], {
      0: ['deep_peak', 'deep_valley'], 3: ['deep_valley', 'bottom_absorption'],
    })
    const ls = await exportCurrent()
    expect(ls.label_set_version).toBe('manual_regime_audit_v1')
    expect(ls.structure_tag_vocabulary).toEqual(STRUCTURE_TAG_ORDER)
    expect(ls.segments[0].structure_tags).toEqual(['deep_valley', 'deep_peak'])
    expect(ls.segments[3].structure_tags).toEqual(['bottom_absorption', 'deep_valley'])
    expect(Object.keys(ls.coverage.tradable_structure_bars_all_confidence)).toEqual([...STRUCTURE_TAG_ORDER])

    // Round-trip through the pretty file form, as the consumer reads it.
    const reread = JSON.parse(JSON.stringify(ls, null, 2))
    const check = await validateLabelSet(reread)
    expect(check.errors).toEqual([])
    expect(check.ok).toBe(true)
    expect(check.hash_ok).toBe(true)
    expect(check.structure_tag_vocabulary).toEqual(STRUCTURE_TAG_ORDER)
  })

  it('is deterministic, and a tag toggle alone flips the hash', async () => {
    labelAll(['oscillation', 'uptrend', 'downtrend', 'sideways', 'ambiguous'])
    const a = await exportCurrent()
    const b = await exportCurrent()
    expect(canonicalLabelSetString(a)).toBe(canonicalLabelSetString(b))
    expect(a.content_hash_sha256).toBe(b.content_hash_sha256)
    st().setCurrentIdx(2)
    st().toggleStructureTag('deep_peak')
    const c = await exportCurrent()
    expect(c.content_hash_sha256).not.toBe(a.content_hash_sha256)
    expect(c.created_at_utc).toBe(a.created_at_utc) // tags do not restamp review time
    st().toggleStructureTag('deep_peak')
    const d = await exportCurrent()
    expect(d.content_hash_sha256).toBe(a.content_hash_sha256)
  })
})

describe('historical (4-tag) files', () => {
  it('the golden pre-extension file still verifies under the unchanged hash rule', async () => {
    expect(await recomputeLabelSetHash(clone(GOLDEN_OLD_LABEL_SET) as unknown as Record<string, unknown>)).toBe(GOLDEN_OLD_HASH)
    const check = await validateLabelSet(clone(GOLDEN_OLD_LABEL_SET))
    expect(check.errors).toEqual([])
    expect(check.ok).toBe(true)
    expect(check.structure_tag_vocabulary).toEqual(STRUCTURE_TAG_ORDER.slice(0, 4))
  })

  it('reads deep tags in an old file as not_available, never as absent', () => {
    const vocab = GOLDEN_OLD_LABEL_SET.structure_tag_vocabulary
    const seg1 = GOLDEN_OLD_LABEL_SET.segments[1].structure_tags
    expect(structureTagStatus(vocab, seg1, 'bearish_rebound')).toBe('present')
    expect(structureTagStatus(vocab, seg1, 'bullish_pullback')).toBe('not_tagged')
    expect(structureTagStatus(vocab, seg1, 'deep_valley')).toBe('not_available')
    expect(structureTagStatus(vocab, seg1, 'deep_peak')).toBe('not_available')
    expect(structureTagStatus(STRUCTURE_TAG_ORDER, [], 'deep_peak')).toBe('not_tagged')
  })
})

describe('validator rejections', () => {
  async function resigned(mutate: (d: Record<string, unknown>) => void) {
    const d = clone(GOLDEN_OLD_LABEL_SET) as unknown as Record<string, unknown>
    mutate(d)
    d.content_hash_sha256 = await recomputeLabelSetHash(d)
    return validateLabelSet(d)
  }

  it('a deep tag inside a file that declares the old 4-tag vocabulary', async () => {
    const check = await resigned((d) => {
      ;(d.segments as { structure_tags: string[] }[])[0].structure_tags = ['deep_valley']
    })
    expect(check.ok).toBe(false)
    expect(check.errors.join()).toMatch(/outside this file's structure_tag_vocabulary.*newer vocabulary/)
  })

  it('an unknown tag, an unknown vocabulary, unsorted tags, and a tampered file', async () => {
    expect((await resigned((d) => {
      ;(d.segments as { structure_tags: string[] }[])[0].structure_tags = ['double_bottom']
    })).ok).toBe(false)
    expect((await resigned((d) => {
      d.structure_tag_vocabulary = [...STRUCTURE_TAG_ORDER, 'impulse']
    })).errors.join()).toMatch(/not a known vocabulary/)
    expect((await resigned((d) => {
      ;(d.segments as { structure_tags: string[] }[])[1].structure_tags = ['top_absorption', 'bearish_rebound']
      const cov = d.coverage as Record<string, Record<string, number>>
      cov.tradable_structure_bars_all_confidence.top_absorption = 8
      cov.tradable_structure_bars_high_confidence.top_absorption = 8
    })).errors.join()).toMatch(/canonical/)

    const tampered = clone(GOLDEN_OLD_LABEL_SET) as unknown as Record<string, unknown>
    ;(tampered.segments as { primary_label: string }[])[0].primary_label = 'uptrend'
    const check = await validateLabelSet(tampered)
    expect(check.hash_ok).toBe(false)
  })

  it('a different label_set_version is hard-rejected', async () => {
    const check = await resigned((d) => { d.label_set_version = 'manual_regime_audit_v2' })
    expect(check.ok).toBe(false)
  })
})
