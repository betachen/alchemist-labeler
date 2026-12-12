import type { ReactNode } from 'react'
import { PRIMARY_VOCABULARY, STRUCTURE_TAG_ORDER } from '../types/segment'
import type { AuditMode, LabelConfidence, PrimaryLabel, StructureTag } from '../types/segment'
import {
  AUDIT_MODE_HELP, CONFIDENCE_HELP, PRIMARY_LABEL_HELP, STRUCTURE_TAG_HELP, TAG_USAGE_NOTE,
  type LabelHelp,
} from '../lib/labelHelp'

// One-page reviewer manual. Label / tag cards render the same copy as the
// hover boxes (labelHelp.ts), so the two never drift apart.

const PRIMARY_KEY_TONE: Record<PrimaryLabel, string> = {
  uptrend:     'bg-[#1D9E75]/25 text-[#3ccf9f]',
  downtrend:   'bg-[#D85A30]/25 text-[#f08a66]',
  oscillation: 'bg-[#a78bfa]/25 text-[#c4b5fd]',
  sideways:    'bg-[#94a3b8]/25 text-[#cbd5e1]',
  transition:  'bg-[#f59e0b]/25 text-[#fbbf24]',
  ambiguous:   'bg-gray-500/25 text-gray-300',
}

const TAG_KEY_TONE: Record<StructureTag, string> = {
  bullish_pullback:  'bg-[#a78bfa]/25 text-[#c4b5fd]',
  bearish_rebound:   'bg-[#a78bfa]/25 text-[#c4b5fd]',
  bottom_absorption: 'bg-[#a78bfa]/25 text-[#c4b5fd]',
  top_absorption:    'bg-[#a78bfa]/25 text-[#c4b5fd]',
  deep_valley:       'bg-[#22d3ee]/25 text-[#67e8f9]',
  deep_peak:         'bg-[#fb7185]/25 text-[#fda4af]',
}

function K({ children }: { children: ReactNode }) {
  return <kbd className="px-1 rounded bg-[#2b3139] text-white font-mono text-[11px]">{children}</kbd>
}

function Box({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-md border border-[#2b3139] bg-[#11161c] px-3 py-2">
      <h2 className="text-[13px] font-semibold text-white mb-1">{title}</h2>
      {children}
    </section>
  )
}

function Card({ help, value, tone }: { help: LabelHelp; value: string; tone: string }) {
  return (
    <article className="rounded-md border border-[#2b3139] bg-[#11161c] px-3 py-2" data-testid={`manual-${value}`}>
      <header className="flex items-baseline gap-2">
        <kbd className={`px-1.5 rounded font-mono text-[12px] font-semibold ${tone}`}>{help.key}</kbd>
        <span className="text-[13px] font-semibold text-white">{help.zh}</span>
        <span className="font-mono text-[11px] text-gray-500">{value}</span>
      </header>
      <p className="mt-1 text-gray-100">{help.summary}</p>
      <p className="mt-1"><span className="text-emerald-300/90">看：</span>{help.lookFor.join('；')}</p>
      <p className="mt-0.5 text-gray-400"><span className="text-amber-300/90">别混：</span>{help.notThis.join('；')}</p>
      {help.pairsWith && <p className="mt-0.5 text-sky-300/90">{help.pairsWith}</p>}
    </article>
  )
}

export function LabelManual() {
  return (
    <main className="max-w-[1440px] mx-auto px-5 py-3 text-[12px] leading-[1.6] text-gray-300 font-sans">
      <header className="flex flex-wrap items-baseline gap-x-3 mb-2">
        <h1 className="text-lg font-semibold text-white">标注手册</h1>
        <span className="text-gray-500">Alchemist Labeler · manual_regime_audit_v1</span>
        <span className="ml-auto text-[11px] text-gray-500">
          标注页上鼠标悬停按键也能看单项说明 · 定义以 docs/labeling-regime-strategy.md 为准
        </span>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-2 mb-3">
        <Box title="怎么标">
          <ol className="list-decimal pl-4 space-y-0.5">
            <li>看图上高亮的当前段；<K>Space</K> 显示/隐藏参考线。</li>
            <li>（可选）按 <K>1</K>–<K>6</K> 打结构标签：可叠加，再按一次取消，不跳段。</li>
            <li>按 <K>U</K><K>D</K><K>O</K><K>S</K><K>T</K><K>A</K> 选主标签，标完自动跳到下一段。</li>
            <li>标错了：<K>←</K>/<K>→</K> 回到那段重按。切点不对：<K>E</K>，再用 <K>←</K>/<K>→</K> 或点 K 线移段尾，<K>Enter</K> 确认，<K>Esc</K> 取消。</li>
            <li>每段都有主标签后点右侧 Save 保存。没标完也不丢：进度自动存为本机草稿，刷新会恢复。</li>
          </ol>
        </Box>
        <Box title="原则">
          <ul className="list-disc pl-4 space-y-0.5">
            <li><b className="text-white">宁缺毋滥</b>：拿不准就标 A，别硬套。S 是“低价值横盘”，不是“不知道”。</li>
            <li>只看这一段和它前面的走势，不看后面的结果，也不按赚不赚钱来分。</li>
            <li>结构标签只标确实看到的；没打不代表确认没有。</li>
            <li>1 / 2 要先看清大方向：至少能看到前面 3–5 段；看不到就不打。</li>
            <li>常见组合：涨后高位消化 = S+4，跌后低位消化 = S+3；趋势中的回调/反弹 = U+1 / D+2；明确在换挡 = T。</li>
          </ul>
        </Box>
        <Box title="其他按键">
          <ul className="space-y-0.5">
            <li><K>N</K> 跳到下一个还没标的段</li>
            <li>
              <K>C</K> 置信度（已标的段，循环切换）：
              {(['high', 'medium', 'low'] as LabelConfidence[]).map((c) => (
                <div key={c} className="pl-4"><span className="font-mono text-amber-300">{c}</span> {CONFIDENCE_HELP[c]}</div>
              ))}
            </li>
            <li>
              <K>M</K> 模式：
              {(['blind', 'assisted'] as AuditMode[]).map((m) => (
                <div key={m} className="pl-4"><span className="font-mono text-amber-300">{m}</span> {AUDIT_MODE_HELP[m]}</div>
              ))}
            </li>
          </ul>
        </Box>
      </div>

      <h2 className="text-[13px] font-semibold text-white mb-1">
        主标签 <span className="font-normal text-gray-500">每段必须选 1 个，按键后自动跳到下一段</span>
      </h2>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2 mb-3">
        {PRIMARY_VOCABULARY.map((v) => (
          <Card key={v} help={PRIMARY_LABEL_HELP[v]} value={v} tone={PRIMARY_KEY_TONE[v]} />
        ))}
      </div>

      <h2 className="text-[13px] font-semibold text-white mb-1">
        结构标签 <span className="font-normal text-gray-500">{TAG_USAGE_NOTE}</span>
      </h2>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
        {STRUCTURE_TAG_ORDER.map((v) => (
          <Card key={v} help={STRUCTURE_TAG_HELP[v]} value={v} tone={TAG_KEY_TONE[v]} />
        ))}
      </div>
    </main>
  )
}
