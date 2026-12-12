# Alchemist Labeler

Standalone TS/React tool for producing regime label JSON to feed
`signal-substrate-v1` 阶段 b. UI side only — calibrator consumption lives in
the alchemist main repo.

Current shipped code implements the `manual_regime_audit_v1` two-layer audit
schema: 阶段 2a (label model, export contract, multi-axis coverage, filename
suffix, primary-label hotkeys) plus 阶段 2b (structure-tag picker,
`label_confidence` input, blind/assisted `audit_mode` toggle) plus the
2026-12 deep-structure extension (`deep_valley` / `deep_peak`, hotkeys 5/6) and
working-draft persistence. Still pending: explicit audit-sample selection — see
"Label input scope" below. Deep-structure field definitions, compatibility and
the instance-upgrade runbook: [docs/deep-structure-tags.md](docs/deep-structure-tags.md).
The contract is described in
[docs/labeling-regime-strategy.md](docs/labeling-regime-strategy.md) and the
sibling alchemist task `docs/tasks/signal-substrate-v1.md`. Legacy `manual_v1`
is fully removed from this codebase — only old `.manual_v1.json` files on disk
still carry that schema.

Parent task: [docs/tasks/signal-substrate-v1-stage-a-labeler.md](../alchemist/docs/tasks/signal-substrate-v1-stage-a-labeler.md)
in the alchemist repo (sibling directory).

Run cookbook + prerequisites: see [README.md](README.md).

## Cross-repo boundary

This repo is **independent of alchemist**. The only coupling is JSON files
flowing in both directions:

```
alchemist-weaklabel (Python, zigzag segmenter)      alchemist-labeler (this repo)
    │                                                       │
    │  build_blind_precompute (no weak-label opinions)      │
    └──> public/precomputes/<window_id>.json  ──fetch──>    │
                                                            │  UI
    alchemist/tests/support/strategytester/                 │
    manual_regime_audit_v1/ <── manual cp/symlink ── /data/alchemist-labeler/labels/<window_id>.manual_regime_audit_v1.json
```

No build coupling. No shared library.

> The precompute producer is **alchemist-weaklabel** (`scripts/export_blind_pilot_precompute.py`,
> ATR-ZigZag segmenter). The legacy C++ `alchemist/tools/pl-export` path was
> **removed** — its SMA-smoothed PL segmentation merged deep V/Λ moves and it
> mis-named its provenance `pl_proposal_version`. Provenance is now the
> self-describing `segmenter` block (`algo` / `version` / `params_hash`).

## Locked decisions (Step 1)

| # | Decision | Choice | Implication |
|---|---|---|---|
| A | Pre-compute producer | `alchemist-weaklabel` (Python) | `scripts/export_blind_pilot_precompute.py` → blind precompute (bars + segment grid + ht_trendline, no opinions). Superseded the removed opt-in C++ `tools/pl-export`. |
| B | Precompute delivery | Static JSON | UI does `fetch('./precomputes/<window_id>.json')`. Pre-compute writes once per IS window, UI re-reads on load. |
| C | Label JSON destination | `/data/alchemist-labeler/labels/` | Code writes signed `.manual_regime_audit_v1.json` files there. Copy them to `alchemist/tests/support/strategytester/manual_regime_audit_v1/`. |
| D | Single vs multi labeler | Single labeler in v1; schema records `reviewer_id` / `labeler_id` (`betachen`) | Multi-labeler workflow (kappa, agreement) deferred. Schema does not lock out future multi. |

## window_manifest (Step 1 schema, frozen)

Manifest is the **only** entry point for window selection. UI refuses any
`{start_ms, end_ms}` not resolvable via `window_id`.

Filesystem: `alchemist-labeler/public/manifests/<manifest_version>.json` (checked into git)
Served at:  `/manifests/<manifest_version>.json` (Vite serves `public/` at root URL)
Launch:     `?manifest=<version>&window_id=<id>`

```json
{
  "manifest_version": "is-windows-2023-2024-v1",
  "segmenter": {
    "algo": "zigzag_ruptures",
    "version": "zigzag_ruptures_v1",
    "params_hash": "<hash of the segmenter params>",
    "code_git_sha": "<sha of alchemist-weaklabel at run time>"
  },
  "windows": [
    {
      "window_id": "btcusdt-15m-2023-02",
      "market": "BTCUSDT",
      "interval": "15m",
      "is_range": { "start_ms": 1675209600000, "end_ms": 1677628800000 },
      "precompute_path": "precomputes/btcusdt-15m-2023-02.json"
    }
  ],
  "content_hash_sha256": "<sha256 of canonical-serialized object minus this field>"
}
```

