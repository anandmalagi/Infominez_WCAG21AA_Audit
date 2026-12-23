'use strict';
// "Audit status" report: how the audit was done (tools vs manual), what was covered, and what a person must still
// verify before the audit can be called complete. Automation alone never marks an audit complete.
const { buildReportData } = require('../reportData');
const { computeRisk } = require('../risk');
const { MANUAL_CHECKLIST } = require('../manualChecklist');
const { SC } = require('../wcag');
const { PLAN } = require('../config/titleII');
const { pagesAudited } = require('../pagesAudited');
const { documentsAudited } = require('../documentsAudited');
const VN = require('../verifyNotes');
const { esc } = require('../report');
const { toolCapacity, toolPie } = require('./pie');

const STATUS_TEXT = {
  fail: 'Automated check found failures. Fix, rescan, then verify manually.',
  review: 'Automated check could not decide. Verify manually.',
  clean: 'No automated failures found. Manual verification is still required.',
  manual: 'Automation cannot test this. Manual test required.',
};
const STATUS_LABEL = { fail: 'Fails (automated)', review: 'Needs review', clean: 'No automated failures', manual: 'Manual only' };

function renderAuditStatus(db, auditId, entity = {}, extra = {}) {
  const d = buildReportData(db, auditId);
  const risk = computeRisk(db, auditId, entity);
  const pa = pagesAudited(db, auditId);
  const docs = documentsAudited(db, auditId);
  const countState = (st, ext) => docs.filter((x) => x.state === st && (ext === undefined || x.external === ext)).length;
  const notChecked = docs.filter((x) => (x.state === 'not_checked' || x.state === 'pending') && !x.external);
  const external = docs.filter((x) => x.external);
  const name = entity.name || d.audit.project;
  const date = new Date().toLocaleString('en-US', { dateStyle: 'long', timeStyle: 'short' });
  const byId = new Map(d.criteria.map((c) => [c.id, c]));
  const manualById = new Map(MANUAL_CHECKLIST.map((m) => [m.sc, m]));
  const cap = toolCapacity(d.criteria);
  const inv = extra.tools || { automated: [], manual: [], notUsed: [] };
  const limitNote = pa.limitReached ? ` <strong>Sample only: the page limit of ${pa.limit} was reached, so ${pa.notScanned} page(s) found were not scanned.</strong>` : '';

  const invAuto = inv.automated.map((t) => `<tr><td>${esc(t.name)}</td><td>${esc(t.free)}</td><td>${esc(t.mode)}</td><td>${esc(t.use)}</td><td>${esc(t.status)}</td></tr>`).join('');
  const invManual = inv.manual.map((t) => `<tr><td>${esc(t.name)}</td><td>${esc(t.free)}</td><td>${esc(t.mode)}</td><td>${esc(t.use)}</td></tr>`).join('');
  const invNot = inv.notUsed.map((t) => `<li><strong>${esc(t.name)}:</strong> ${esc(t.reason)}</li>`).join('');

  const criteriaRows = SC.map((s) => {
    const c = byId.get(s.id) || { status: 'manual', automatedRules: 0 };
    const m = manualById.get(s.id) || { methods: '', verify: '' };
    const cid = 'sc-' + s.id.replace(/\./g, '-');
    return `<tr><td>${esc(s.id)}</td><td>${esc(s.name)}<br><span class="small">Level ${esc(s.level)}</span></td>
      <td class="st-${esc(c.status)}">${esc(STATUS_LABEL[c.status])}<br><span class="small">${esc(STATUS_TEXT[c.status])}</span></td>
      <td>${esc(m.methods)}</td><td>${esc(m.verify)}</td>
      <td><label><input type="checkbox" id="${cid}"> Verified</label></td></tr>`;
  }).join('');

  const docRows = docs.map((x) => {
    let result;
    if (x.state === 'checked') result = x.issues.length ? `Automated problems: ${esc(x.issueText.join('; '))}` : 'No automated problems';
    else if (x.state === 'media') result = 'Video or audio';
    else result = `<strong>Not checked.</strong> ${esc(x.reason)}`;
    const note = x.state === 'checked' && x.issues.length ? VN.document[x.issues[0]] || VN.document.default : VN.document.default;
    const where = x.external ? ' <span class="small">(hosted by another organization)</span>' : '';
    return `<tr><td><a href="${esc(x.url)}">${esc(x.url)}</a>${where}</td><td>${esc(x.kind)}</td><td>${result}</td>
      <td>${esc(note)}</td><td><label><input type="checkbox"> Checked by a person</label></td></tr>`;
  }).join('') || '<tr><td colspan="5">No documents found in this scan.</td></tr>';

  const pageRows = pa.pages.map((p, i) => {
    const check = p.notScanned ? '<span class="small">Not audited (outside this sample)</span>'
      : `<label><input type="checkbox" id="pg-${i}"> Checked</label>`;
    return `<tr><td>${p.n}</td><td><a href="${esc(p.url)}">${esc(p.url)}</a><br><span class="small">${esc(p.title)}</span></td>
      <td>${esc(p.result)}</td><td>${p.notScanned ? '' : esc(VN.page)}</td><td>${check}</td></tr>`;
  }).join('') || '<tr><td colspan="5">No pages found.</td></tr>';

  const coverageNote = pa.lowCoverage ? `<p class="warn"><strong>Coverage warning:</strong> only ${pa.scanned} page(s) were scanned. The site may block automated access, build its menus with scripts, or redirect to another address. Results do not describe the whole site.</p>` : '';
  const uncheckedNote = notChecked.length ? `<p class="warn"><strong>${notChecked.length} county document(s) were not checked</strong> (see section 5).</p>` : '';
  const reviewLine = d.summary.reviewNodes
    ? `Items the tool could not decide: ${d.summary.reviewNodes} elements across ${d.summary.reviewKinds} kinds of issue${d.summary.reviewCritical ? `, including ${d.summary.reviewCritical} critical` : ''}. These need a person to check.`
    : 'No items the tool could not decide.';

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Infominez Website accessibility audit: audit status, ${esc(name)}</title>
<style>
  body { font: 15px/1.55 system-ui, "Segoe UI", Arial, sans-serif; color:#1d1b16; max-width:72rem; margin:2rem auto; padding:0 1rem; }
  h1 { font-size:1.6rem; margin:.2rem 0; } h2 { font-size:1.2rem; margin-top:2.2rem; border-bottom:1px solid #d9d4c7; padding-bottom:.3rem; }
  h3 { font-size:1rem; margin-top:1.2rem; }
  table { width:100%; border-collapse:collapse; font-size:.9rem; margin:.5rem 0 1rem; }
  th, td { border-bottom:1px solid #d9d4c7; padding:.4rem .5rem; text-align:left; vertical-align:top; }
  th { background:#f4f1e6; } .small { color:#4a463d; font-size:.85rem; } .meta { color:#4a463d; }
  .verdict { border:2px solid #8a1c10; padding:.8rem 1rem; border-radius:4px; }
  .verdict strong { color:#8a1c10; }
  .st-fail { color:#8a1c10; font-weight:bold; } .st-review { color:#7a6a00; font-weight:bold; }
  .st-clean { color:#2d6a3e; } .st-manual { color:#4a463d; font-style:italic; }
  .note { background:#f4f1e6; border-left:4px solid #7a6a00; padding:.6rem .9rem; font-size:.9rem; }
  .warn { background:#fbeee9; border-left:4px solid #8a1c10; padding:.6rem .9rem; font-size:.92rem; }
  figure.pie { display:flex; flex-wrap:wrap; gap:1.2rem; align-items:flex-start; margin:1rem 0; }
  figure.pie svg { flex:0 0 220px; } figure.pie figcaption { flex:1 1 20rem; font-size:.92rem; }
  .pie-table { flex:1 1 100%; } .swatch { display:inline-block; width:.9rem; height:.9rem; margin-right:.4rem; vertical-align:middle; border-radius:2px; }
  .signoff p { margin:.6rem 0; } .line { display:inline-block; border-bottom:1px solid #1d1b16; min-width:18rem; }
  input[type=checkbox] { transform: scale(1.2); margin-right:.3rem; }
  a:focus-visible, input:focus-visible { outline:3px solid #1f5fbf; outline-offset:2px; }
</style></head>
<body>
<header>
  <p class="meta">${esc(PLAN.vendorName)} &middot; Audit status &middot; ${esc(date)}</p>
  <h1>Infominez Website accessibility audit: ${esc(name)}</h1>
  <p class="meta">Website: <a href="${esc(d.audit.baseUrl)}">${esc(d.audit.baseUrl)}</a> &middot; Standard: WCAG 2.1 Level A and AA &middot; Audit run #${auditId}</p>
</header>

<section aria-labelledby="s0">
  <h2 id="s0">1. How this audit was done</h2>
  ${toolPie(cap)}
  <p><strong>AI-based tools used in this audit: none.</strong> Every check is rule-based and listed in section 2.</p>
</section>

<section aria-labelledby="s1">
  <h2 id="s1">2. Audit status</h2>
  <div class="verdict" role="status"><strong>NOT COMPLETE.</strong> The automated scan has run. This audit is complete only when every item in sections 5 and 6 is verified by a person and the sign-off in section 7 is done.</div>
  <p>Automated tools find some problems and cannot confirm conformance. A &ldquo;No automated failures&rdquo; result does not mean a criterion passes.</p>
  ${coverageNote}${uncheckedNote}
  <ul>
    <li>Web pages scanned: ${pa.scanned} of ${pa.pages.length} found (failed: ${pa.failed}).${limitNote}</li>
    <li>Documents checked: ${risk.docsChecked}; not checked: ${notChecked.length}; hosted by another organization: ${external.length}; with automated problems: ${risk.docsWithIssues}</li>
    <li>Automated problems: ${d.summary.impactNodes.critical + d.summary.impactNodes.serious + d.summary.impactNodes.moderate + d.summary.impactNodes.minor} elements across ${d.summary.failingRules} kinds of issue</li>
    <li>${esc(reviewLine)}</li>
    <li>Criteria with automated failures: ${d.summary.criteriaFailing}. Needing review: ${d.summary.criteriaReview}. No automated failures: ${d.summary.criteriaClean}. Manual only: ${d.summary.criteriaManual}.</li>
  </ul>
</section>

<section aria-labelledby="s2">
  <h2 id="s2">3. Tools used</h2>
  <h3>Automated (run by this tool or available to it)</h3>
  <table><thead><tr><th scope="col">Tool</th><th scope="col">Free or paid</th><th scope="col">Mode</th><th scope="col">What it does</th><th scope="col">Status on this machine</th></tr></thead><tbody>${invAuto}</tbody></table>
  <h3>Manual (used by the auditor, not run by this tool)</h3>
  <table><thead><tr><th scope="col">Tool</th><th scope="col">Free or paid</th><th scope="col">Mode</th><th scope="col">What the auditor does with it</th></tr></thead><tbody>${invManual}</tbody></table>
  <h3>Considered and not used</h3>
  <ul>${invNot}</ul>
</section>

<section aria-labelledby="s3">
  <h2 id="s3">4. Pages audited</h2>
  <p>${pa.scanned} of ${pa.pages.length} page(s) scanned.${limitNote}</p>
  <table><thead><tr><th scope="col">#</th><th scope="col">Page</th><th scope="col">Result</th><th scope="col">What to verify</th><th scope="col">Checked</th></tr></thead><tbody>${pageRows}</tbody></table>
</section>

<section aria-labelledby="s4">
  <h2 id="s4">5. Documents</h2>
  <p>${countState('checked')} checked, ${notChecked.length} county document(s) not checked, ${external.length} hosted by another organization. Every checked document still needs a person to open it.</p>
  <table><thead><tr><th scope="col">File</th><th scope="col">Type</th><th scope="col">Automated result</th><th scope="col">What to verify</th><th scope="col">Verified</th></tr></thead><tbody>${docRows}</tbody></table>
</section>

<section aria-labelledby="s5">
  <h2 id="s5">6. Success criteria: manual verification (all 50)</h2>
  <p>Each criterion needs a recorded human result on the sampled pages before the audit can be called complete. Full procedures are in <code>docs/MANUAL_CHECKLIST.md</code>.</p>
  <table><thead><tr><th scope="col">SC</th><th scope="col">Criterion</th><th scope="col">Automated result</th><th scope="col">Manual methods</th><th scope="col">What to verify</th><th scope="col">Verified</th></tr></thead><tbody>${criteriaRows}</tbody></table>
</section>

<section aria-labelledby="s6" class="signoff">
  <h2 id="s6">7. Sign-off: audit complete only when all boxes are ticked</h2>
  <p>&#9744; Every website problem in the findings report has been fixed, or recorded as accepted with a reason.</p>
  <p>&#9744; Every item the tool could not decide has been checked by a person.</p>
  <p>&#9744; The scan has been run again after the fixes, and the results compared with this one.</p>
  <p>&#9744; All 50 criteria in section 6 have a recorded manual result on the sampled pages.</p>
  <p>&#9744; Every county document in section 5 has been opened and checked by a person, or its reason for not being checked has been resolved.</p>
  <p>&#9744; A second person has reviewed the failures and the Pass results.</p>
  <p>Tester: <span class="line">&nbsp;</span> Date: <span class="line">&nbsp;</span></p>
  <p>Reviewer: <span class="line">&nbsp;</span> Date: <span class="line">&nbsp;</span></p>
</section>

<section aria-labelledby="s7">
  <h2 id="s7">8. Limits</h2>
  <p class="note">This report records what automated tools found and what remains to be checked. It does not certify WCAG or ADA conformance and is not legal advice. Cost and deadline figures are planning estimates from the market plan.</p>
</section>
</body></html>`;
}
module.exports = { renderAuditStatus };
