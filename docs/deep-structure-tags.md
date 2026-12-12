# 结构标签扩展：deep_valley / deep_peak（字段定义 · 兼容性 · 实例升级）

2026-12-12。供 alchemist-sieve 同步标注接收与结构归因逻辑。本次只扩展标注能力：
六类 `primary_label` 不变，不引入策略逻辑，不改行情数据和既有人工标注。

## 1. 字段定义

沿用 `manual_regime_audit_v1` 的 `structure_tags` 数组，**`label_set_version` 不变**，
文件名后缀仍是 `.manual_regime_audit_v1.json`。

### 1.1 结构标签词表（只追加，顺序即契约）

| 序号 / 快捷键 | 值 | 中文 | 引入 |
|---|---|---|---|
| 1 | `bullish_pullback` | 多头回调 | 阶段 2b |
| 2 | `bearish_rebound` | 空头反弹 | 阶段 2b |
| 3 | `bottom_absorption` | 底部吸收 | 阶段 2b |
| 4 | `top_absorption` | 顶部吸收 | 阶段 2b |
| **5** | **`deep_valley`** | **深凹** | 2026-12 |
| **6** | **`deep_peak`** | **深凸** | 2026-12 |

- `deep_valley`：价格明显向下偏离，形成较深的凹形，随后大幅收复，整体呈 V 型或 U 型。
  允许两侧斜率不对称，允许底部局部震荡。
- `deep_peak`：价格明显向上偏离，形成较高的凸形，随后大幅回落，整体呈倒 V 型或倒 U 型。
  允许两侧斜率不对称，允许顶部局部震荡。
- 第一阶段以人工视觉判断为准，**没有** ATR、振幅、持续时间或收复比例阈值。
- 可与任意 `primary_label` 组合（不限 `oscillation`），可与 1–4 及彼此组合。

### 1.2 新文件中变化的字段

| 字段 | 旧文件（4 标签） | 新文件（6 标签） |
|---|---|---|
| `structure_tag_vocabulary` | 前 4 个值 | 上表 6 个值，顺序如上 |
| `segments[].structure_tags` | 4 个值的子集 | 6 个值的子集；按词表顺序排序、去重 |
| `coverage.tradable_structure_bars_all_confidence` | 4 个键 | 6 个键（新增 `deep_valley`、`deep_peak`） |
| `coverage.tradable_structure_bars_high_confidence` | 4 个键 | 同上 |

其余字段、`primary_vocabulary`、几何（左闭右开、连续、末段越过 `is_range.end_ms` 一根 bar）、
`content_hash_sha256` 规则全部不变。

结构标签覆盖的计数规则（此前未写明，alchemist loader 也注明待确认）：对每个段、每个标签，
`(end_ms - start_ms) / bar_step` 计入 `*_all_confidence[tag]`；若该段
`label_confidence == "high"`，同时计入 `*_high_confidence[tag]`。标签计数与主标签计数可以重叠。

### 1.3 解读规则（必须遵守）

结构标签是**可选、只记录“有”**的证据。每个（段, 标签）有三种状态：

| 状态 | 条件 | 含义 |
|---|---|---|
| `present` | 标签在该段的 `structure_tags` 中 | 审核人确认有此结构 |
| `not_tagged` | 标签在**该文件自己的** `structure_tag_vocabulary` 中，但段上没有 | 可以打但没打，**不是**确认不存在（标签可选，不进导出门槛） |
| `not_available` | 标签不在该文件的 `structure_tag_vocabulary` 中 | 标注时没有这个选项，**未评估**，绝不能当作“不存在” |

所有 2026-12 之前签名的文件，`deep_valley` / `deep_peak` 都是 `not_available`。
判断依据只能是每个文件自己的 `structure_tag_vocabulary`，不能用消费方的固定词表。
参考实现：[src/lib/labelSetValidator.ts](../src/lib/labelSetValidator.ts) 的 `structureTagStatus`。

### 1.4 标注交互