UI startup contract (implemented in [src/hooks/useSessionBootstrap.ts](src/hooks/useSessionBootstrap.ts)):
1. Validate `?manifest=`/`?window_id=` shape (`[a-zA-Z0-9._-]+` only — no path traversal).
2. Load `/manifests/<id>.json`; recompute `content_hash_sha256` over canonical-serialized object minus that field; compare. Mismatch → refuse.
3. Resolve `?window_id=` against `manifest.windows[]`. Not found → refuse.
4. Fetch `/<precompute_path>`. Cross-check precompute `is_range` against manifest window `is_range`. Mismatch → refuse.
5. Time-axis lock: `fixLeftEdge` + `fixRightEdge` + `lockVisibleTimeRangeOnResize` on the chart — user can pan/zoom within the IS range, can't drag past the edges into empty OOS area. Defense-in-depth bar-range assertion also rejects any bar with `ms ∉ is_range`.

Content-Type discrimination: Vite dev returns the SPA fallback (`index.html`)
for any missing path, including `.json`. The fetch helper guards against this
by checking `Content-Type: application/json` before parsing — a missing
manifest/precompute surfaces as a clear "file does not exist" refusal, not a
JSON parse error.

Storage layout:
- `public/manifests/` — checked into git (IS-window registry)
- `public/precomputes/` — gitignored (regenerated by `alchemist-weaklabel`)
- `/data/alchemist-labeler/labels/` — local signed label_set output
- `scripts/sign-manifest.mjs` — re-computes and writes back `content_hash_sha256` for a manifest file. Run after editing any manifest. Canonical-serialization algorithm MUST stay in lockstep with [src/lib/canonicalJson.ts](src/lib/canonicalJson.ts).

Segmentation parameters live in `alchemist-weaklabel` (the ATR-ZigZag
`WeakLabelConfig`); the precompute records them indirectly via the `segmenter`
block's `params_hash`, not as named fields in the JSON contract.

## Code map

| Concern | Lives in |
|---|---|
| URL → manifest → precompute bootstrap | [src/hooks/useSessionBootstrap.ts](src/hooks/useSessionBootstrap.ts) |
| Manifest / precompute / bar types | [src/types/manifest.ts](src/types/manifest.ts) |
| Segment + label-state types + display helpers | [src/types/segment.ts](src/types/segment.ts) |
| Session + segment label transitions | [src/stores/labelSessionStore.ts](src/stores/labelSessionStore.ts) |
| Global keyboard router (all hotkeys; `routeLabelHotkey` is unit-tested) | [src/hooks/useLabelHotkeys.ts](src/hooks/useLabelHotkeys.ts) |
| Draft build / restore / label_set import (pure) | [src/lib/draft.ts](src/lib/draft.ts) |
| Draft autosave + restore-on-load + leave-page guard | [src/hooks/useDraftPersistence.ts](src/hooks/useDraftPersistence.ts) |
| Draft export / import UI | [src/components/DraftPanel.tsx](src/components/DraftPanel.tsx) |
| Reader-side label_set validator (old + new files) | [src/lib/labelSetValidator.ts](src/lib/labelSetValidator.ts) |
| label_set verify CLI (`npm run verify:labels -- <files>`) | [scripts/verify-label-set.ts](scripts/verify-label-set.ts) |
| Console rescue for tabs without draft support | [scripts/rescue-draft-from-console.js](scripts/rescue-draft-from-console.js) |
| Unit tests (`npm test`, vitest) | `src/**/*.test.ts`, fixtures in `src/test/` |
| Candle + per-segment overlay + boundary markers | [src/components/chart/KlineChart.tsx](src/components/chart/KlineChart.tsx) |
| Two-row status strip: segment info + hotkey legend (1–6 tag toggles, clickable confidence, manual link) | [src/components/StatusStrip.tsx](src/components/StatusStrip.tsx) |
| Plain-language help for every primary label, tag, confidence, mode (hover + manual copy) | [src/lib/labelHelp.ts](src/lib/labelHelp.ts) |
| Viewport-clamped hover box + help card renderers | [src/components/HoverTip.tsx](src/components/HoverTip.tsx) |
| One-page reviewer manual (second Vite entry `manual.html` → `src/manual.tsx`) | [src/components/LabelManual.tsx](src/components/LabelManual.tsx) |
| Audit completeness panel + export-gate UI + local save trigger | [src/components/CoverageGate.tsx](src/components/CoverageGate.tsx) |
| Pure multi-axis audit-coverage math + export gate | [src/lib/coverage.ts](src/lib/coverage.ts) |
| LabelSet builder + canonical-hash signing | [src/lib/exporter.ts](src/lib/exporter.ts) |
| Effective PL line / slope per segment after boundary edits (chart, strip, export) | [src/lib/segmentGeometry.ts](src/lib/segmentGeometry.ts) |
| Canonical JSON (sorted keys, no whitespace) | [src/lib/canonicalJson.ts](src/lib/canonicalJson.ts) |
| SHA-256 hex (browser `crypto.subtle`) | [src/lib/sha256.ts](src/lib/sha256.ts) |
| Manifest hash signer (one-shot script) | [scripts/sign-manifest.mjs](scripts/sign-manifest.mjs) |

