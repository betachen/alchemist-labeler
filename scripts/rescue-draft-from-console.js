// RESCUE an in-progress labeling session from an OLD labeler tab (one that
// predates draft autosave) WITHOUT reloading it.
//
// Paste the whole snippet into that tab's DevTools console (F12 → Console; in
// Chrome type `allow pasting` first if asked). It is read-only: it reads the
// live label store through the dev server's module URL, downloads
// `<window_id>.labeler-draft.json`, and keeps a second copy in this origin's
// localStorage. Import the file into an upgraded labeler with the draft panel's
// 「导入草稿/标签」 button.
//
// Works only on a `vite` dev-server instance (module URLs /src/...), which is
// how the labeler is deployed. If it reports "not the live store", do NOT
// reload: finish the window and use Save label_set instead.
;(async () => {
  const m = await import('/src/stores/labelSessionStore.ts')
  const s = m.useLabelSession.getState()
  if (s.status !== 'ready' || !s.window || !s.precompute || s.segments.length === 0) {
    throw new Error(
      '[rescue] not the live store (status=' + s.status + '). Nothing was changed. ' +
        'Do not reload this tab; finish the window and press Save label_set.',
    )
  }
  const draft = {
    draft_version: 'alchemist_labeler_draft_v1',
    producer: 'console-rescue',
    manifest_version: s.manifestVersion,
    window_id: s.windowId,
    market: s.window.market,
    interval: s.window.interval,
    is_range: { start_ms: s.window.is_range.start_ms, end_ms: s.window.is_range.end_ms },
    segmenter: s.precompute.segmenter,
    segment_count: s.segments.length,
    current_idx: s.currentIdx,
    session_audit_mode: s.sessionAuditMode === 'assisted' ? 'assisted' : 'blind',
    saved_at_ms: Date.now(),
    last_save: null,
    segments: s.segments.map((g) => ({
      idx: g.idx,
      pl_start_ms: g.pl_start_ms,
      pl_end_ms: g.pl_end_ms,
      end_ms_override: g.end_ms_override,
      primary_label: g.primary_label,
      structure_tags: Array.isArray(g.structure_tags) ? [...g.structure_tags] : [],
      label_confidence: g.label_confidence ?? 'high',
      audit_mode: g.audit_mode ?? 'blind',
      state: g.state,
      was_rejected: g.was_rejected,
      reject_count: g.reject_count,
      reviewed_at_ms: g.reviewed_at_ms,
    })),
  }
  const text = JSON.stringify(draft, null, 2) + '\n'
  const filename = draft.window_id + '.labeler-draft.json'
  try {
    localStorage.setItem('alchemist-labeler:rescue:' + draft.window_id, text)
  } catch (e) {
    console.warn('[rescue] localStorage copy failed (download still proceeds):', e)
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  const terminal = draft.segments.filter((g) => g.state === 'accepted' || g.state === 'edited').length
  const tagged = draft.segments.filter((g) => g.structure_tags.length > 0).length
  const summary = {
    window_id: draft.window_id,
    terminal: terminal + '/' + draft.segment_count,
    tagged,
    current_idx: draft.current_idx,
    file: filename,
  }
  console.log('[rescue] draft downloaded', summary)
  return summary
})()
