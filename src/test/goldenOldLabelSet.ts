// A label_set in the PRE-extension shape (4-tag structure_tag_vocabulary),
// signed by an independent implementation (Python json.dumps(sort_keys=True,
// separators=(',', ':')) + sha256). Pins the canonical-hash rule: if this stops
// verifying, the signing convention changed and old files would break.
export const GOLDEN_OLD_LABEL_SET = {
  "label_set_version": "manual_regime_audit_v1",
  "labeler_id": "betachen",
  "market": "BTCUSDT",
  "timeframe": "15m",
  "is_range": {
    "start_ms": 1650672000000,
    "end_ms": 1650685500000
  },
  "primary_vocabulary": [
    "uptrend",
    "downtrend",
    "oscillation",
    "sideways",
    "transition",
    "ambiguous"
  ],
  "structure_tag_vocabulary": [
    "bullish_pullback",
    "bearish_rebound",
    "bottom_absorption",
    "top_absorption"
  ],
  "segmenter": {
    "algo": "zigzag_ruptures",
    "version": "zigzag_ruptures_v1",
    "params_hash": "fd93d9bffe297ca1",
    "code_git_sha": "test"
  },
  "ht_trendline_overlay_used": true,
  "segments": [
    {
      "start_ms": 1650672000000,
      "end_ms": 1650679200000,
      "primary_label": "oscillation",
      "structure_tags": [],
      "label_confidence": "high",
      "audit_mode": "blind",
      "annotator_provenance": "human_blind",
      "sampling_reason": "random_baseline_samples",
      "source": "accepted",
      "pl_slope": 0.5,
      "ht_trendline_slope": 0.25,
      "reviewer_id": "betachen",
      "reviewed_at_utc": "2026-12-01T00:00:00.000Z",
      "reviewer_note": ""
    },
    {
      "start_ms": 1650679200000,
      "end_ms": 1650686400000,
      "primary_label": "downtrend",
      "structure_tags": [
        "bearish_rebound"
      ],
      "label_confidence": "high",
      "audit_mode": "blind",
      "annotator_provenance": "human_blind",
      "sampling_reason": "random_baseline_samples",
      "source": "edited",
      "pl_slope": -12.25,
      "ht_trendline_slope": -0.5,
      "reviewer_id": "betachen",
      "reviewed_at_utc": "2026-12-01T00:05:00.000Z",
      "reviewer_note": ""
    }
  ],
  "coverage": {
    "selected_audit_segments": 2,
    "reviewed_segments": 2,
    "reviewed_coverage": 1,
    "core_regime_high_confidence_bars": {
      "uptrend": 0,
      "downtrend": 8,
      "oscillation": 8
    },
    "tradable_structure_bars_all_confidence": {
      "bullish_pullback": 0,
      "bearish_rebound": 8,
      "bottom_absorption": 0,
      "top_absorption": 0
    },
    "tradable_structure_bars_high_confidence": {
      "bullish_pullback": 0,
      "bearish_rebound": 8,
      "bottom_absorption": 0,
      "top_absorption": 0
    },
    "risk_filter_bars_all_confidence": {
      "transition": 0
    },
    "risk_filter_bars_high_confidence": {
      "transition": 0
    },
    "excluded_low_weight_bars": {
      "sideways": 0,
      "ambiguous": 0
    },
    "_doc": "golden fixture"
  },
  "content_hash_sha256": "7183542350491b5b63af57c2f4adcb2344f77e2e5714aa43b344c95b62c36896",
  "created_at_utc": "2026-12-01T00:05:00.000Z"
} as const

export const GOLDEN_OLD_HASH = '7183542350491b5b63af57c2f4adcb2344f77e2e5714aa43b344c95b62c36896'