## Label input scope

Per segment the export carries the full `manual_regime_audit_v1` field set:

- `primary_label` — set by the reviewer via the `U/D/O/S/T/A` hotkeys.
- `structure_tags` — optional, toggled with `1–6` or the `1`–`6` squares in the legend row. Positive-
  only evidence: absence is never a confirmed negative. See "Structure tags".
- `label_confidence` — `high` default; `C` cycles / buttons set it (labeled
  segments only).
- `audit_mode` — session toggle `M` (blind / assisted), captured per segment
  when the primary label is assigned.
- `sampling_reason` — sourced per segment from the precompute's weak-label
  layer (`system_opinions[idx].sampling_bucket`); falls back to
  `random_baseline_samples` when the precompute carries no system opinions.
  The precompute weak-label layer is parsed but NOT displayed (decision:
  "system_opinions 仅数据接入").

## Structure tags

`STRUCTURE_TAG_ORDER` in [segment.ts](src/types/segment.ts) is APPEND-ONLY and
is the contract: index i ↔ hotkey `Digit(i+1)` ↔ canonical sort position ↔
exported `structure_tag_vocabulary`. Current 6: `bullish_pullback`,
`bearish_rebound`, `bottom_absorption`, `top_absorption` (阶段 2b),
`deep_valley`, `deep_peak` (2026-12, visual judgement, no numeric threshold).
`HISTORICAL_STRUCTURE_TAG_VOCABULARIES` lists every vocabulary a v1 file was
signed with (4-tag, 6-tag); the validator accepts exactly those.

Rules (enforced in [labelSessionStore.ts](src/stores/labelSessionStore.ts)):

- `toggleStructureTag` works in ANY segment state (tags may precede the primary
  label), never advances, never changes `state` / `primary_label` /
  `reviewed_at_ms`. Blocked only during a boundary edit.
- Tags never enter the export gate or `reviewed_coverage`.
- Consumers read a (segment, tag) pair as `present` / `not_tagged` /
  `not_available` against THAT FILE's `structure_tag_vocabulary`
  (`structureTagStatus` in [labelSetValidator.ts](src/lib/labelSetValidator.ts)).
  Files signed before 2026-12 read `deep_valley` / `deep_peak` as
  `not_available` — never as "absent".
- Adding a tag: append to `StructureTag`, `STRUCTURE_TAG_ORDER`,
  `STRUCTURE_TAG_HELP` ([labelHelp.ts](src/lib/labelHelp.ts)), push the new full order onto
  `HISTORICAL_STRUCTURE_TAG_VOCABULARIES`, keep `label_set_version`, and update
  [docs/deep-structure-tags.md](docs/deep-structure-tags.md)-style consumer notes
  (alchemist `tools/research/human_labels/assets.py` has a fixed vocabulary).

## Draft persistence (unsaved progress)

