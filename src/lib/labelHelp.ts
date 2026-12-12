// Plain-language reviewer help for every primary label and structure tag,
// shown in the hover boxes. Condensed from docs/labeling-regime-strategy.md
// ("Label Constitution"); that doc stays the authority. UI copy only — nothing
// here is exported into label files.

import type { AuditMode, LabelConfidence, PrimaryLabel, StructureTag } from '../types/segment'

export interface LabelHelp {
  key: string        // hotkey shown on the chip
  zh: string         // full Chinese name
  short: string      // 2–3 character chip name
  summary: string    // one plain sentence
  lookFor: string[]  // what to see on the chart
  notThis: string[]  // common confusions → what to use instead
  pairsWith?: string // tags only: typical primary label
}

export const PRIMARY_LABEL_HELP: Record<PrimaryLabel, LabelHelp> = {
  uptrend: {
    key: 'U', zh: '上涨趋势', short: '上涨',
    summary: '价格一浪比一浪高，稳稳地往上走。',
    lookFor: [
      '高点和低点都在逐步抬高',
      '回调比较浅，没有跌破前面的低点',
      '大部分 K 线在均线上方',
    ],
    notThis: [
      '只猛拉一下、后面没跟上 → T 转换',
      '涨完在高位横着磨、涨不动了 → S 横盘 + 4 顶部吸收',
      '缓慢往上斜的箱体，来回碰上下沿 → O 震荡',
    ],
  },
  downtrend: {
    key: 'D', zh: '下跌趋势', short: '下跌',
    summary: '价格一浪比一浪低，持续地往下走。',
    lookFor: [
      '高点和低点都在逐步降低',
      '反弹比较弱，没有突破前面的高点',
      '大部分 K 线在均线下方',
    ],
    notThis: [
      '一次性暴跌、后面没有延续 → T 转换',
      '跌完在低位横着磨、跌不动了 → S 横盘 + 3 底部吸收',
      '缓慢往下斜的箱体，来回碰上下沿 → O 震荡',
    ],
  },
  oscillation: {
    key: 'O', zh: '震荡（可交易区间）', short: '震荡',
    summary: '价格在清楚的上沿和下沿之间来回走，箱体够宽，能做高抛低吸。',
    lookFor: [
      '能画出清楚的上边界和下边界',
      '价格在上下沿之间来回碰了好几次',
      '箱体宽度扣掉手续费后仍有利润空间',
    ],
    notThis: [
      '很窄、几乎不动、没什么做头 → S 横盘',
      '趋势中途的短暂停顿 → U / D',
      '正在突破或跌破边界的那一段 → T 转换',
    ],
  },
  sideways: {
    key: 'S', zh: '横盘（低价值）', short: '横盘',
    summary: '窄幅、低波动、没方向，基本没有交易价值。',
    lookFor: [
      '振幅小、K 线小，来回磨',
      '看不出往哪边走',
      '急涨或急跌之后、在高位/低位横着“消化”的段也标 S，再加 3 或 4',
    ],
    notThis: [
      '箱体宽到能做高抛低吸 → O 震荡',
      '判断不了属于哪种 → A 存疑（不要拿 S 当“不知道”）',
    ],
  },
  transition: {
    key: 'T', zh: '转换（换挡段）', short: '转换',
    summary: '行情正在“换挡”的不稳定段，标成趋势或震荡都会误导。',
    lookFor: [
      '急拉急杀的尖刺、冲高被打回、假突破、跌破箱体',
      '放量见顶 / 见底，或暴跌后的第一次猛烈反弹',
      '能看出“在变”，并且说得出是哪种变化',
    ],
    notThis: [
      '冲出去以后有持续延续 → U / D',
      '冲击已经结束、开始横着消化 → S + 3 / 4',
      '完全看不懂 → A 存疑（T 不是“不清楚”的意思）',
    ],
  },
  ambiguous: {
    key: 'A', zh: '存疑（拿不准）', short: '存疑',
    summary: '确实判断不了时用它：宁可标 A，也不要硬套一个标签。',
    lookFor: [
      '这一段能同时套进好几个标签',
      '分段的切点很别扭，导致这一段看不清',
      '需要窗口以外的走势才能判断',
    ],
    notThis: [
      '能判断，只是需要多想一会儿 → 认真选一个',
      '很乱但看得出是在换挡 → T 转换',
    ],
  },
}

