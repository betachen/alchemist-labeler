import { beforeEach, describe, expect, it } from 'vitest'
import { LABEL_KEY, TAG_KEY, routeLabelHotkey } from './useLabelHotkeys'
import type { HotkeyEvent } from './useLabelHotkeys'
import { useLabelSession } from '../stores/labelSessionStore'
import { PRIMARY_VOCABULARY } from '../types/segment'
import { STEP, loadFixtureSession } from '../test/fixtures'

function press(code: string, opts: Partial<HotkeyEvent> = {}): void {
  routeLabelHotkey({
    code,
    target: { tagName: 'BODY' } as unknown as EventTarget,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    repeat: false,
    preventDefault: () => {},
    ...opts,
  })
}

const st = () => useLabelSession.getState()
const cur = () => st().segments[st().currentIdx]

describe('hotkey maps', () => {
  it('keeps U/D/O/S/T/A and maps Digit1–6 to the six tags in canonical order', () => {
    expect(LABEL_KEY).toEqual({
      KeyU: 'uptrend', KeyD: 'downtrend', KeyO: 'oscillation',
      KeyS: 'sideways', KeyT: 'transition', KeyA: 'ambiguous',
    })
    expect(TAG_KEY).toEqual({
      Digit1: 'bullish_pullback',
      Digit2: 'bearish_rebound',
      Digit3: 'bottom_absorption',
      Digit4: 'top_absorption',
      Digit5: 'deep_valley',
      Digit6: 'deep_peak',
    })
  })
})

describe('structure-tag hotkeys 1–6', () => {
  beforeEach(() => { loadFixtureSession() })

  it('5 / 6 toggle deep_valley / deep_peak without advancing or labeling', () => {
    press('Digit5')
    expect(st().currentIdx).toBe(0)
    expect(cur().structure_tags).toEqual(['deep_valley'])
    expect(cur().state).toBe('unreviewed')
    expect(cur().primary_label).toBeNull()
    expect(cur().reviewed_at_ms).toBeNull()

    press('Digit6')
    expect(cur().structure_tags).toEqual(['deep_valley', 'deep_peak'])
    press('Digit5')
    expect(cur().structure_tags).toEqual(['deep_peak'])
    press('Digit6')
    expect(cur().structure_tags).toEqual([])
    expect(st().currentIdx).toBe(0)
  })

  it('old tags 1–4 still toggle and combine with 5/6', () => {
    press('Digit1'); press('Digit4'); press('Digit5')
    expect(cur().structure_tags).toEqual(['bullish_pullback', 'top_absorption', 'deep_valley'])
    press('Digit1')
    expect(cur().structure_tags).toEqual(['top_absorption', 'deep_valley'])
  })

  it('tags set before the primary label survive the label key, which still advances', () => {
    press('Digit5')
    press('KeyO')
    expect(st().currentIdx).toBe(1)
    const seg0 = st().segments[0]
    expect(seg0.primary_label).toBe('oscillation')
    expect(seg0.state).toBe('accepted')
    expect(seg0.structure_tags).toEqual(['deep_valley'])
  })

  it('combines with every primary label', () => {
    PRIMARY_VOCABULARY.forEach((label, i) => {
      st().setCurrentIdx(i % st().segments.length)
      const code = Object.entries(LABEL_KEY).find(([, v]) => v === label)![0]
      press(code)
      st().setCurrentIdx(i % st().segments.length)
      press(i % 2 === 0 ? 'Digit5' : 'Digit6')
      expect(cur().primary_label).toBe(label)
      expect(cur().structure_tags.length).toBeGreaterThan(0)
    })
  })

  it('tag toggle on a labeled segment keeps label, state and reviewed_at_ms', () => {
    press('KeyU')
    press('ArrowLeft')
    const before = cur()
    press('Digit6')
    expect(st().currentIdx).toBe(0)
    expect(cur().primary_label).toBe(before.primary_label)
    expect(cur().state).toBe(before.state)
    expect(cur().reviewed_at_ms).toBe(before.reviewed_at_ms)
    expect(cur().structure_tags).toEqual(['deep_peak'])
  })

  it('ignores auto-repeat and modifier chords', () => {
    press('Digit5', { repeat: true })
    expect(cur().structure_tags).toEqual([])
    press('Digit5', { ctrlKey: true })
    press('KeyU', { metaKey: true })
    press('KeyD', { altKey: true })
    expect(cur().structure_tags).toEqual([])
    expect(cur().primary_label).toBeNull()
  })

  it('ignores keys typed into inputs', () => {
    press('Digit5', { target: { tagName: 'INPUT' } as unknown as EventTarget })
    expect(cur().structure_tags).toEqual([])
  })
})

describe('primary labels, navigation and boundary edit are unchanged', () => {
  beforeEach(() => { loadFixtureSession() })

  it('U/D/O/S/T/A assign + advance; relabel refreshes reviewed_at_ms; N finds unreviewed', () => {
    press('KeyU'); press('KeyD')
    expect(st().currentIdx).toBe(2)
    expect(st().segments.map((s) => s.primary_label).slice(0, 2)).toEqual(['uptrend', 'downtrend'])
    press('ArrowLeft'); press('ArrowLeft')
    press('KeyA')
    expect(st().segments[0].primary_label).toBe('ambiguous')
    expect(st().currentIdx).toBe(1)
    press('KeyN')
    expect(st().currentIdx).toBe(2)
  })

  it('E + arrows + Enter edits the boundary; tags are blocked in edit mode and kept after', () => {
    press('Digit5')
    press('KeyO')        // seg 0 accepted, now on seg 1
    press('ArrowLeft')
    const originalEnd = cur().pl_end_ms
    press('KeyE')
    expect(st().edit.active).toBe(true)
    press('Digit6')      // ignored while editing
    press('ArrowRight')  // extend by one bar
    press('Enter')
    expect(st().edit.active).toBe(false)
    expect(cur().state).toBe('edited')
    expect(cur().end_ms_override).toBe(originalEnd + STEP)
    expect(cur().structure_tags).toEqual(['deep_valley'])
    expect(st().currentIdx).toBe(0)
  })

  it('every tag mutation bumps the unsaved revision', () => {
    const r0 = st().revision
    press('Digit5')
    expect(st().revision).toBe(r0 + 1)
    press('ArrowRight')
    expect(st().revision).toBe(r0 + 1)
  })
})
