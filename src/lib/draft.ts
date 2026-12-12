// Working-draft persistence for in-progress (not yet exportable) label sessions.
//
// A signed label_set can only be saved once EVERY segment is terminal, so until
// then the work lives only in browser memory. A draft is the unsigned snapshot
// of the label layer that survives a reload, a server restart or a move to a
// different labeler instance:
//
//   * autosaved to localStorage on every label mutation (same origin only —
//     host:port; a different port is a different store);
//   * exported / imported as a `<window_id>.labeler-draft.json` file, which is
//     how progress moves between instances;
//   * also produced by scripts/rescue-draft-from-console.js from an OLD tab
//     that predates this module.
//
// Drafts are NOT label sets: never written to the label output dir, never
// signed, never consumed downstream. A signed label_set can also be imported
// here (resume a saved window, e.g. to add deep_valley / deep_peak tags); it
// must verify and match the loaded precompute exactly.

import type { Precompute, WindowEntry } from '../types/manifest'
import type {
  AuditMode,
  LabelConfidence,
  PrimaryLabel,
  Segment,
  SegmentState,
  StructureTag,
} from '../types/segment'
import { isPrimaryLabel, isStructureTag, sortStructureTags } from '../types/segment'
import { canonicalJson } from './canonicalJson'
import { validateLabelSet } from './labelSetValidator'

export const DRAFT_VERSION = 'alchemist_labeler_draft_v1'

export interface DraftSegment {
  idx: number
  pl_start_ms: number
  pl_end_ms: number
  end_ms_override: number | null
  primary_label: PrimaryLabel | null
  structure_tags: StructureTag[]
  label_confidence: LabelConfidence
  audit_mode: AuditMode
  state: SegmentState
  was_rejected: boolean
  reject_count: number
  reviewed_at_ms: number | null
}

export interface LastSaveInfo {
  content_hash_sha256: string
  path: string
  saved_at_ms: number
}

export interface LabelDraft {
  draft_version: typeof DRAFT_VERSION
  producer: 'labeler' | 'console-rescue'
  manifest_version: string | null
  window_id: string
  market: string
  interval: string
  is_range: { start_ms: number; end_ms: number }
  segmenter: Precompute['segmenter']
  segment_count: number
  current_idx: number
  session_audit_mode: AuditMode
  saved_at_ms: number
  // Last successful formal Save of this window from this browser, if any.
  last_save?: LastSaveInfo | null
  segments: DraftSegment[]
}

export interface DraftContext {
  manifestVersion: string | null
  window: WindowEntry
  precompute: Precompute
  barStepMs: number
}

export interface RestoredLabels {
  source: 'draft' | 'label_set'
  segments: Segment[]
  currentIdx: number
  // Session blind/assisted mode to resume with; null = keep the current one
  // (a label_set records per-segment audit_mode, not a session mode).
  sessionAuditMode: AuditMode | null
  terminal: number
  tagged: number
  total: number
  savedAtMs: number | null
  warnings: string[]
}

export class DraftImportError extends Error {}

const STATES: ReadonlySet<string> = new Set<SegmentState>([
  'unreviewed', 'human_prelabel', 'overlay_revealed', 'accepted', 'edited',
])
const CONFIDENCES: ReadonlySet<string> = new Set<LabelConfidence>(['high', 'medium', 'low'])
const MODES: ReadonlySet<string> = new Set<AuditMode>(['blind', 'assisted'])

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isTerminal(state: SegmentState): boolean {
  return state === 'accepted' || state === 'edited'
}

// ── build ────────────────────────────────────────────────────────────────

export function buildDraft(
  ctx: DraftContext,
  segments: readonly Segment[],
  currentIdx: number,
  sessionAuditMode: AuditMode,
  lastSave: LastSaveInfo | null = null,
  nowMs: number = Date.now(),
): LabelDraft {
  return {
    draft_version: DRAFT_VERSION,
    producer: 'labeler',
    manifest_version: ctx.manifestVersion,
    window_id: ctx.window.window_id,
    market: ctx.window.market,
    interval: ctx.window.interval,
    is_range: { start_ms: ctx.window.is_range.start_ms, end_ms: ctx.window.is_range.end_ms },
    segmenter: ctx.precompute.segmenter,
    segment_count: segments.length,
    current_idx: currentIdx,
    session_audit_mode: sessionAuditMode,
    saved_at_ms: nowMs,
    last_save: lastSave,
    segments: segments.map((s) => ({
      idx: s.idx,
      pl_start_ms: s.pl_start_ms,
      pl_end_ms: s.pl_end_ms,
      end_ms_override: s.end_ms_override,
      primary_label: s.primary_label,
      structure_tags: [...s.structure_tags],
      label_confidence: s.label_confidence,
      audit_mode: s.audit_mode,
      state: s.state,
      was_rejected: s.was_rejected,
      reject_count: s.reject_count,
      reviewed_at_ms: s.reviewed_at_ms,
    })),
  }
}