A label_set can only be saved once every segment is terminal, so partial work
lives in memory. [useDraftPersistence.ts](src/hooks/useDraftPersistence.ts)
autosaves an unsigned `alchemist_labeler_draft_v1` snapshot to localStorage
(key `alchemist-labeler:draft:<manifest>:<window_id>`, per origin = host:port)
on every label mutation (`revision` bump), restores it on every window load
(`loadSeq`), moves an incompatible draft aside instead of overwriting it, and
prompts on page unload while `revision > savedRevision`. The draft panel
exports / imports draft files (cross-port / cross-instance moves) and imports a
signed label_set to resume a saved window. Imports are strict
([draft.ts](src/lib/draft.ts)): window, `is_range`, `segmenter`, segment count
and every precompute boundary must match; label_sets must verify. Drafts are
never written to the label output dir. `useSessionBootstrap` is cancel-safe so
the StrictMode double mount cannot reset a restored session.

Never restart, hot-edit, or overwrite a running labeler instance that may hold
unsaved work in a tab: deploy side-by-side with its own Vite `cacheDir` and
migrate via draft files, unless the user accepts losing it (notes in
[docs/deep-structure-tags.md](docs/deep-structure-tags.md) §3).

## Segment Label Workflow

```
           U/D/O/S/T/A (assignPrimaryLabel)
unreviewed ───────────────────────────────► accepted ── E + ←/→ + Enter ──► edited
                                              ▲  │
                                              │  │ U/D/O/S/T/A changes primary_label
                                              └──┘ and refreshes reviewed_at_ms
```

Implementation rules (enforced by guards in
[labelSessionStore.ts](src/stores/labelSessionStore.ts)):

- `assignPrimaryLabel` is the primary workflow action. It sets the current
  segment's `primary_label`, marks it `accepted`, stamps `reviewed_at_ms`, and
  advances to the next segment.
- Re-pressing `U/D/O/S/T/A` on an already marked segment changes the
  `primary_label` and refreshes `reviewed_at_ms`. This is the intended
  correction path; there is no separate accept/reject review step in the UI.
- `human_prelabel` and `overlay_revealed` remain in the TypeScript state union
  as historical/defensive states, but the normal hotkey workflow does not enter
  them.
- `enterEdit` is allowed from `accepted` or `edited`, and not on the last
  segment (its end is the manifest `is_range.end_ms` — would push past the
  boundary).
- Navigation (`←/→`, `N`) is blocked while `edit.active`.
- Boundary edits clamp to `(segStart + 1 bar, nextEnd - 1 bar)` — neither
  this nor the next segment may degenerate.
- `commitEdit` distinguishes no-op (`accepted`) vs real boundary shift
  (`edited`), and stamps `reviewed_at_ms`.
- `reviewed_at_ms` is set on label assignment and edit commit. This is the
  determinism anchor for export.

Display rule: `accepted && was_rejected → 'rejected_then_relabeled'` still
exists in [types/segment.ts](src/types/segment.ts) for compatibility with the
older review-flow state model, but the current UI has no hotkey that sets
`was_rejected`.

## Hotkeys

Mounted globally via [useLabelHotkeys.ts](src/hooks/useLabelHotkeys.ts).
Ignored while typing in `INPUT` / `TEXTAREA`. Gated on `status === 'ready'`.

| Key | Normal mode | Edit mode |
|---|---|---|
| `U` / `D` / `O` / `S` / `T` / `A` | set `primary_label` to uptrend / downtrend / oscillation / sideways / transition / ambiguous, then advance | (ignored) |
| `E` | enter edit-boundary mode | — |
| `Esc` | — | cancel edit |
| `Enter` | (ignored) | commit edit |
| `←` / `→` | prev / next segment | shift end by ±1 bar |
| `N` | jump to next `unreviewed` segment | (ignored) |
| `1`–`6` | toggle structure tag `STRUCTURE_TAG_ORDER[n-1]` on the current segment (5 = `deep_valley`, 6 = `deep_peak`); no advance | (ignored) |
| `C` | cycle `label_confidence` (labeled segments) | (ignored) |
| `M` | toggle session `audit_mode` blind / assisted | (ignored) |
| `Space` | toggle all PL + HT_TRENDLINE overlays | toggle overlays |

