import { useEffect } from 'react'
import { useLabelSession } from '../stores/labelSessionStore'
import type { PrimaryLabel, StructureTag } from '../types/segment'
import { STRUCTURE_TAG_ORDER } from '../types/segment'

// manual_regime_audit_v1 primary-label hotkeys.
export const LABEL_KEY: Readonly<Record<string, PrimaryLabel>> = {
  KeyU: 'uptrend',
  KeyD: 'downtrend',
  KeyO: 'oscillation',
  KeyS: 'sideways',
  KeyT: 'transition',
  KeyA: 'ambiguous',
}

// Structure-tag hotkeys: Digit(i+1) toggles STRUCTURE_TAG_ORDER[i], so
// 1–4 keep their 阶段 2b meaning and 5/6 are deep_valley / deep_peak.
export const TAG_KEY: Readonly<Record<string, StructureTag>> = Object.fromEntries(
  STRUCTURE_TAG_ORDER.map((tag, i) => [`Digit${i + 1}`, tag]),
)

// Keys we always preventDefault to keep the chart pane from scrolling.
const PREVENT_DEFAULT_CODES = new Set([
  'Space',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
])

// The subset of KeyboardEvent the router reads — lets tests drive it directly.
export type HotkeyEvent = Pick<
  KeyboardEvent,
  'code' | 'target' | 'ctrlKey' | 'metaKey' | 'altKey' | 'repeat' | 'preventDefault'
>

// Routes one keydown to the label session. Exported for tests; mounted
// globally by useLabelHotkeys.
export function routeLabelHotkey(e: HotkeyEvent): void {
  const tag = (e.target as HTMLElement | null)?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA') return
  // Browser / OS shortcuts (Ctrl+S, Ctrl+D, Cmd+1 …) must never label.
  if (e.ctrlKey || e.metaKey || e.altKey) return

  const s = useLabelSession.getState()
  if (s.status !== 'ready') return

  const code = e.code

  // Space — global debug peek; does NOT advance the per-segment state machine.
  if (code === 'Space') {
    e.preventDefault()
    s.toggleOverlay()
    return
  }

  // Edit-boundary mode swallows arrows / Enter / Escape; everything else is ignored.
  if (s.edit.active) {
    if (code === 'ArrowLeft') {
      e.preventDefault(); s.shiftEditEnd(-1); return
    }
    if (code === 'ArrowRight') {
      e.preventDefault(); s.shiftEditEnd(+1); return
    }
    if (code === 'Enter') {
      e.preventDefault(); s.commitEdit(); return
    }
    if (code === 'Escape') {
      e.preventDefault(); s.exitEdit(); return
    }
    if (PREVENT_DEFAULT_CODES.has(code)) e.preventDefault()
    return
  }

  // Navigation
  if (code === 'ArrowLeft')  { e.preventDefault(); s.prevSegment(); return }
  if (code === 'ArrowRight') { e.preventDefault(); s.nextSegment(); return }
  if (code === 'KeyN')       { s.nextUnreviewed(); return }

  // Primary labels (assign + advance)
  const lbl = LABEL_KEY[code]
  if (lbl) { s.assignPrimaryLabel(lbl); return }

  if (code === 'KeyE') { s.enterEdit(); return }

  // Structure tags (1–6): toggle on the current segment, no advance. A held key
  // auto-repeats; ignore repeats so holding 5 does not flicker the tag.
  const structTag = TAG_KEY[code]
  if (structTag) {
    if (!e.repeat) s.toggleStructureTag(structTag)
    return
  }
  if (code === 'KeyC') { s.cycleConfidence(); return }
  if (code === 'KeyM') { s.toggleSessionAuditMode(); return }
}

export function useLabelHotkeys() {
  useEffect(() => {
    window.addEventListener('keydown', routeLabelHotkey)
    return () => window.removeEventListener('keydown', routeLabelHotkey)
  }, [])
}
