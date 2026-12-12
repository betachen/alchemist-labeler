// Reader-side validator for signed manual_regime_audit_v1 label_set files —
// both the historical 4-tag files and the current 6-tag files.
//
// Mirrors what downstream consumers must check, so a producer regression is
// caught here first:
//   version     label_set_version == manual_regime_audit_v1 (hard reject others)
//   hash        content_hash_sha256 recomputes (canonical JSON, field = "")
//   vocabulary  primary_vocabulary is the fixed 6; structure_tag_vocabulary is
//               one of HISTORICAL_STRUCTURE_TAG_VOCABULARIES; every segment tag
//               is inside THIS FILE's declared vocabulary, unique, canonical order
//   geometry    contiguous, on the bar grid, anchored at is_range.start_ms,
//               ending at is_range.end_ms (pre-fix files) or one bar past it
//   coverage    the file's coverage block recomputes from its segments; the
//               structure-tag blocks are keyed by exactly the file's vocabulary
//
// The hash rule is unchanged by the deep_valley / deep_peak extension, so every
// file signed before it still verifies byte-for-byte.

import { canonicalJson } from './canonicalJson'
import { sha256Hex } from './sha256'
import {
  HISTORICAL_STRUCTURE_TAG_VOCABULARIES,
  PRIMARY_VOCABULARY,
  STRUCTURE_TAG_ORDER,
  isPrimaryLabel,
  isStructureTag,
} from '../types/segment'
import type { StructureTag } from '../types/segment'

export const LABEL_SET_VERSION = 'manual_regime_audit_v1'

const REQUIRED_TOP_LEVEL = [
  'label_set_version',
  'labeler_id',
  'market',
  'timeframe',
  'is_range',
  'primary_vocabulary',
  'structure_tag_vocabulary',
  'segments',
  'coverage',
  'content_hash_sha256',
  'created_at_utc',
] as const

const REQUIRED_SEGMENT = ['start_ms', 'end_ms', 'primary_label', 'structure_tags'] as const
const CONFIDENCE_VALUES: ReadonlySet<string> = new Set(['high', 'medium', 'low'])
const AUDIT_MODE_VALUES: ReadonlySet<string> = new Set(['blind', 'assisted'])
const TF_UNIT_MS: Record<string, number> = { m: 60_000, h: 3_600_000, d: 86_400_000 }

export interface LabelSetCheck {
  ok: boolean
  errors: string[]
  stored_hash: string | null
  recomputed_hash: string | null
  hash_ok: boolean
  // The tags this file's reviewer could set. null if the field is missing or
  // not a known vocabulary.
  structure_tag_vocabulary: StructureTag[] | null
  segment_count: number
}

// How a consumer must read one (segment, tag) pair. Structure tags are
// optional and positive-only:
//   present        the reviewer set the tag on this segment
//   not_tagged     the tag was available but not set — NOT a confirmed negative
//                  (tagging is optional and never part of the export gate)
//   not_available  the tag is outside this file's structure_tag_vocabulary, so
//                  the reviewer could not have set it — unknown, never "absent".
//                  Every file signed before the 5/6 extension reads
//                  deep_valley / deep_peak as not_available.
export type StructureTagStatus = 'present' | 'not_tagged' | 'not_available'

export function structureTagStatus(
  fileVocabulary: readonly string[],
  segmentTags: readonly string[],
  tag: StructureTag,
): StructureTagStatus {
  if (segmentTags.includes(tag)) return 'present'
  return fileVocabulary.includes(tag) ? 'not_tagged' : 'not_available'
}

export function barStepMsForTimeframe(timeframe: string): number | null {
  const m = /^(\d+)([mhd])$/.exec(timeframe)
  if (!m) return null
  return Number(m[1]) * TF_UNIT_MS[m[2]]
}

export async function recomputeLabelSetHash(doc: Record<string, unknown>): Promise<string> {
  return sha256Hex(canonicalJson({ ...doc, content_hash_sha256: '' }))
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function sameList(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i])
}

function matchVocabulary(raw: unknown): StructureTag[] | null {
  if (!Array.isArray(raw)) return null
  for (const v of HISTORICAL_STRUCTURE_TAG_VOCABULARIES) {
    if (sameList(raw, v)) return [...v]
  }
  return null
}

function sameNumberRecord(a: unknown, b: Record<string, number>): boolean {
  if (!isRecord(a)) return false
  const ka = Object.keys(a).sort()
  const kb = Object.keys(b).sort()
  return sameList(ka, kb) && kb.every((k) => a[k] === b[k])
}