- `U/D/O/S/T/A`：设主标签并自动跳到下一段（不变）。
- `1–6`：在当前段切换结构标签，再按一次取消；**不跳段**，不改主标签、状态和 `reviewed_at_utc`。
- 结构标签可以在打主标签之前设置，主标签键随后跳段时标签保留；也可回到已标段补打。
- `E` 边界编辑期间忽略 `1–6`，提交后标签保留。
- 标签不影响完成率和导出资格（导出仍只要求每段有主标签）。
- 状态条显示当前段的标签；标签按钮可用鼠标点击；右侧面板分组显示 1–4 和 5–6 的 bar 数与段数。
- 状态条只有两行（给图表留空间）。第二行的 `1`–`6` 小方块可鼠标点选，`C conf` 可点击循环。
- 悬停说明：第二行的 `U/D/O/S/T/A`、`tags`、每个 `1`–`6` 方块、`C`、`M`，第一行的当前主标签/标签，
  右侧面板的标签行，鼠标悬停都会弹出通俗说明（一句话、看哪些特征、别和什么混淆、常配哪个主标签）。
- 第二行末尾「查看标注手册」在新标签页打开 `manual.html`：单屏，含流程、原则和全部 12 个标签卡片。
  文案在 [src/lib/labelHelp.ts](../src/lib/labelHelp.ts)，以策略文档的 Label Constitution 为准。
- 改动：`Ctrl/Cmd/Alt` 组合键不再触发标注（原来 `Ctrl+D` 等会误标）；按住数字键的自动重复不会反复切换标签。

## 2. 兼容性

### 2.1 本仓库

- 签名规则未改：规范化 JSON（键排序、无空白）在 `content_hash_sha256: ""` 时取 sha256。
  已用新校验器核对 26 份历史文件全部通过（`labels_pilot_2023h2` 8 份、`labels`（2023h1）5 份、
  `a01-4h-15m-I8Wefp/smoke-output` 3 份、sieve 实验目录中的 10 份 1d/4h 文件）。
  RESERVED 的 `labels_pathA_2021` 未读取。
- 新校验命令（旧/新文件通用，不打印标注内容）：
  `npm run verify:labels -- <file.manual_regime_audit_v1.json> ...`
- 旧文件不需要迁移。在新 Labeler 中重新保存旧窗口时，文件会声明 6 标签词表；
  按 1.3 规则，未打的深凹/深凸仍只是 `not_tagged`，不是确认不存在。

### 2.2 alchemist-sieve

| 位置 | 依赖 | 结论 |
|---|---|---|
| `bb/a01-ls22-1aHVJm/intake.py`（BB75-LS） | 断言 `label_set_version == manual_regime_audit_v1`；`signature.mjs` 通用规范化验签；只读 `primary_label` | **兼容，无需改动。** 新文件验签通过，深凹/深凸被忽略，冻结的 BB75-LS 主实验不受影响 |
| `bb/a01-ls22-1aHVJm/prepare.py` | 对 `a01-4h-15m-I8Wefp/app/public/...` 的 manifest/precompute 做哈希 | 升级只改 `app/src` 和 `vite.config.ts`，`app/public` 未动，哈希不变 |
| `bb/a01-oracle-2022-accounts-FC12Kf/run.py`、`a01-label-review*/review.py`、`a01-label-sensitivity*/review.py` | 只校验版本、`primary_vocabulary`、主标签 | 兼容 |
| `sieve/research/bb_patha_accounts.py`、`tools/bb_*` | 只读 `primary_label == oscillation` | 兼容 |
| 待写的结构归因 | — | 按 1.3 三态读取；用每个文件的 `structure_tag_vocabulary` 判定是否可用；不要把 `not_tagged` / `not_available` 当作负样本 |

### 2.3 alchemist（`tools/research/human_labels/`）——存在固定词表依赖

