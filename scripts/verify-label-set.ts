// Verify signed manual_regime_audit_v1 label_set files (old 4-tag and new
// 6-tag): version, content hash, vocabulary, geometry, coverage. Uses the same
// validator as the app (src/lib/labelSetValidator.ts).
//
// Usage: npm run verify:labels -- <file.manual_regime_audit_v1.json> [...]
// Prints one line per file (no label content); exit 1 if any file fails.

import { readFileSync } from 'node:fs'
import { validateLabelSet } from '../src/lib/labelSetValidator'

const files = process.argv.slice(2).filter((a) => a !== '--')
if (files.length === 0) {
  console.error('usage: npm run verify:labels -- <label_set.json> [...]')
  process.exit(2)
}

let failed = 0
for (const file of files) {
  let doc: unknown
  try {
    doc = JSON.parse(readFileSync(file, 'utf8'))
  } catch (e) {
    failed++
    console.log(`FAIL ${file}\n     cannot read JSON: ${e instanceof Error ? e.message : String(e)}`)
    continue
  }
  const check = await validateLabelSet(doc)
  const vocab = check.structure_tag_vocabulary ? `${check.structure_tag_vocabulary.length}-tag` : 'unknown'
  if (check.ok) {
    console.log(`OK   ${file}  vocabulary=${vocab}  segments=${check.segment_count}  hash=${check.stored_hash?.slice(0, 16)}…`)
  } else {
    failed++
    console.log(`FAIL ${file}  vocabulary=${vocab}`)
    for (const err of check.errors) console.log(`     ${err}`)
  }
}
console.log(`${files.length - failed}/${files.length} verified`)
process.exit(failed > 0 ? 1 : 0)