export function hasLabelProgress(segments: readonly Segment[]): boolean {
  return segments.some((s) => s.state !== 'unreviewed' || s.structure_tags.length > 0)
}

// ── identity checks shared by both import paths ──────────────────────────

function checkWindowIdentity(
  where: string,
  got: { market: unknown; interval: unknown; is_range: unknown; segmenter: unknown },
  ctx: DraftContext,
): void {
  const w = ctx.window
  if (got.market !== w.market || got.interval !== w.interval) {
    throw new DraftImportError(
      `${where} is ${String(got.market)}/${String(got.interval)}, this window is ${w.market}/${w.interval}`,
    )
  }
  const r = isRecord(got.is_range) ? got.is_range : null
  if (!r || r.start_ms !== w.is_range.start_ms || r.end_ms !== w.is_range.end_ms) {
    throw new DraftImportError(
      `${where} is_range ${JSON.stringify(got.is_range)} != this window ` +
        `${JSON.stringify(w.is_range)}`,
    )
  }
  if (got.segmenter === undefined || canonicalJson(got.segmenter) !== canonicalJson(ctx.precompute.segmenter)) {
    throw new DraftImportError(
      `${where} segmenter ${JSON.stringify(got.segmenter ?? null)} != loaded precompute ` +
        `${JSON.stringify(ctx.precompute.segmenter)}; a re-segmented precompute is a different segment grid`,
    )
  }
}

// Every segment keeps >= 1 bar, the partition is gap-free, and the last
// segment ends at its precompute end (not editable).
function checkPartition(segments: readonly Segment[], barStepMs: number): void {
  const n = segments.length
  for (let i = 0; i < n; i++) {
    const s = segments[i]
    const end = s.end_ms_override ?? s.pl_end_ms
    const start = i === 0 ? s.pl_start_ms : (segments[i - 1].end_ms_override ?? segments[i - 1].pl_end_ms) + barStepMs
    if (s.end_ms_override !== null) {
      if (i === n - 1) throw new DraftImportError('last segment carries a boundary override; its end is fixed')
      if (barStepMs > 0 && (s.end_ms_override - segments[0].pl_start_ms) % barStepMs !== 0) {
        throw new DraftImportError(`segment ${i} boundary override is off the bar grid`)
      }
    }
    if (end < start) throw new DraftImportError(`segment ${i} would have no bars after boundary edits`)
  }
}

function summarize(
  source: RestoredLabels['source'],
  segments: Segment[],
  currentIdx: number,
  mode: AuditMode | null,
  savedAtMs: number | null,
  warnings: string[],
): RestoredLabels {
  return {
    source,
    segments,
    currentIdx: Math.min(Math.max(0, currentIdx), Math.max(0, segments.length - 1)),
    sessionAuditMode: mode,
    terminal: segments.filter((s) => isTerminal(s.state)).length,
    tagged: segments.filter((s) => s.structure_tags.length > 0).length,
    total: segments.length,
    savedAtMs,
    warnings,
  }
}

// ── restore a draft ──────────────────────────────────────────────────────

