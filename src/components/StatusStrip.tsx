import type { ReactNode } from 'react'
import { useLabelSession } from '../stores/labelSessionStore'
import { PRIMARY_VOCABULARY, STRUCTURE_TAG_ORDER, sortStructureTags, terminalDisplayState } from '../types/segment'
import type { LabelConfidence, PrimaryLabel, SegmentState, StructureTag } from '../types/segment'
import { PRIMARY_LABEL_HELP, STRUCTURE_TAG_HELP, TAG_USAGE_NOTE } from '../lib/labelHelp'
import { HelpOverview, HoverTip, LabelHelpCard } from './HoverTip'

function fmtUtc(ms: number): string {
  const d = new Date(ms)
  const yyyy = d.getUTCFullYear()
  const mm   = String(d.getUTCMonth() + 1).padStart(2, '0')
  const dd   = String(d.getUTCDate()).padStart(2, '0')
  const hh   = String(d.getUTCHours()).padStart(2, '0')
  const mi   = String(d.getUTCMinutes()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}`
}

const LABEL_COLOR: Record<PrimaryLabel, string> = {
  uptrend:     'text-[#1D9E75]',
  downtrend:   'text-[#D85A30]',
  oscillation: 'text-[#a78bfa]',
  sideways:    'text-[#94a3b8]',
  transition:  'text-[#f59e0b]',
  ambiguous:   'text-gray-500',
}

// Chip styling for the current segment's primary label in the label row.
const LABEL_CHIP_ACTIVE: Record<PrimaryLabel, string> = {
  uptrend:     'bg-[#1D9E75]/15 border-[#1D9E75] text-[#3ccf9f]',
  downtrend:   'bg-[#D85A30]/15 border-[#D85A30] text-[#f08a66]',
  oscillation: 'bg-[#a78bfa]/15 border-[#a78bfa] text-[#c4b5fd]',
  sideways:    'bg-[#94a3b8]/15 border-[#94a3b8] text-[#cbd5e1]',
  transition:  'bg-[#f59e0b]/15 border-[#f59e0b] text-[#fbbf24]',
  ambiguous:   'bg-gray-500/15 border-gray-400 text-gray-300',
}

const PRIMARY_OVERVIEW = (
  <HelpOverview
    title="主标签：每段必须选一个，按键后自动跳到下一段"
    entries={PRIMARY_VOCABULARY.map((v) => ({ help: PRIMARY_LABEL_HELP[v], value: v }))}
  />
)
const TAG_OVERVIEW = (
  <HelpOverview
    title="结构标签：可选，可多选，按一次加、再按取消，不跳段"
    entries={STRUCTURE_TAG_ORDER.map((v) => ({ help: STRUCTURE_TAG_HELP[v], value: v }))}
  />
)

const tagTip = (tag: StructureTag) => (
  <LabelHelpCard help={STRUCTURE_TAG_HELP[tag]} value={tag} note={TAG_USAGE_NOTE} />
)

const STATE_COLOR: Record<SegmentState | 'rejected_then_relabeled', string> = {
  unreviewed:              'text-gray-500',
  human_prelabel:          'text-amber-300',
  overlay_revealed:        'text-sky-300',
  accepted:                'text-[#1D9E75]',
  edited:                  'text-[#f97316]',
  rejected_then_relabeled: 'text-[#a78bfa]',
}

// Active-tag chip colours. 1–4 keep the 阶段 2b violet; the deep-structure
// tags get their own hues so they stand out on the strip.
const TAG_ACTIVE: Record<StructureTag, string> = {
  bullish_pullback:  'bg-[#a78bfa]/20 border-[#a78bfa]/60 text-[#a78bfa]',
  bearish_rebound:   'bg-[#a78bfa]/20 border-[#a78bfa]/60 text-[#a78bfa]',
  bottom_absorption: 'bg-[#a78bfa]/20 border-[#a78bfa]/60 text-[#a78bfa]',
  top_absorption:    'bg-[#a78bfa]/20 border-[#a78bfa]/60 text-[#a78bfa]',
  deep_valley:       'bg-[#22d3ee]/20 border-[#22d3ee]/70 text-[#67e8f9]',
  deep_peak:         'bg-[#fb7185]/20 border-[#fb7185]/70 text-[#fda4af]',
}

const LEGEND: { key: string; label: string; tip?: ReactNode }[] = [
  { key: 'U/D/O/S/T/A', label: 'primary label + next', tip: PRIMARY_OVERVIEW },
  { key: '1-6',         label: 'toggle tag (stays)',   tip: TAG_OVERVIEW },
  { key: 'E',           label: 'edit' },
  { key: '←/→',        label: 'nav' },
  { key: 'N',           label: 'next unreviewed' },
  { key: 'Space',       label: 'peek all' },
  { key: 'C',           label: 'confidence' },
  { key: 'M',           label: 'mode' },
]

// Keeps mouse clicks from leaving focus on a button, so a later Space / Enter
// goes to the hotkey router instead of re-clicking the button.
const noFocus = (e: React.MouseEvent) => e.preventDefault()

const EDIT_LEGEND: { key: string; label: string; tip?: ReactNode }[] = [
  { key: 'click',   label: 'set end' },
  { key: '←/→',    label: '±1 bar' },
  { key: 'Enter',   label: 'commit' },
  { key: 'Esc',     label: 'cancel' },
]

function workflowHint(state: SegmentState): string {
  switch (state) {
    case 'unreviewed':
      return 'current: 1-6 tags (optional), then U/D/O/S/T/A to mark'
    case 'human_prelabel':
    case 'overlay_revealed':
      return 'current: press U/D/O/S/T/A to mark'
    case 'accepted':
    case 'edited':
      return 'current: marked; U/D/O/S/T/A to change, 1-6 to toggle tags'
  }
}

export function StatusStrip() {
  const status              = useLabelSession((s) => s.status)
  const segments            = useLabelSession((s) => s.segments)
  const currentIdx          = useLabelSession((s) => s.currentIdx)
  const editActive          = useLabelSession((s) => s.edit.active)
  const editPendingEnd      = useLabelSession((s) => s.edit.pendingEndMs)
  const reviewerId          = useLabelSession((s) => s.reviewerId)
  const precompute          = useLabelSession((s) => s.precompute)
  const barStepMs           = useLabelSession((s) => s.barStepMs)
  const sessionAuditMode    = useLabelSession((s) => s.sessionAuditMode)
  const setLabelConfidence  = useLabelSession((s) => s.setLabelConfidence)
  const toggleStructureTag  = useLabelSession((s) => s.toggleStructureTag)

  if (status !== 'ready' || segments.length === 0) return null

  const seg  = segments[currentIdx]
  const prev = segments[currentIdx - 1] ?? null
  const firstBarMs = precompute?.bars[0]?.ms ?? null
  const prefixBars = firstBarMs !== null && barStepMs > 0
    ? Math.max(0, Math.round((segments[0].pl_start_ms - firstBarMs) / barStepMs))
    : 0
  const startMs = prev ? (prev.end_ms_override ?? prev.pl_end_ms) : seg.pl_start_ms
  const effectiveEnd = seg.end_ms_override ?? seg.pl_end_ms
  const displayEnd = editActive && editPendingEnd !== null ? editPendingEnd : effectiveEnd

  const n        = segments.length
  const labeled  = segments.filter((s) => s.state !== 'unreviewed').length
  const accepted = segments.filter((s) => s.state === 'accepted' || s.state === 'edited').length
  const displayState = terminalDisplayState(seg)
  const labelText = seg.primary_label ?? '—'
  const legend = editActive ? EDIT_LEGEND : LEGEND
  const suggestedLabel = seg.suggested_label
  const activeTags = sortStructureTags(seg.structure_tags)

  return (
    <div className="flex flex-col bg-[#0f1318] border-b border-[#2b3139] shrink-0">
      {/* Row 1 — segment info */}
      <div className="flex items-center px-4 py-2 text-xs gap-4 min-h-[36px]">
        <span className="font-mono text-gray-300">
          Seg <span className="text-white font-semibold">{currentIdx}</span>
          <span className="text-gray-600"> / {n}</span>
        </span>

        <span className="font-mono text-gray-400">
          {fmtUtc(startMs)} → {fmtUtc(displayEnd)}
          {editActive && editPendingEnd !== null && editPendingEnd !== effectiveEnd && (
            <span className="ml-2 text-[#ef4444]">
              (Δ {((editPendingEnd - effectiveEnd) / 60000).toFixed(0)}min)
            </span>
          )}
        </span>

        {currentIdx === 0 && prefixBars > 0 && (
          <span className="font-mono text-[11px] text-gray-500">
            prefix context: {prefixBars} bars before Seg 0
          </span>
        )}

        <span className="text-gray-500">primary:</span>
        <span className={`font-semibold ${seg.primary_label ? LABEL_COLOR[seg.primary_label] : 'text-gray-600'}`}>
          {labelText}
        </span>

        <span className="text-gray-500">tags:</span>
        <span className="flex items-center gap-1" data-testid="current-tags">
          {activeTags.length === 0 && <span className="text-gray-600">—</span>}
          {activeTags.map((tag) => (
            <HoverTip key={tag} tip={tagTip(tag)}>
              <span className={'cursor-help px-1.5 py-0.5 rounded border font-semibold ' + TAG_ACTIVE[tag]}>
                {STRUCTURE_TAG_HELP[tag].short} {tag}
              </span>
            </HoverTip>
          ))}
        </span>

        {suggestedLabel && sessionAuditMode === 'assisted' && (
          <span className="font-mono text-[11px] text-amber-400/80">
            sys: <span className="text-amber-300/80">{suggestedLabel}</span>
          </span>
        )}

        <span className="text-gray-500">state:</span>
        <span className={`font-semibold ${STATE_COLOR[displayState]}`}>
          {displayState}
          {seg.was_rejected && seg.state !== 'accepted' && (
            <span className="ml-1 text-gray-500 font-normal">(rejected {seg.reject_count}×)</span>
          )}
        </span>

        <span className="text-gray-500">slope:</span>
        <span className="font-mono text-gray-300">{seg.pl_slope.toFixed(2)}</span>

        <span className="ml-auto flex items-center gap-3">
          <span className="text-gray-500 font-mono">
            {accepted}/{n} done · {labeled - accepted} pending
          </span>
          <span className="text-gray-500">reviewer: <span className="text-gray-300">{reviewerId}</span></span>
        </span>
      </div>

      {/* Row 2 — primary labels (hover = plain-language help; the current
          segment's label is highlighted) + confidence once labeled */}
      {!editActive && (
        <div className="flex items-center px-4 py-1 text-[11px] gap-1.5 flex-wrap border-t border-[#1e2329]">
          <span className="text-gray-500 mr-1">主标签（按键标注并跳到下一段）:</span>
          {PRIMARY_VOCABULARY.map((label) => {
            const h = PRIMARY_LABEL_HELP[label]
            return (
              <HoverTip key={label} tip={<LabelHelpCard help={h} value={label} />}>
                <span
                  data-testid={`primary-chip-${label}`}
                  className={
                    'cursor-help px-1.5 py-0.5 rounded border font-mono ' +
                    (seg.primary_label === label
                      ? LABEL_CHIP_ACTIVE[label]
                      : 'bg-[#1e2329] border-[#2b3139] text-gray-400 hover:border-gray-500')
                  }
                >
                  <span className="font-semibold text-gray-200">{h.key}</span> {h.short}
                </span>
              </HoverTip>
            )
          })}
          {seg.primary_label !== null && <span className="text-gray-600 ml-3">conf:</span>}
          {seg.primary_label !== null && (['high', 'medium', 'low'] as LabelConfidence[]).map((c) => (
            <button
              key={c}
              type="button"
              onMouseDown={noFocus}
              onClick={() => setLabelConfidence(c)}
              className={
                'px-1.5 py-0.5 rounded font-mono border transition-colors ' +
                (seg.label_confidence === c
                  ? 'bg-[#f59e0b]/20 border-[#f59e0b]/60 text-[#f59e0b]'
                  : 'bg-[#1e2329] border-[#2b3139] text-gray-500 hover:border-gray-500')
              }
            >
              {c}
            </button>
          ))}
        </div>
      )}

      {/* Row 3 — structure tags (any segment; optional, toggle, no advance) */}
      {!editActive && (
        <div className="flex items-center px-4 py-1 text-[11px] gap-1.5 flex-wrap">
          <span className="text-gray-500 mr-1">结构标签（可选、可多选、不跳段）:</span>
          {STRUCTURE_TAG_ORDER.map((tag, i) => (
            <HoverTip key={tag} tip={tagTip(tag)} className={i === 4 ? 'ml-2' : ''}>
              <button
                type="button"
                aria-pressed={seg.structure_tags.includes(tag)}
                onMouseDown={noFocus}
                onClick={() => toggleStructureTag(tag)}
                className={
                  'px-1.5 py-0.5 rounded font-mono border transition-colors ' +
                  (seg.structure_tags.includes(tag)
                    ? TAG_ACTIVE[tag]
                    : 'bg-[#1e2329] border-[#2b3139] text-gray-500 hover:border-gray-500')
                }
              >
                {i + 1} {STRUCTURE_TAG_HELP[tag].short} {tag}
              </button>
            </HoverTip>
          ))}
        </div>
      )}

      {/* Row 4 — hotkey legend (U/D/O/S/T/A and 1-6 hover = overview) */}
      <div className="flex items-center px-4 pb-1.5 text-[10px] text-gray-600 gap-3 flex-wrap">
        <span className="font-mono text-amber-300/80 whitespace-nowrap">
          {editActive ? 'current: click target candle, then Enter' : workflowHint(seg.state)}
        </span>
        {legend.map((k) => {
          const item = (
            <span className={'whitespace-nowrap' + (k.tip ? ' cursor-help' : '')}>
              <kbd className="px-1 rounded bg-[#1e2329] text-gray-400 font-mono">{k.key}</kbd>
              <span className="ml-1">{k.label}</span>
            </span>
          )
          return k.tip
            ? <HoverTip key={k.key} tip={k.tip} width={420}>{item}</HoverTip>
            : <span key={k.key}>{item}</span>
        })}
      </div>
    </div>
  )
}