Status strip is two rows on purpose (chart space): row 1 segment info, row 2
workflow hint + legend. Hover help (plain language, from
[labelHelp.ts](src/lib/labelHelp.ts), condensed from the strategy doc's Label
Constitution; the doc stays the authority): legend `U/D/O/S/T/A` and `tags`
(overviews), each `1`–`6` tag square, `C` / `M`, the current primary label and
tag chips in row 1, and the sidebar label rows. Hover never labels; the box is
pointer-transparent. 「查看标注手册」 at the end of row 2 opens `manual.html` in a
new tab: one screen, workflow + principles + every label / tag card rendered
from the same copy; no store or hotkeys on that page. Do not add label rows
back to the strip.

The 6 `primary_label` keys are the only keys that assign a label and advance.
`P` (legacy pullback) is freed — pullback is a `structure_tag`. Keys with
`Ctrl` / `Cmd` / `Alt` held are ignored (browser shortcuts never label), and an
auto-repeating held digit does not re-toggle a tag. Mouse-clicked tag /
confidence buttons do not keep focus, so a later `Space` / `Enter` reaches the
router instead of re-clicking the button. There is no accept/reject review step:
labeling is direct — choose a primary label, advance, and optionally navigate
back to change it, toggle tags, or edit the boundary.

## Audit Export Gate (manual_regime_audit_v1)

Pure math: [src/lib/coverage.ts](src/lib/coverage.ts). UI:
[src/components/CoverageGate.tsx](src/components/CoverageGate.tsx).

