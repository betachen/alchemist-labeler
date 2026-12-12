import { describe, expect, it } from 'vitest'
import { PRIMARY_LABEL_HELP, STRUCTURE_TAG_HELP } from './labelHelp'
import { LABEL_KEY, TAG_KEY } from '../hooks/useLabelHotkeys'
import { PRIMARY_VOCABULARY, STRUCTURE_TAG_ORDER } from '../types/segment'

describe('hover help', () => {
  it('every primary label has help whose key matches its real hotkey', () => {
    for (const label of PRIMARY_VOCABULARY) {
      const h = PRIMARY_LABEL_HELP[label]
      expect(LABEL_KEY[`Key${h.key}`]).toBe(label)
      expect(h.summary.length).toBeGreaterThan(0)
      expect(h.lookFor.length).toBeGreaterThan(0)
      expect(h.notThis.length).toBeGreaterThan(0)
    }
  })

  it('every structure tag has help whose key matches its real hotkey', () => {
    for (const tag of STRUCTURE_TAG_ORDER) {
      const h = STRUCTURE_TAG_HELP[tag]
      expect(TAG_KEY[`Digit${h.key}`]).toBe(tag)
      expect(h.summary.length).toBeGreaterThan(0)
      expect(h.lookFor.length).toBeGreaterThan(0)
      expect(h.pairsWith).toBeTruthy()
    }
  })
})
