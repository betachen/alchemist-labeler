import { useEffect } from 'react'
import { deriveSegments, useLabelSession } from '../stores/labelSessionStore'
import type { DraftContext } from '../lib/draft'
import { DraftImportError, buildDraft, draftPrettyJson, draftStorageKey, hasLabelProgress, restoreDraft } from '../lib/draft'

type SessionSnapshot = ReturnType<typeof useLabelSession.getState>

export function draftContextOf(s: SessionSnapshot): DraftContext | null {
  if (s.status !== 'ready' || !s.window || !s.precompute) return null
  return { manifestVersion: s.manifestVersion, window: s.window, precompute: s.precompute, barStepMs: s.barStepMs }
}

function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

// Draft persistence for the loaded window (see lib/draft.ts):
//   1. on every window load, restore the localStorage draft if one exists;
//      an incompatible draft is moved aside, never overwritten;
//   2. autosave the label layer after every label mutation / formal save;
//   3. while there are changes not covered by a formal Save, ask before the
//      page unloads (also catches dev-server-triggered reloads).
export function useDraftPersistence(): void {
  const loadSeq = useLabelSession((s) => s.loadSeq)

  useEffect(() => {
    const s = useLabelSession.getState()
    const ctx = draftContextOf(s)
    if (!ctx || loadSeq === 0) return
    const store = storage()
    const key = draftStorageKey(ctx.manifestVersion, ctx.window.window_id)

    const stored = store?.getItem(key) ?? null
    if (stored !== null) {
      try {
        const restored = restoreDraft(JSON.parse(stored), ctx, deriveSegments(ctx.precompute))
        s.restoreSegments(restored.segments, restored.currentIdx, restored.sessionAuditMode ?? s.sessionAuditMode)
        s.setDraftNotice({
          kind: 'restored',
          source: 'draft',
          terminal: restored.terminal,
          tagged: restored.tagged,
          total: restored.total,
          savedAtMs: restored.savedAtMs,
          warnings: restored.warnings,
        })
      } catch (e) {
        // Keep the unusable draft out of autosave's way so it can still be
        // exported and inspected.
        const backupKey = `${key}:incompatible`
        try { store?.setItem(backupKey, stored) } catch { /* quota */ }
        store?.removeItem(key)
        s.setDraftNotice({
          kind: 'restore_failed',
          message: e instanceof DraftImportError || e instanceof Error ? e.message : String(e),
          backupKey,
        })
      }
    }

    const unsubscribe = useLabelSession.subscribe((st, prev) => {
      if (st.loadSeq !== loadSeq || st.status !== 'ready') return
      if (st.revision === prev.revision && st.savedRevision === prev.savedRevision) return
      const c = draftContextOf(st)
      if (!c || !store) return
      try {
        // A session with nothing labeled or tagged keeps no draft.
        if (!hasLabelProgress(st.segments)) store.removeItem(key)
        else store.setItem(key, draftPrettyJson(buildDraft(c, st.segments, st.currentIdx, st.sessionAuditMode, st.lastSave)))
      } catch {
        // Quota / private mode: the leave-page guard below still protects.
      }
    })

    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const st = useLabelSession.getState()
      if (st.status === 'ready' && st.revision > st.savedRevision) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      unsubscribe()
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [loadSeq])
}
