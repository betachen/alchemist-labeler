import { useRef, useState } from 'react'
import { deriveSegments, useLabelSession } from '../stores/labelSessionStore'
import { draftContextOf } from '../hooks/useDraftPersistence'
import {
  DraftImportError,
  buildDraft,
  downloadJsonText,
  draftFilename,
  draftPrettyJson,
  draftStorageKey,
  hasLabelProgress,
  restoreFromImportedText,
} from '../lib/draft'

function fmtTime(ms: number | null): string {
  if (ms === null) return '—'
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

// Keeps mouse clicks from leaving focus on a button, so the next Space / Enter
// goes to the hotkey router instead of re-activating the button.
const noFocus = (e: React.MouseEvent) => e.preventDefault()

const BTN =
  'py-1.5 rounded-md text-[11px] font-medium transition-colors bg-[#1e2329] hover:bg-[#2b3139] text-gray-300'

// Working-draft controls: autosave status, export / import, restore notices.
export function DraftPanel() {
  const status        = useLabelSession((s) => s.status)
  const segments      = useLabelSession((s) => s.segments)
  const revision      = useLabelSession((s) => s.revision)
  const savedRevision = useLabelSession((s) => s.savedRevision)
  const notice        = useLabelSession((s) => s.draftNotice)
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  if (status !== 'ready') return null
  const dirty = revision > savedRevision

  function exportDraft() {
    const s = useLabelSession.getState()
    const ctx = draftContextOf(s)
    if (!ctx) return
    const draft = buildDraft(ctx, s.segments, s.currentIdx, s.sessionAuditMode, s.lastSave)
    downloadJsonText(draftPrettyJson(draft), draftFilename(ctx.window.window_id))
  }

  function exportIncompatible(backupKey: string) {
    const text = window.localStorage.getItem(backupKey)
    const s = useLabelSession.getState()
    if (text && s.windowId) downloadJsonText(text, `${s.windowId}.incompatible-draft.json`)
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.target
    const file = input.files?.[0]
    // Clear + blur so the same file can be chosen again and hotkeys work again
    // (the router ignores keys while an INPUT has focus).
    input.value = ''
    input.blur()
    if (!file) return
    const s = useLabelSession.getState()
    const ctx = draftContextOf(s)
    if (!ctx) return
    setBusy(true)
    try {
      const restored = await restoreFromImportedText(
        await file.text(), ctx, deriveSegments(ctx.precompute), s.reviewerId,
      )
      const live = useLabelSession.getState()
      if (hasLabelProgress(live.segments)) {
        const ok = window.confirm(
          `导入将替换当前窗口的标注（当前 ${live.segments.filter((g) => g.state === 'accepted' || g.state === 'edited').length}` +
            `/${live.segments.length} 段已标）。\n导入文件: ${restored.terminal}/${restored.total} 段已标，` +
            `${restored.tagged} 段有结构标签。\n\n建议先「导出草稿」备份当前进度。确定导入？`,
        )
        if (!ok) return
      }
      live.restoreSegments(restored.segments, restored.currentIdx, restored.sessionAuditMode ?? live.sessionAuditMode)
      live.setDraftNotice({
        kind: 'imported',
        source: restored.source,
        terminal: restored.terminal,
        tagged: restored.tagged,
        total: restored.total,
        savedAtMs: restored.savedAtMs,
        warnings: restored.warnings,
      })
    } catch (err) {
      useLabelSession.getState().setDraftNotice({
        kind: 'import_failed',
        message: err instanceof DraftImportError || err instanceof Error ? err.message : String(err),
      })
    } finally {
      setBusy(false)
    }
  }

  function startOver() {
    const s = useLabelSession.getState()
    const ctx = draftContextOf(s)
    if (!ctx) return
    if (!window.confirm('丢弃已恢复的本地草稿，从空白开始标注本窗口？\n（已正式保存的 label_set 文件不受影响）')) return
    window.localStorage.removeItem(draftStorageKey(ctx.manifestVersion, ctx.window.window_id))
    s.restoreSegments(deriveSegments(ctx.precompute), 0, s.sessionAuditMode)
    s.setDraftNotice(null)
  }

  return (
    <div className="mb-3 text-[10px] leading-relaxed">
      <div className="flex justify-between text-gray-500 mb-1.5">
        <span>草稿 (本浏览器自动保存)</span>
        <span className={dirty ? 'text-amber-300' : 'text-gray-500'}>
          {dirty ? '有未正式保存的改动' : hasLabelProgress(segments) ? '已与正式保存一致' : '无改动'}
        </span>
      </div>

      {notice && (notice.kind === 'restored' || notice.kind === 'imported') && (
        <div className="mb-1.5 rounded border border-sky-700/50 bg-sky-900/20 px-2 py-1 text-sky-200">
          {notice.kind === 'restored' ? '已从本地草稿恢复' : notice.source === 'label_set' ? '已导入 label_set' : '已导入草稿'}
          ：{notice.terminal}/{notice.total} 段已标，{notice.tagged} 段有结构标签
          {notice.savedAtMs !== null && <span className="text-sky-300/70">（{fmtTime(notice.savedAtMs)}）</span>}
          {notice.warnings.map((w) => (
            <div key={w} className="text-amber-300/90">· {w}</div>
          ))}
          {notice.kind === 'restored' && (
            <button type="button" onMouseDown={noFocus} onClick={startOver} className="mt-0.5 underline text-sky-300/80 hover:text-sky-200">
              丢弃草稿，从空白开始
            </button>
          )}
        </div>
      )}
      {notice?.kind === 'restore_failed' && (
        <div className="mb-1.5 rounded border border-[#D85A30]/60 bg-[#D85A30]/10 px-2 py-1 text-[#f3a07f]">
          本地草稿与当前窗口不匹配，未恢复（已另存）：{notice.message}
          <button type="button" onMouseDown={noFocus} onClick={() => exportIncompatible(notice.backupKey)} className="block underline">
            导出该草稿备份
          </button>
        </div>
      )}
      {notice?.kind === 'import_failed' && (
        <div className="mb-1.5 rounded border border-[#D85A30]/60 bg-[#D85A30]/10 px-2 py-1 text-[#f3a07f]">
          导入失败：{notice.message}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button type="button" onMouseDown={noFocus} onClick={exportDraft} className={BTN}>
          导出草稿
        </button>
        <button
          type="button"
          onMouseDown={noFocus}
          disabled={busy}
          onClick={() => fileRef.current?.click()}
          className={BTN}
          title="导入 .labeler-draft.json 草稿，或已签名的 label_set（继续编辑已保存窗口）"
        >
          {busy ? '导入中…' : '导入草稿/标签'}
        </button>
      </div>
      <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={onFile} />
    </div>
  )
}
