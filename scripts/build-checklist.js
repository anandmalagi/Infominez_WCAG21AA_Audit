'use strict';
// Builds docs/MANUAL_CHECKLIST.md and out/manual-checklist.csv from src/manualChecklist.js.
// Fails if the checklist does not cover exactly the 50 WCAG 2.1 A/AA criteria in src/wcag.js.
const fs = require('node:fs'); const path = require('node:path');
const { SC } = require('../src/wcag');
const { MANUAL_CHECKLIST } = require('../src/manualChecklist');

const bySc = new Map(MANUAL_CHECKLIST.map((c) => [c.sc, c]));
const missing = SC.filter((s) => !bySc.has(s.id)).map((s) => s.id);
const extra = MANUAL_CHECKLIST.filter((c) => !SC.some((s) => s.id === c.sc)).map((c) => c.sc);
if (missing.length || extra.length || MANUAL_CHECKLIST.length !== 50) {
  console.error('Coverage error', { count: MANUAL_CHECKLIST.length, missing, extra }); process.exit(1);
}
const esc = (s) => String(s).replace(/\|/g, '\\|');
const csvCell = (s) => `"${String(s).replace(/"/g, '""')}"`;
const principles = { 1: 'Perceivable', 2: 'Operable', 3: 'Understandable', 4: 'Robust' };

let md = `# Manual testing checklist: WCAG 2.1 Level A and AA (50 success criteria)

Use this checklist after the automated scan. Automation can detect only part of these criteria. Every criterion below needs a human result.

## How to record results
Each criterion gets one result per page template, per document, or per process:
- **Pass**: the procedure was run and every instance met the criterion.
- **Fail**: at least one instance does not meet it. Record the page, the element, the steps to reproduce, and a screenshot or recording.
- **Not applicable**: nothing on the page triggers the criterion. Record why (for example, "no video on this page").
- **Cannot tell**: the test could not be completed. Record what blocked it.

A "Pass" must name the pages and states tested. A result with no sampled pages is not a conformance claim.

## Method key
- **KB** keyboard only (no mouse or touch)
- **SR** screen reader: NVDA with Firefox or Chrome on Windows, JAWS with Chrome on Windows, VoiceOver on macOS and iOS, TalkBack on Android
- **ZM** browser zoom and text resize to 200% and 400%, and text spacing
- **VIS** visual inspection, colour analyser, greyscale view
- **MED** captions, transcripts and audio description in the media player
- **SPK** speech input, for example Voice Control (macOS, iOS) or Dragon
- **CODE** DevTools inspection of the DOM, accessibility tree and rendered HTML
- **MOT** timing, motion and gesture tests on a touch device

Tester tools to use: a colour contrast analyser, a flash analysis tool (Harding FPA), an HTML validator, and browser DevTools.

## Procedure
1. Sample the pages and documents to be tested, including each template and each unique form or process.
2. Run the keyboard, screen reader, zoom and visual procedures on each sample.
3. Record each result against the criterion ID in the audit tool.
4. A second tester reviews every Fail, and every Pass on a criterion that has a high failure rate elsewhere in the audit.
5. Retest after remediation and record the result as a new check.

`;

for (const [p, name] of Object.entries(principles)) {
  md += `\n## ${p}. ${name}\n\n| SC | Name | Level | Methods | Procedure | What to verify (one line) | Pass when | Common failures |\n|---|---|---|---|---|---|---|---|\n`;
  for (const s of SC.filter((x) => x.id[0] === p)) {
    const c = bySc.get(s.id);
    md += `| ${s.id} | ${esc(s.name)} | ${s.level} | ${c.methods} | ${esc(c.steps)} | ${esc(c.verify)} | ${esc(c.pass)} | ${esc(c.fail)} |\n`;
  }
}
md += `\n## Result sheet\n\nCopy this table per audit. Leave one row for each page template, document or process.\n\n| SC | Page or template | Result (Pass / Fail / N/A / Cannot tell) | Tester | Date | Evidence link | Notes |\n|---|---|---|---|---|---|---|\n`;

const csv = ['sc_id,name,level,principle,methods,procedure,what_to_verify,pass_when,common_failures']
  .concat(SC.map((s) => [s.id, s.name, s.level, principles[s.id[0]], bySc.get(s.id).methods, bySc.get(s.id).steps, bySc.get(s.id).verify, bySc.get(s.id).pass, bySc.get(s.id).fail].map(csvCell).join(',')))
  .join('\n') + '\n';

fs.mkdirSync('docs', { recursive: true }); fs.mkdirSync('out', { recursive: true });
fs.writeFileSync(path.join('docs', 'MANUAL_CHECKLIST.md'), md);
fs.writeFileSync(path.join('out', 'manual-checklist.csv'), csv);
console.log(`OK: ${SC.length} criteria written to docs/MANUAL_CHECKLIST.md and out/manual-checklist.csv`);