- `assets.py` 的 `STRUCTURE_TAG_VOCABULARY` 只有 4 个值；`loader._check_vocabulary` 遇到未知标签硬拒绝。
- 每个已登记资产的 `SegmentProfile.structure_tags=frozenset()`，即**任何**结构标签都会被拒。
- `_check_coverage_block` 对带标签批次的覆盖计数规则注明“待确认”。
- 影响：已登记批次（2023h1、pilot_2023h2、pathA_2021、backup）都是 4 标签、无标签文件，**不受影响**。
  只有在把带深凹/深凸的新批次登记进 alchemist 时才需要适配：
  1. `STRUCTURE_TAG_VOCABULARY` 末尾追加 `deep_valley`、`deep_peak`（保持顺序）；
  2. 新资产的 `SegmentProfile.structure_tags` 允许相应标签；
  3. 按 1.2 的计数规则补上标签覆盖的重算校验；
  4. `docs/tasks/signal-substrate-v1.md` 的 label_set schema 词表同步为 6 个值；
  5. 下游若读结构标签，按 1.3 三态处理。
- `canonical.py` 的验签逻辑无需改动。

### 2.4 alchemist-weaklabel

不读取人工标签集，无影响。其 `candidate_structure_tag_vocabulary` 是弱标签候选词表，
Labeler 只用 `system_opinions` 取 `sampling_reason`。

## 3. 实例升级

### 3.1 2026-12-12 就地升级记录

按用户决定（5177 上仅 2 段未保存标注，确认放弃），对
`/data/alchemist-sieve/bb/a01-4h-15m-I8Wefp/app` 就地升级并重启 5177，未另起实例：

1. 停止旧 5177 进程（`vite --host 192.168.1.7 --port 5177`）。
2. 只覆盖本次改动的源码（`git diff --name-only 0ffb8d0 HEAD -- src`，排除测试）。
   实例自有的 `KlineChart.tsx` / `types/manifest.ts`（VP、PL 叠加）不在列表内，保持不变。
   `public/`（BB75-LS protocol 哈希引用）、`bars-formatted/`、`labels/` 都没有改动。
3. `vite.config.ts` 只加一行 `cacheDir: '.vite-cache'`：5173/5175/5177 原本共用
   `a01-labeler-HvECOK/app/node_modules/.vite`，互相重写依赖缓存；改用独立缓存后，
   5177 不再影响其他实例。输出目录、白名单等其余配置不变。
4. 用原命令重启（`setsid`，无额外环境变量，写入 `../labels/`），pid 写回 `../server.pid`。

### 3.2 以后升级的注意事项

- 新版有草稿自动保存（按 `host:port` 存在浏览器 localStorage），刷新或重启后会自动恢复；
  但换端口、换浏览器不会带过去，需要先「导出草稿」再「导入草稿/标签」。
- 旧版（无草稿功能）的标签页如需保留进度，先在控制台运行
  [scripts/rescue-draft-from-console.js](../scripts/rescue-draft-from-console.js) 导出草稿，再升级。
- 修改运行中实例的 `app/` 会触发热更新/整页刷新；停止服务后页面会在服务恢复时自动刷新。
  有不可丢的进度时，先导出草稿，或在旁边另起实例（独立 `cacheDir`、新端口）迁移。

核验命令（新旧文件通用）：

```bash
cd /home/ch/workspace/alchemist-labeler && npm run verify:labels -- /data/alchemist-sieve/bb/a01-4h-15m-I8Wefp/labels/*.json
```

## 4. 草稿格式（`alchemist_labeler_draft_v1`）

草稿不是 label_set：不签名，不写入标签输出目录，不供下游消费。字段：
`draft_version`、`producer`（`labeler` | `console-rescue`）、`manifest_version`、`window_id`、
`market`、`interval`、`is_range`、`segmenter`、`segment_count`、`current_idx`、
`session_audit_mode`、`saved_at_ms`、`last_save`，以及逐段的 `idx`、`pl_start_ms`、`pl_end_ms`、
`end_ms_override`、`primary_label`、`structure_tags`、`label_confidence`、`audit_mode`、`state`、
`was_rejected`、`reject_count`、`reviewed_at_ms`。导入时严格校验：窗口、`is_range`、`segmenter`、
段数和每段原始边界都必须一致，任何未知值都会使整份草稿被拒（不会静默丢弃部分标注）。
导入已签名的 label_set 时还要求验签通过。
