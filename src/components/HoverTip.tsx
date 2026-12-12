import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { LabelHelp } from '../lib/labelHelp'

// Hover box anchored to its children. Fixed-positioned and clamped to the
// viewport (flips above the anchor when there is no room below), so it is not
// clipped by the scrolling sidebar or the chart pane. Pointer-transparent: it
// never steals clicks or focus from the hotkey router.
export function HoverTip({
  tip,
  children,
  width = 340,
  className = '',
}: {
  tip: ReactNode
  children: ReactNode
  width?: number
  className?: string
}) {
  const anchor = useRef<HTMLSpanElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)

  useLayoutEffect(() => {
    const a = anchor.current?.getBoundingClientRect()
    const el = box.current
    if (!open || !a || !el) return
    const b = el.getBoundingClientRect()
    const margin = 8
    const gap = 6
    const left = Math.max(margin, Math.min(a.left, window.innerWidth - b.width - margin))
    let top = a.bottom + gap
    if (top + b.height > window.innerHeight - margin) top = Math.max(margin, a.top - gap - b.height)
    el.style.left = `${left}px`
    el.style.top = `${top}px`
    el.style.visibility = 'visible'
  }, [open])

  return (
    <span
      ref={anchor}
      className={'inline-flex ' + className}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      {children}
      {open && (
        <div
          ref={box}
          role="tooltip"
          style={{ position: 'fixed', left: 0, top: 0, width, visibility: 'hidden' }}
          className="z-[1000] pointer-events-none rounded-lg border border-[#3b4350] bg-[#161b22] shadow-2xl shadow-black/60 p-3 text-left text-xs font-sans font-normal normal-case tracking-normal text-gray-200 leading-relaxed whitespace-normal"
        >
          {tip}
        </div>
      )}
    </span>
  )
}

// Body of a label / tag hover box.
export function LabelHelpCard({ help, value, note }: { help: LabelHelp; value: string; note?: string }) {
  return (
    <div>
      <div className="flex items-baseline gap-2 mb-1">
        <kbd className="px-1.5 rounded bg-[#2b3139] text-white font-mono text-[11px]">{help.key}</kbd>
        <span className="text-sm font-semibold text-white">{help.zh}</span>
        <span className="font-mono text-[11px] text-gray-500">{value}</span>
      </div>
      <div className="text-gray-100 mb-2">{help.summary}</div>
      <div className="text-[11px] text-emerald-300/90 mb-0.5">看这些特征</div>
      <ul className="mb-2 space-y-0.5">
        {help.lookFor.map((t) => <li key={t}>· {t}</li>)}
      </ul>
      <div className="text-[11px] text-amber-300/90 mb-0.5">别和这些混淆</div>
      <ul className="space-y-0.5">
        {help.notThis.map((t) => <li key={t}>· {t}</li>)}
      </ul>
      {help.pairsWith && <div className="mt-2 text-sky-300/90">{help.pairsWith}</div>}
      {note && <div className="mt-2 pt-2 border-t border-[#2b3139] text-[11px] text-gray-400">{note}</div>}
    </div>
  )
}

// Compact one-line-per-entry overview (legend keys).
export function HelpOverview({ title, entries }: { title: string; entries: { help: LabelHelp; value: string }[] }) {
  return (
    <div>
      <div className="text-sm font-semibold text-white mb-1.5">{title}</div>
      <ul className="space-y-1">
        {entries.map(({ help, value }) => (
          <li key={value}>
            <kbd className="px-1 rounded bg-[#2b3139] text-white font-mono text-[11px] mr-1.5">{help.key}</kbd>
            <span className="font-semibold">{help.zh}</span>
            <span className="text-gray-400">：{help.summary}</span>
          </li>
        ))}
      </ul>
      <div className="mt-2 text-[11px] text-gray-500">悬停在单个按键上看详细说明；完整说明点「标注手册」。</div>
    </div>
  )
}