The legacy `manual_v1` single 30%-`active_coverage` gate is **removed**. Per
[signal-substrate-v1.md §"Load-bearing labeling decisions" #6], the audit
workflow does NOT require per-window active coverage. The export gate is:

```text
can_export = non-empty audit set AND every selected segment terminal
```

In v1 the "selected audit set" is every PL segment in the window (no real
sample-selection step yet — 阶段 2b). So `can_export` reduces to: at least one
segment, and every segment in `accepted` ∪ `edited`.

Bar count per segment is half-open: `(effective_end - effective_start) / barStepMs`.
Adjacent segments share a boundary, so half-open avoids double-counting.

Coverage is reported as **multi-axis diagnostics**, never collapsed into one
numerator (`CoverageReport` in [coverage.ts](src/lib/coverage.ts)):

| Axis | Field | Counts |
|---|---|---|
| audit completeness | `reviewed_coverage` | terminal segments / selected segments |
| core regime | `core_regime_high_confidence_bars` | high-confidence bars per `{uptrend, downtrend, oscillation}` |
| tradable structure | `tradable_structure_bars_{all,high}_confidence` | bars per `structure_tag` (overlaps the primary axis) |
| risk filter | `risk_filter_bars_{all,high}_confidence` | `transition` bars |
| excluded | `excluded_low_weight_bars` | `sideways` + `ambiguous` bars |

`core_regime` is high-confidence-only (the initial training pool). Primary-label
and structure-tag counts may overlap by design — a segment contributes to its
primary axis AND to each of its tags.

## manual_regime_audit_v1 Export Determinism

Built by [src/lib/exporter.ts](src/lib/exporter.ts). Schema matches the
`manual_regime_audit_v1` label_set draft in
`../alchemist/docs/tasks/signal-substrate-v1.md`. `label_set_version` is
`manual_regime_audit_v1`; the filename suffix is `.manual_regime_audit_v1.json`.
Per-segment fields: `primary_label`, sorted `structure_tags`,
`label_confidence`, `audit_mode`, `sampling_reason`, `source`, `pl_slope`,
`ht_trendline_slope`, `reviewer_id`, `reviewed_at_utc`, `reviewer_note`.

`pl_slope` is the slope (price per bar, `(close_last - close_first) / bars`,
the alchemist-weaklabel rule) over the segment's effective bars: the
precompute value byte-for-byte when its first/last bar are unchanged,
recomputed from bar closes for an edited segment and the segment after it
(`segmentLines` in [segmentGeometry.ts](src/lib/segmentGeometry.ts); the chart's
pink line and the strip's `slope:` use the same helper, live while editing).
Files signed before this fix carry the stale precompute slope on edited
segments; no consumer reads `pl_slope`. `ht_trendline_slope` always used the
effective range.

`structure_tags` MUST be canonical-sorted (`STRUCTURE_TAG_ORDER` in
[segment.ts](src/types/segment.ts), via `sortStructureTags`) before hashing —
`canonicalJson` sorts object keys but not array elements, so two equivalent tag
sets only hash identically if the exporter sorts the array.

`structure_tag_vocabulary` and the keys of both `tradable_structure_bars_*`
coverage blocks are the full `STRUCTURE_TAG_ORDER` (6 tags since 2026-12; files
signed earlier carry 4). Tag coverage: each segment adds its half-open bar
count to every tag it carries (all-confidence), and to the high-confidence
block when `label_confidence == 'high'`. A tag toggle changes the hash but does
not restamp `reviewed_at_ms` / `created_at_utc`.

The signing rule is pinned by `src/test/goldenOldLabelSet.ts` (signed by an
independent Python implementation) and by `npm run verify:labels` over the
historical files.

The export contract:

- `content_hash_sha256` is computed over the canonical-serialized object with
  `content_hash_sha256: ""` substituted in. Same convention as the manifest
  hash (Step 3). Downstream consumers verify by canonical-serializing with
  the field zeroed and re-hashing.
- `created_at_utc = max(reviewed_at_ms across all segments)`. Stable across
  consecutive exports with no intervening label mutation; flips when any
  segment is re-labeled.
- Per-segment `reviewed_at_utc` is set when the segment is labeled or an edit
  is committed.

Together these mean: two consecutive Save clicks with no label edits
produce byte-identical canonical strings AND byte-identical hashes. Any
label / boundary / state change flips the hash.

The saved file is pretty-printed (2-space indent) for human diffability; the
hash is computed over the CANONICAL form, not the pretty form, so the consumer
must re-canonicalize before verifying.

## Load-Bearing Labeling Decisions

Sourced from [signal-substrate-v1.md §"Load-bearing labeling decisions"](../alchemist/docs/tasks/signal-substrate-v1.md).
Current enforcement points:

1. **PL is never a label by default.** The 6-value `primary_label` vocabulary
   (`uptrend` / `downtrend` / `oscillation` / `sideways` / `transition` /
   `ambiguous`) is set by the reviewer, not by PL. Enforced by:
   `assignPrimaryLabel` requires an explicit `U/D/O/S/T/A` keystroke. The
   precompute weak-label layer (`system_opinions`) stays distinguishable —
   it is parsed for `sampling_reason` only, never written as the human label.
2. **Direct segment labeling.** The workflow intentionally skips the old
   review step: `U/D/O/S/T/A` marks the segment as `accepted` and advances.
   Corrections are made by navigating back and pressing another label key.
3. **HT_TRENDLINE second-opinion overlay.** Continuous real-valued
   instantaneous trendline (Hilbert transform), price-scale-comparable to
   PL. Rendered as line series alongside PL. `Space` toggles all overlays for
   chart context; overlays are not a required review gate.
4. **OOS range hard-blocked.** Manifest is the only entry point;
   `is_range` is checked at fetch time (precompute cross-check) and at
   chart-axis level (`fixLeftEdge` / `fixRightEdge`). Defense-in-depth
   bar-range assertion in [useSessionBootstrap.ts](src/hooks/useSessionBootstrap.ts).
5. **Multi-axis audit coverage.** See "Audit Export Gate" above. The export
   gate is audit completeness (non-empty set, every segment terminal), not a
   single `active_coverage` numerator. Coverage is reported as multi-axis
   diagnostics so the gate cannot be gamed by spamming one label.
6. **Reviewer provenance + version pinning.** Export schema carries
   `labeler_id`, per-segment `reviewer_id`, `reviewed_at_utc`,
   `segmenter` (`algo`/`version`/`params_hash`/`code_git_sha`), `label_set_version`, and
   `content_hash_sha256`. Downstream `CalibrationArtifact v4` references
   `label_set_version` + `label_set_hash` so verdicts trace back to the exact
   labeled file. For `manual_regime_audit_v1`, sorted `structure_tags`,
   `label_confidence`, per-segment `audit_mode`, and per-segment
   `sampling_reason` are also load-bearing.

Any future change in this repo that touches segment / state / export logic
must re-verify these six.

## Tech stack

- React 18 + TypeScript + Vite
- lightweight-charts v4 (chart core; candle + line series + setMarkers)
- Zustand (label-session state; not used for chart data)
- Tailwind CSS
- No router, no TanStack Query, no WebSocket

## Project scope rule

This is an independent subproject. Only modify files within this directory.
Do NOT traverse or modify files outside of this directory, except as documented
by the cross-repo boundary above.
