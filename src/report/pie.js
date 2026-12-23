'use strict';
// Tool-capacity pie chart. Drawn as inline SVG (no scripts, works under the page's security policy),
// with a text table beside it so screen reader users get the same numbers.
const { esc } = require('../report');

function toolCapacity(criteria) {
  const total = criteria.length;
  const tool = criteria.filter((c) => c.automatedRules > 0).length;
  const toolPct = total ? Math.round((100 * tool) / total) : 0;
  return { total, tool, manual: total - tool, toolPct, manualPct: 100 - toolPct };
}

function slicePath(cx, cy, r, startFrac, endFrac) {
  if (endFrac - startFrac >= 0.9999) return `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.001} ${cy - r} Z`;
  const a0 = 2 * Math.PI * startFrac - Math.PI / 2;
  const a1 = 2 * Math.PI * endFrac - Math.PI / 2;
  const x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0);
  const x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
  const large = endFrac - startFrac > 0.5 ? 1 : 0;
  return `M ${cx} ${cy} L ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z`;
}

function toolPie(cap) {
  const parts = [
    { label: 'Done by tools', value: cap.tool, pct: cap.toolPct, color: '#1f4f8a', note: 'Criteria this tool can test automatically (axe-core, PDF and Office checks). Results still need a person to confirm.' },
    { label: 'Manual effort', value: cap.manual, pct: cap.manualPct, color: '#b4501a', note: 'Criteria no tool here can test. A person must test them with a keyboard, screen reader, zoom or by reading the content.' },
  ];
  let start = 0;
  const paths = parts.map((p) => {
    const frac = cap.total ? p.value / cap.total : 0;
    const d = slicePath(110, 110, 100, start, start + frac);
    start += frac;
    return `<path d="${d}" fill="${p.color}"><title>${esc(p.label)}: ${p.pct}%</title></path>`;
  }).join('');
  const rows = parts.map((p) => `<tr><td><span class="swatch" style="background:${p.color}"></span>${esc(p.label)}</td><td>${p.value} of ${cap.total} criteria</td><td><strong>${p.pct}%</strong></td><td class="small">${esc(p.note)}</td></tr>`).join('');
  return `<figure class="pie" aria-labelledby="pie-cap">
  <svg viewBox="0 0 220 220" width="220" height="220" role="img" aria-labelledby="pie-title pie-desc">
    <title id="pie-title">How the audit was done: ${cap.toolPct}% tools, ${cap.manualPct}% manual effort</title>
    <desc id="pie-desc">Tools can test ${cap.tool} of ${cap.total} WCAG 2.1 A and AA criteria (${cap.toolPct}%). The other ${cap.manual} (${cap.manualPct}%) need manual testing.</desc>
    ${paths}
  </svg>
  <figcaption id="pie-cap">Share of WCAG 2.1 A and AA criteria covered by tools and by manual effort, for this tool's current capacity. Every criterion still needs a person to verify the result before the audit can be called complete.</figcaption>
  <table class="pie-table"><thead><tr><th scope="col">Share</th><th scope="col">Criteria</th><th scope="col">Percent</th><th scope="col">What it means</th></tr></thead><tbody>${rows}</tbody></table>
</figure>`;
}
module.exports = { toolCapacity, toolPie };