// Overlay a draft's label layer on the precompute-derived `base` segments.
// Strict: any identity mismatch or unknown value refuses the whole draft rather
// than silently dropping part of the reviewer's work.
export function restoreDraft(raw: unknown, ctx: DraftContext, base: readonly Segment[]): RestoredLabels {
  if (!isRecord(raw) || raw.draft_version !== DRAFT_VERSION) {
    throw new DraftImportError(`not a ${DRAFT_VERSION} draft`)
  }
  if (raw.window_id !== ctx.window.window_id) {
    throw new DraftImportError(
      `draft is for window ${JSON.stringify(raw.window_id)}, this page is ${ctx.window.window_id}`,
    )
  }
  checkWindowIdentity('draft', { market: raw.market, interval: raw.interval, is_range: raw.is_range, segmenter: raw.segmenter }, ctx)
  const segs = raw.segments
  if (!Array.isArray(segs) || segs.length !== base.length || raw.segment_count !== base.length) {
    throw new DraftImportError(
      `draft has ${Array.isArray(segs) ? segs.length : 0} segments, the loaded precompute has ${base.length}`,
    )
  }

  const out: Segment[] = base.map((b, i) => {
    const d = segs[i]
    if (!isRecord(d)) throw new DraftImportError(`draft segment ${i} is not an object`)
    if (d.idx !== i || d.pl_start_ms !== b.pl_start_ms || d.pl_end_ms !== b.pl_end_ms) {
      throw new DraftImportError(
        `draft segment ${i} [${String(d.pl_start_ms)}, ${String(d.pl_end_ms)}] does not match ` +
          `precompute segment [${b.pl_start_ms}, ${b.pl_end_ms}]`,
      )
    }
    const override = d.end_ms_override
    if (override !== null && !Number.isInteger(override)) {
      throw new DraftImportError(`draft segment ${i} end_ms_override invalid`)
    }
    if (d.primary_label !== null && !isPrimaryLabel(d.primary_label)) {
      throw new DraftImportError(`draft segment ${i} primary_label ${JSON.stringify(d.primary_label)} unknown`)
    }
    if (!Array.isArray(d.structure_tags) || !d.structure_tags.every(isStructureTag)) {
      throw new DraftImportError(`draft segment ${i} structure_tags ${JSON.stringify(d.structure_tags)} has unknown tags`)
    }
    if (typeof d.label_confidence !== 'string' || !CONFIDENCES.has(d.label_confidence)) {
      throw new DraftImportError(`draft segment ${i} label_confidence invalid`)
    }
    if (typeof d.audit_mode !== 'string' || !MODES.has(d.audit_mode)) {
      throw new DraftImportError(`draft segment ${i} audit_mode invalid`)
    }
    if (typeof d.state !== 'string' || !STATES.has(d.state)) {
      throw new DraftImportError(`draft segment ${i} state ${JSON.stringify(d.state)} invalid`)
    }
    const reviewed = d.reviewed_at_ms
    if (reviewed !== null && !(typeof reviewed === 'number' && Number.isFinite(reviewed))) {
      throw new DraftImportError(`draft segment ${i} reviewed_at_ms invalid`)
    }
    const state = d.state as SegmentState
    if (isTerminal(state) && (d.primary_label === null || reviewed === null)) {
      throw new DraftImportError(`draft segment ${i} is ${state} without primary_label / reviewed_at_ms`)
    }
    const rejectCount = d.reject_count
    if (typeof d.was_rejected !== 'boolean' || !Number.isInteger(rejectCount) || (rejectCount as number) < 0) {
      throw new DraftImportError(`draft segment ${i} reject bookkeeping invalid`)
    }
    return {
      ...b,
      end_ms_override: override as number | null,
      primary_label: d.primary_label as PrimaryLabel | null,
      structure_tags: sortStructureTags(d.structure_tags as StructureTag[]),
      label_confidence: d.label_confidence as LabelConfidence,
      audit_mode: d.audit_mode as AuditMode,
      state,
      was_rejected: d.was_rejected,
      reject_count: rejectCount as number,
      reviewed_at_ms: reviewed as number | null,
    }
  })
  checkPartition(out, ctx.barStepMs)

  const warnings: string[] = []
  if (raw.manifest_version !== ctx.manifestVersion) {
    warnings.push(
      `draft came from manifest ${JSON.stringify(raw.manifest_version)}, this page uses ` +
        `${JSON.stringify(ctx.manifestVersion)} (window identity matched)`,
    )
  }
  const mode = typeof raw.session_audit_mode === 'string' && MODES.has(raw.session_audit_mode)
    ? (raw.session_audit_mode as AuditMode)
    : 'blind'
  const currentIdx = Number.isInteger(raw.current_idx) ? (raw.current_idx as number) : 0
  const savedAt = typeof raw.saved_at_ms === 'number' ? raw.saved_at_ms : null
  return summarize('draft', out, currentIdx, mode, savedAt, warnings)
}

// ── import a signed label_set ────────────────────────────────────────────

