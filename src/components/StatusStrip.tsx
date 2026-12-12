import type { ReactNode } from 'react'
import { useLabelSession } from '../stores/labelSessionStore'
import { PRIMARY_VOCABULARY, STRUCTURE_TAG_ORDER, sortStructureTags, terminalDisplayState } from '../types/segment'
import type { AuditMode, LabelConfidence, PrimaryLabel, SegmentState, StructureTag } from '../types/segment'
import {
  AUDIT_MODE_HELP, CONFIDENCE_HELP, PRIMARY_LABEL_HELP, STRUCTURE_TAG_HELP, TAG_USAGE_NOTE,
} from '../lib/labelHelp'
import { HelpOverview, HoverTip, LabelHelpCard } from './HoverTip'
import { closesByMs, segmentLines } from '../lib/segmentGeometry'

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

function ChoiceList<T extends string>({ title, items, help }: { title: string; items: T[]; help: Record<T, string> }) {
  return (
    <div>
      <div className="text-sm font-semibold text-white mb-1.5">{title}</div>
      <ul className="space-y-1">
        {items.map((v) => (
          <li key={v}><span className="font-mono text-amber-300">{v}</span>：{help[v]}</li>
        ))}
      </ul>
    </div>
  )
}
const CONFIDENCE_TIP = (
  <ChoiceList<LabelConfidence> title="置信度（按 C 或点这里循环切换，只对已标的段）"
    items={['high', 'medium', 'low']} help={CONFIDENCE_HELP} />
)
const MODE_TIP = (
  <ChoiceList<AuditMode> title="标注模式（按 M 切换，记录在每段里）" items={['blind', 'assisted']} help={AUDIT_MODE_HELP} />
)

const KBD = 'px-1 rounded bg-[#1e2329] text-gray-400 font-mono'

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

// Plain legend entries; U/D/O/S/T/A, the 1–6 tag toggles, C and M are
// rendered separately (hover help / clickable).
const LEGEND: { key: string; label: string; tip?: ReactNode }[] = [
  { key: 'E',           label: 'edit' },
  { key: '←/→',        label: 'nav' },
  { key: 'N',           label: 'next unreviewed' },
  { key: 'Space',       label: 'peek all' },
]

function LegendItem({ k, label, tip }: { k: string; label: ReactNode; tip?: ReactNode }) {
  const item = (
    <span className={'whitespace-nowrap' + (tip ? ' cursor-help' : '')}>
      <kbd className={KBD}>{k}</kbd>
      <span className="ml-1">{label}</span>
    </span>
  )
  return tip ? <HoverTip tip={tip} width={420}>{item}</HoverTip> : item
}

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
  const cycleConfidence     = useLabelSession((s) => s.cycleConfidence)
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
  const suggestedLabel = seg.suggested_label
  const activeTags = sortStructureTags(seg.structure_tags)
  // Slope over the segment's effective bars (live while dragging the end).
  const slope = precompute
    ? segmentLines(
        segments, closesByMs(precompute), barStepMs,
        editActive && editPendingEnd !== null ? { segIdx: currentIdx, endMs: editPendingEnd } : null,
      )[currentIdx].slope
    : seg.pl_slope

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
        {seg.primary_label ? (
          <HoverTip tip={<LabelHelpCard help={PRIMARY_LABEL_HELP[seg.primary_label]} value={seg.primary_label} />}>
            <span className={`cursor-help font-semibold ${LABEL_COLOR[seg.primary_label]}`}>{labelText}</span>
          </HoverTip>
        ) : (
          <span className="font-semibold text-gray-600">{labelText}</span>
        )}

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
        <span className="font-mono text-gray-300">{slope.toFixed(2)}</span>

        <span className="ml-auto flex items-center gap-3">
          <span className="text-gray-500 font-mono">
            {accepted}/{n} done · {labeled - accepted} pending
          </span>
          <span className="text-gray-500">reviewer: <span className="text-gray-300">{reviewerId}</span></span>
        </span>
      </div>

      {/* Row 2 — workflow hint + hotkey legend. Hover U/D/O/S/T/A, "tags",
          each 1–6 toggle, C or M for plain-language help; the 1–6 squares and
          C are clickable; the full manual opens in a new tab. */}
      <div className="flex items-center px-4 pb-1.5 text-[10px] text-gray-600 gap-3 flex-wrap">
        <span className="font-mono text-amber-300/80 whitespace-nowrap">
          {editActive ? 'current: click target candle, then Enter' : workflowHint(seg.state)}
        </span>
        {editActive ? (
          EDIT_LEGEND.map((k) => <LegendItem key={k.key} k={k.key} label={k.label} />)
        ) : (
          <>
            <LegendItem k="U/D/O/S/T/A" label="primary label + next" tip={PRIMARY_OVERVIEW} />
            <span className="flex items-center gap-1 whitespace-nowrap">
              <HoverTip tip={TAG_OVERVIEW} width={420}>
                <span className="cursor-help mr-0.5">tags</span>
              </HoverTip>
              {STRUCTURE_TAG_ORDER.map((tag, i) => {
                const on = seg.structure_tags.includes(tag)
                return (
                  <HoverTip key={tag} tip={tagTip(tag)} className={i === 4 ? 'ml-1.5' : ''}>
                    <button
                      type="button"
                      aria-label={`${i + 1} ${STRUCTURE_TAG_HELP[tag].short} ${tag}`}
                      aria-pressed={on}
                      onMouseDown={noFocus}
                      onClick={() => toggleStructureTag(tag)}
                      className={
                        'w-[18px] rounded border font-mono leading-[14px] transition-colors ' +
                        (on ? TAG_ACTIVE[tag] : 'bg-[#1e2329] border-[#2b3139] text-gray-400 hover:border-gray-500')
                      }
                    >
                      {i + 1}
                    </button>
                  </HoverTip>
                )
              })}
            </span>
            {LEGEND.map((k) => <LegendItem key={k.key} k={k.key} label={k.label} tip={k.tip} />)}
            <HoverTip tip={CONFIDENCE_TIP} width={420}>
              {seg.primary_label !== null ? (
                <button
                  type="button"
                  onMouseDown={noFocus}
                  onClick={cycleConfidence}
                  aria-label={`C conf: ${seg.label_confidence}`}
                  className="whitespace-nowrap rounded hover:bg-[#1e2329]"
                >
                  <kbd className={KBD}>C</kbd>
                  <span className="ml-1">conf: <span className="text-[#f59e0b]">{seg.label_confidence}</span></span>
                </button>
              ) : (
                <span className="whitespace-nowrap cursor-help">
                  <kbd className={KBD}>C</kbd><span className="ml-1">confidence</span>
                </span>
              )}
            </HoverTip>
            <LegendItem k="M" label="mode" tip={MODE_TIP} />
          </>
        )}
        <a
          href="./manual.html"
          target="_blank"
          rel="noopener"
          onMouseDown={noFocus}
          className="ml-auto whitespace-nowrap rounded border border-sky-700/60 px-2 py-0.5 text-[11px] text-sky-300 hover:bg-sky-900/30"
        >
          查看标注手册 ↗
        </a>
      </div>
    </div>
  )
}