export const STRUCTURE_TAG_HELP: Record<StructureTag, LabelHelp> = {
  bullish_pullback: {
    key: '1', zh: '多头回调', short: '多头回调',
    summary: '大方向在涨，这一段是中途往下的回调；回调完多半还会继续涨。',
    lookFor: [
      '更大的周期是上涨趋势',
      '这一段方向往下（逆着大趋势）',
      '没有跌破上涨的结构（前面的关键低点还在）',
    ],
    notThis: [
      '已经真的转跌了 → 主标签 D 或 T，不打 1',
      '涨完在高位横着磨 → 4 顶部吸收',
    ],
    pairsWith: '常配 U（大趋势仍在时，这段主标签可以标上涨）',
  },
  bearish_rebound: {
    key: '2', zh: '空头反弹', short: '空头反弹',
    summary: '大方向在跌，这一段是中途往上的反弹；反弹完多半还会继续跌。',
    lookFor: [
      '更大的周期是下跌趋势',
      '这一段方向往上（逆着大趋势）',
      '没有突破下跌的结构（前面的关键高点还压着）',
    ],
    notThis: [
      '已经真的反转向上 → 主标签 U，不打 2',
      '跌完在低位横着磨 → 3 底部吸收',
      '暴跌后的第一次猛烈反弹 → 主标签 T',
    ],
    pairsWith: '常配 D（大趋势仍在时，这段主标签可以标下跌）',
  },
  bottom_absorption: {
    key: '3', zh: '底部吸收（低位消化）', short: '底部吸收',
    summary: '刚急跌完，之后跌不动了，在低位横着“消化卖盘”，但还没真正开始涨。',
    lookFor: [
      '这一段前面紧挨着一段急跌',
      '不再干净地创新低，低点开始守住',
      '波动比急跌时明显收窄',
    ],
    notThis: [
      '已经明显走出上涨 → U',
      '前面没有急跌的普通横盘 → 只标 S',
      '剧烈的反转尖刺 → T',
    ],
    pairsWith: '常配 S（规则：以消化为主的段 = 主标签 S + 标签 3）',
  },
  top_absorption: {
    key: '4', zh: '顶部吸收（高位消化）', short: '顶部吸收',
    summary: '刚急涨完，之后涨不动了，在高位横着“消化买盘”，但还没真正开始跌。',
    lookFor: [
      '这一段前面紧挨着一段急涨',
      '不再干净地创新高，高点开始冲不上去',
      '波动比急涨时明显收窄',
    ],
    notThis: [
      '已经明显走出下跌 → D',
      '前面没有急涨的普通横盘 → 只标 S',
      '冲顶后急速掉头的尖刺 → T',
    ],
    pairsWith: '常配 S（规则：以消化为主的段 = 主标签 S + 标签 4）',
  },
  deep_valley: {
    key: '5', zh: '深凹', short: '深凹',
    summary: '价格先明显往下“挖一个坑”，再大幅涨回来，整体像 V 或 U。',
    lookFor: [
      '往下偏离的幅度明显，坑够深',
      '随后大幅收复（涨回来一大截）',
      '两边陡缓可以不一样，坑底可以有小震荡',
      '凭肉眼判断即可，没有数值门槛',
    ],
    notThis: [
      '只跌下去、没有涨回来 → 不打 5，看趋势或 T',
      '幅度很浅的普通波动 → 不打',
    ],
    pairsWith: '可配任何主标签（常见 O 或 T）',
  },
  deep_peak: {
    key: '6', zh: '深凸', short: '深凸',
    summary: '价格先明显往上“冲出一个包”，再大幅跌回来，整体像倒 V 或倒 U。',
    lookFor: [
      '往上偏离的幅度明显，包够高',
      '随后大幅回落（跌回来一大截）',
      '两边陡缓可以不一样，顶部可以有小震荡',
      '凭肉眼判断即可，没有数值门槛',
    ],
    notThis: [
      '只涨上去、没有跌回来 → 不打 6，看趋势或 T',
      '幅度很浅的普通波动 → 不打',
    ],
    pairsWith: '可配任何主标签（常见 O 或 T）',
  },
}

export const TAG_USAGE_NOTE =
  '结构标签是可选的补充说明：可以叠加多个，按一次加上、再按一次取消，不会跳到下一段，' +
  '也不影响完成率和保存。没打标签不代表确认没有这种结构。'

export const CONFIDENCE_HELP: Record<LabelConfidence, string> = {
  high:   '很确定，过几天再看也会这么标（默认；首批训练只用 high）',
  medium: '大致确定，但有一点犹豫',
  low:    '勉强给出的标签，训练时会降权或剔除',
}

export const AUDIT_MODE_HELP: Record<AuditMode, string> = {
  blind:    '盲标：不显示系统建议，用来检验标注是否前后一致',
  assisted: '辅助：状态栏显示系统建议（sys: …，数据里有才显示），用来加快标注',
}