// Map a signed label_set back onto the loaded precompute so a saved window can
// be resumed. The file must verify (hash + schema) and its segments must map
// 1:1 onto the precompute segments with half-open boundaries.
export async function restoreLabelSet(
  raw: unknown,
  ctx: DraftContext,
  base: readonly Segment[],
  reviewerId: string,
): Promise<RestoredLabels> {
  const check = await validateLabelSet(raw)
  if (!check.ok || !isRecord(raw)) {
    throw new DraftImportError(`label_set does not verify: ${check.errors.slice(0, 3).join('; ')}`)
  }
  checkWindowIdentity('label_set', { market: raw.market, interval: raw.timeframe, is_range: raw.is_range, segmenter: raw.segmenter }, ctx)
  const segs = raw.segments as Record<string, unknown>[]
  if (segs.length !== base.length) {
    throw new DraftImportError(`label_set has ${segs.length} segments, the loaded precompute has ${base.length}`)
  }
  const step = ctx.barStepMs
  const n = base.length
  const lastEnd = segs[n - 1].end_ms as number
  if (lastEnd !== base[n - 1].pl_end_ms + step) {
    throw new DraftImportError(
      'label_set does not end one bar past the last precompute segment; it predates the ' +
        'half-open boundary convention and cannot be mapped onto this grid',
    )
  }

  const warnings: string[] = []
  const out: Segment[] = base.map((b, i) => {
    const s = segs[i]
    const inclusiveEnd = (s.end_ms as number) - step
    const override = i === n - 1 || inclusiveEnd === b.pl_end_ms ? null : inclusiveEnd
    const reviewedAt = Date.parse(String(s.reviewed_at_utc))
    if (Number.isNaN(reviewedAt)) {
      throw new DraftImportError(`label_set segment ${i} has no reviewed_at_utc`)
    }
    const source = s.source
    const state: SegmentState = source === 'edited' ? 'edited' : 'accepted'
    const rejected = source === 'rejected_then_relabeled'
    if (typeof s.sampling_reason === 'string' && s.sampling_reason !== b.sampling_reason && warnings.length < 5) {
      warnings.push(`segment ${i} sampling_reason in file (${s.sampling_reason}) differs from precompute (${b.sampling_reason})`)
    }
    return {
      ...b,
      end_ms_override: override,
      primary_label: s.primary_label as PrimaryLabel,
      structure_tags: sortStructureTags(s.structure_tags as StructureTag[]),
      label_confidence: (s.label_confidence as LabelConfidence | undefined) ?? 'high',
      audit_mode: (s.audit_mode as AuditMode | undefined) ?? 'blind',
      state,
      was_rejected: rejected,
      reject_count: rejected ? Math.max(1, b.reject_count) : 0,
      reviewed_at_ms: reviewedAt,
    }
  })
  checkPartition(out, step)
  // First segment must start at the precompute start (validator already
  // checked contiguity and is_range anchoring).
  if ((segs[0].start_ms as number) !== base[0].pl_start_ms) {
    throw new DraftImportError('label_set first segment does not start at the precompute start')
  }

  const reviewers = new Set(segs.map((s) => s.reviewer_id).filter((r) => r !== undefined))
  if (reviewers.size > 0 && !(reviewers.size === 1 && reviewers.has(reviewerId))) {
    warnings.push(`file reviewer_id ${[...reviewers].join(', ')} != session reviewer ${reviewerId}; re-saving stamps ${reviewerId}`)
  }
  const vocab = check.structure_tag_vocabulary ?? []
  const missingTags = ['deep_valley', 'deep_peak'].filter((t) => !vocab.includes(t as StructureTag))
  if (missingTags.length > 0) {
    warnings.push(
      `file predates ${missingTags.join(' / ')}: those tags were never assessed in it ` +
        '(not "absent"); set them now if you review for them',
    )
  }
  const createdAt = Date.parse(String(raw.created_at_utc))
  return summarize('label_set', out, 0, null, Number.isNaN(createdAt) ? null : createdAt, warnings)
}

// Parse an imported JSON file and dispatch on its kind.
export async function restoreFromImportedText(
  text: string,
  ctx: DraftContext,
  base: readonly Segment[],
  reviewerId: string,
): Promise<RestoredLabels> {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (e) {
    throw new DraftImportError(`not JSON: ${e instanceof Error ? e.message : String(e)}`)
  }
  if (isRecord(raw) && raw.draft_version === DRAFT_VERSION) return restoreDraft(raw, ctx, base)
  if (isRecord(raw) && typeof raw.label_set_version === 'string') return restoreLabelSet(raw, ctx, base, reviewerId)
  throw new DraftImportError(`neither a ${DRAFT_VERSION} draft nor a signed label_set`)
}

// ── storage / files ──────────────────────────────────────────────────────

export function draftStorageKey(manifestVersion: string | null, windowId: string): string {
  return `alchemist-labeler:draft:${manifestVersion ?? '-'}:${windowId}`
}

export function draftFilename(windowId: string): string {
  return `${windowId}.labeler-draft.json`
}

export function draftPrettyJson(draft: unknown): string {
  return JSON.stringify(draft, null, 2) + '\n'
}

export function downloadJsonText(text: string, filename: string): void {
  const blob = new Blob([text], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