export async function validateLabelSet(doc: unknown): Promise<LabelSetCheck> {
  const errors: string[] = []
  const result: LabelSetCheck = {
    ok: false,
    errors,
    stored_hash: null,
    recomputed_hash: null,
    hash_ok: false,
    structure_tag_vocabulary: null,
    segment_count: 0,
  }
  if (!isRecord(doc)) {
    errors.push('document is not a JSON object')
    return result
  }
  if (doc.label_set_version !== LABEL_SET_VERSION) {
    errors.push(
      `label_set_version ${JSON.stringify(doc.label_set_version)} != ${LABEL_SET_VERSION}; ` +
        'unknown versions must be hard-rejected',
    )
    return result
  }
  const missing = REQUIRED_TOP_LEVEL.filter((k) => !(k in doc))
  if (missing.length > 0) errors.push(`missing top-level keys: ${missing.join(', ')}`)

  // ── hash ────────────────────────────────────────────────────────────────
  if (typeof doc.content_hash_sha256 === 'string' && /^[0-9a-f]{64}$/.test(doc.content_hash_sha256)) {
    result.stored_hash = doc.content_hash_sha256
    try {
      result.recomputed_hash = await recomputeLabelSetHash(doc)
      result.hash_ok = result.recomputed_hash === result.stored_hash
      if (!result.hash_ok) {
        errors.push(
          `content hash mismatch: stored ${result.stored_hash.slice(0, 16)}…, ` +
            `recomputed ${result.recomputed_hash.slice(0, 16)}… (edited after signing?)`,
        )
      }
    } catch (e) {
      errors.push(`cannot canonicalize document: ${e instanceof Error ? e.message : String(e)}`)
    }
  } else {
    errors.push('content_hash_sha256 is not a 64-char lowercase hex string')
  }

  // ── vocabulary ──────────────────────────────────────────────────────────
  if (!Array.isArray(doc.primary_vocabulary) || !sameList(doc.primary_vocabulary, PRIMARY_VOCABULARY)) {
    errors.push(`primary_vocabulary is not ${JSON.stringify(PRIMARY_VOCABULARY)}`)
  }
  const vocab = matchVocabulary(doc.structure_tag_vocabulary)
  result.structure_tag_vocabulary = vocab
  if (vocab === null) {
    errors.push(
      `structure_tag_vocabulary ${JSON.stringify(doc.structure_tag_vocabulary)} is not a known ` +
        'vocabulary (expected a prefix of the append-only STRUCTURE_TAG_ORDER; newer producer?)',
    )
  }

  // ── segments + geometry ─────────────────────────────────────────────────
  const step = typeof doc.timeframe === 'string' ? barStepMsForTimeframe(doc.timeframe) : null
  if (step === null) errors.push(`unparseable timeframe ${JSON.stringify(doc.timeframe)}`)
  const isRange = isRecord(doc.is_range) ? doc.is_range : null
  const startMs = isRange && Number.isInteger(isRange.start_ms) ? (isRange.start_ms as number) : null
  const endMs   = isRange && Number.isInteger(isRange.end_ms)   ? (isRange.end_ms as number)   : null
  if (startMs === null || endMs === null || endMs <= startMs) errors.push('is_range is missing or empty')

  const rawSegments = Array.isArray(doc.segments) ? doc.segments : null
  if (!rawSegments || rawSegments.length === 0) {
    errors.push('segments is missing or empty')
    result.ok = errors.length === 0
    return result
  }
  result.segment_count = rawSegments.length
  const allowedTags: readonly string[] = vocab ?? STRUCTURE_TAG_ORDER

  // Coverage accumulators (recomputed below against the stored block).
  const core = { uptrend: 0, downtrend: 0, oscillation: 0 }
  const riskAll = { transition: 0 }
  const riskHigh = { transition: 0 }
  const excluded = { sideways: 0, ambiguous: 0 }
  const tagsAll: Record<string, number> = {}
  const tagsHigh: Record<string, number> = {}
  for (const t of allowedTags) { tagsAll[t] = 0; tagsHigh[t] = 0 }
  let geometryOk = true

  let prevEnd: number | null = null
  rawSegments.forEach((seg: unknown, i: number) => {
    if (!isRecord(seg)) { errors.push(`segment ${i} is not an object`); geometryOk = false; return }
    const absent = REQUIRED_SEGMENT.filter((k) => !(k in seg))
    if (absent.length > 0) { errors.push(`segment ${i} missing ${absent.join(', ')}`); geometryOk = false; return }
    const s = seg.start_ms, e = seg.end_ms
    if (!Number.isInteger(s) || !Number.isInteger(e) || (e as number) <= (s as number)) {
      errors.push(`segment ${i} has an empty, inverted or non-integer range`); geometryOk = false; return
    }
    const a = s as number, b = e as number
    if (step !== null && (a % step !== 0 || b % step !== 0)) {
      errors.push(`segment ${i} [${a}, ${b}) is off the ${String(doc.timeframe)} bar grid`); geometryOk = false
    }
    if (i === 0 && startMs !== null && a !== startMs) {
      errors.push(`first segment starts at ${a}, is_range starts at ${startMs}`); geometryOk = false
    }
    if (prevEnd !== null && a !== prevEnd) {
      errors.push(`${a > prevEnd ? 'gap' : 'overlap'} between segments ${i - 1} and ${i}`); geometryOk = false
    }
    prevEnd = b

    const label = seg.primary_label
    if (!isPrimaryLabel(label)) errors.push(`segment ${i} primary_label ${JSON.stringify(label)} outside the vocabulary`)
    const conf = seg.label_confidence
    if (conf !== undefined && (typeof conf !== 'string' || !CONFIDENCE_VALUES.has(conf))) {
      errors.push(`segment ${i} label_confidence ${JSON.stringify(conf)} invalid`)
    }
    const mode = seg.audit_mode
    if (mode !== undefined && (typeof mode !== 'string' || !AUDIT_MODE_VALUES.has(mode))) {
      errors.push(`segment ${i} audit_mode ${JSON.stringify(mode)} invalid`)
    }
    if (seg.reviewed_at_utc !== undefined && Number.isNaN(Date.parse(String(seg.reviewed_at_utc)))) {
      errors.push(`segment ${i} reviewed_at_utc is not a timestamp`)
    }

    const tags = seg.structure_tags
    if (!Array.isArray(tags)) {
      errors.push(`segment ${i} structure_tags is not an array`)
    } else {
      const outside = tags.filter((t) => !allowedTags.includes(t as string))
      if (outside.length > 0) {
        const known = outside.filter(isStructureTag)
        errors.push(
          `segment ${i} structure_tags ${JSON.stringify(outside)} outside this file's ` +
            `structure_tag_vocabulary` + (known.length > 0 ? ' (tag exists only in a newer vocabulary)' : ''),
        )
      } else if (new Set(tags).size !== tags.length) {
        errors.push(`segment ${i} structure_tags has duplicates`)
      } else {
        const order = tags.map((t) => allowedTags.indexOf(t as string))
        if (order.some((v, k) => k > 0 && v < order[k - 1])) {
          errors.push(`segment ${i} structure_tags not in canonical STRUCTURE_TAG_ORDER`)
        }
      }
    }

    if (step === null || !isPrimaryLabel(label)) return
    const bars = (b - a) / step
    const high = conf === 'high'
    if (label === 'uptrend' || label === 'downtrend' || label === 'oscillation') {
      if (high) core[label] += bars
    } else if (label === 'transition') {
      riskAll.transition += bars
      if (high) riskHigh.transition += bars
    } else {
      excluded[label] += bars
    }
    if (Array.isArray(tags)) {
      for (const t of tags) {
        if (typeof t !== 'string' || !(t in tagsAll)) continue
        tagsAll[t] += bars
        if (high) tagsHigh[t] += bars
      }
    }
  })

  if (prevEnd !== null && endMs !== null && step !== null && prevEnd !== endMs && prevEnd !== endMs + step) {
    errors.push(`last segment ends at ${prevEnd}; expected is_range.end_ms (${endMs}) or one bar past it`)
    geometryOk = false
  }

  // ── coverage ────────────────────────────────────────────────────────────
  const cov = isRecord(doc.coverage) ? doc.coverage : null
  if (!cov) {
    errors.push('coverage block missing')
  } else if (geometryOk && step !== null) {
    const expected: Record<string, unknown> = {
      selected_audit_segments: rawSegments.length,
      reviewed_segments: rawSegments.length,
      core_regime_high_confidence_bars: core,
      risk_filter_bars_all_confidence: riskAll,
      risk_filter_bars_high_confidence: riskHigh,
      excluded_low_weight_bars: excluded,
      tradable_structure_bars_all_confidence: tagsAll,
      tradable_structure_bars_high_confidence: tagsHigh,
    }
    for (const [key, want] of Object.entries(expected)) {
      const got = cov[key]
      const same = typeof want === 'number'
        ? got === want
        : sameNumberRecord(got, want as Record<string, number>)
      if (!same) {
        errors.push(`coverage.${key} = ${JSON.stringify(got)} does not recompute (expected ${JSON.stringify(want)})`)
      }
    }
  }

  result.ok = errors.length === 0
  return result
}
