'use strict';
// Two-page executive report for clerks and IT directors (plan: "2-page report"). Plain language, no jargon.
const { buildReportData } = require('../reportData');
const { computeRisk } = require('../risk');
const { PLAN, PLAIN_RULE, DOC_ISSUE_TEXT } = require('../config/titleII');
const { esc } = require('../report');

const money = (n) => '$' + Number(n).toLocaleString('en-US');
const KIND_LABEL = { pdf: 'PDF', docx: 'Word', pptx: 'PowerPoint', xlsx: 'Excel' };

function buildExecutive(db, auditId, entity = {}) {
  const d = buildReportData(db, auditId);
  const r = computeRisk(db, auditId, entity);
  const top = d.violations.slice(0, 5);
  const docs = db.prepare(`SELECT d.kind, COUNT(*) n, SUM(CASE WHEN dc.tier='tagged' THEN 1 ELSE 0 END) tagged,
      SUM(COALESCE(dc.units,0)) units, SUM(COALESCE(dc.est_price_usd,0)) cost
    FROM documents d LEFT JOIN document_checks dc ON dc.document_id=d.id WHERE d.audit_id=? GROUP BY d.kind`).all(auditId);
  const docIssues = db.prepare(`SELECT dc.issues_json FROM document_checks dc JOIN documents d ON d.id=dc.document_id WHERE d.audit_id=?`).all(auditId);
  const issueCounts = {};
  for (const row of docIssues) for (const i of JSON.parse(row.issues_json || '[]')) issueCounts[i] = (issueCounts[i] || 0) + 1;
  const topDocIssues = Object.entries(issueCounts).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const date = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const name = entity.name || d.audit.project;

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ADA Title II risk scan: ${esc(name)}</title>
<style>
  @page { size: Letter; margin: 0.6in; }
  body { font: 11pt/1.45 system-ui, "Segoe UI", Arial, sans-serif; color:#1d1b16; max-width:7.3in; margin:1.5rem auto; padding:0 .5rem; }
  .page { min-height: 9.6in; page-break-after: always; } .page:last-child { page-break-after: auto; }
  h1 { font-size: 20pt; margin:0 0 .2rem; } h2 { font-size: 13pt; margin:1.2rem 0 .4rem; border-bottom:1px solid #d9d4c7; padding-bottom:.2rem; }
  .meta { color:#4a463d; font-size:9.5pt; margin:0 0 .8rem; }
  .score { display:flex; gap:.8rem; margin:.8rem 0; } .score div { border:1px solid #d9d4c7; border-radius:4px; padding:.6rem .8rem; flex:1; }
  .score strong { display:block; font-size:18pt; } .band { font-weight:bold; }
  .band-Low{color:#2d6a3e} .band-Moderate{color:#7a6a00} .band-High{color:#b4501a} .band-Severe{color:#8a1c10}
  table { width:100%; border-collapse:collapse; font-size:10pt; margin:.4rem 0; }
  th, td { border-bottom:1px solid #d9d4c7; padding:.3rem .4rem; text-align:left; vertical-align:top; }
  ol, ul { margin:.3rem 0 .3rem 1.2rem; padding:0; } li { margin-bottom:.35rem; }
  .box { background:#f4f1e6; border-left:4px solid #7a6a00; padding:.5rem .8rem; font-size:9.8pt; }
  .small { font-size:9pt; color:#4a463d; }
  @media print { body { margin:0; } }
</style></head>
<body>
<section class="page" aria-labelledby="p1">
  <p class="meta">${esc(PLAN.vendorName)} &middot; Free ADA Title II risk scan &middot; ${esc(date)}</p>
  <h1 id="p1">Website and document accessibility: ${esc(name)}</h1>
  <p class="meta">Website: ${esc(d.audit.baseUrl)} &middot; Pages checked: ${d.scan.pagesScanned} &middot; Documents checked: ${r.docsChecked}</p>

  <div class="score">
    <div><strong class="band band-${r.band}">${r.score}/100</strong>Risk score: <span class="band band-${r.band}">${r.band}</span></div>
    <div><strong>${esc(r.deadline.date)}</strong>Deadline for your organization<br><span class="small">${esc(r.deadline.basis)}</span></div>
    <div><strong>${money(r.costLow)} to ${money(r.costHigh)}</strong>Estimated remediation cost</div>
  </div>

  <h2>What the scan found</h2>
  <ul>
    <li>${d.summary.impactNodes.critical + d.summary.impactNodes.serious} website elements with critical or serious problems, across ${d.violations.length} kinds of issue.</li>
    <li>${r.docsChecked} PDF and Office documents checked. ${r.docsWithIssues} (${r.docsChecked ? Math.round(100 * r.docsWithIssues / r.docsChecked) : 0}%) have at least one problem.</li>
    <li>${r.docUnits} document pages, slides or sheets in total${r.docsMediaForReview ? `; ${r.docsMediaForReview} video or audio file(s) need a person to check captions and description` : ''}.</li>
  </ul>

  <h2>The most important website problems</h2>
  <ol>
    ${top.map((g) => `<li>${esc(PLAIN_RULE[g.rule] || g.help)} <span class="small">(${g.nodeTotal} place${g.nodeTotal === 1 ? '' : 's'}; ${g.pages.length} page${g.pages.length === 1 ? '' : 's'})</span></li>`).join('\n    ') || '<li>No automated website violations found.</li>'}
  </ol>

  <h2>The most common document problems</h2>
  <ul>
    ${topDocIssues.map(([k, n]) => `<li>${esc(DOC_ISSUE_TEXT[k] || k)} <span class="small">(${n} file${n === 1 ? '' : 's'})</span></li>`).join('\n    ') || '<li>No document problems detected.</li>'}
  </ul>
</section>

<section class="page" aria-labelledby="p2">
  <h2 id="p2">Documents by type and estimated cost</h2>
  <table><thead><tr><th scope="col">Type</th><th scope="col">Files</th><th scope="col">Tagged</th><th scope="col">Pages or units</th><th scope="col">Estimated cost</th></tr></thead>
  <tbody>${docs.map((x) => `<tr><td>${esc(KIND_LABEL[x.kind] || x.kind)}</td><td>${x.n}</td><td>${x.tagged || 0}</td><td>${x.units || 0}</td><td>${money(Math.round(x.cost || 0))}</td></tr>`).join('') || '<tr><td colspan="5">No documents found.</td></tr>'}</tbody></table>

  <h2>What we would do next</h2>
  <ol>
    <li><strong>Confirm the findings.</strong> A person checks the highest-risk pages and files. Assessment fixed fee: ${money(r.assessmentFee)}, which includes a 25-page sample fix.</li>
    <li><strong>Fix in priority order.</strong> Public-facing forms, agendas, permits and high-traffic pages first. Documents are fixed by trained staff and checked against WCAG 2.1 AA before they are returned.</li>
    <li><strong>Keep it fixed.</strong> New documents are fixed within 72 hours and the site is rescanned each month.</li>
  </ol>

  <h2>How to read this report</h2>
  <div class="box">
    <p>This is an automated scan. It finds some problems, not all of them, and it does not certify that any website or document meets WCAG 2.1 AA or the ADA. Cost figures are planning estimates from standard per-page and hourly rates, with a range to allow for uncertainty; they are not quotes. Deadlines are as summarised by the vendor and should be checked against the Federal Register before you rely on them. This report is not legal advice.</p>
  </div>
  <p class="small">Scan date: ${esc(d.generatedAt)}. Standard: WCAG 2.1 Level A and AA. Full technical findings are in the technical report.</p>
</section>
</body></html>`;
}
module.exports = { buildExecutive };
