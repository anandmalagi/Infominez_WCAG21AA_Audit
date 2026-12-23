'use strict';
const UA = 'A11yAuditBot/0.1 (+accessibility audit; contact site owner for opt-out)';

const flatSelector = (t) => (Array.isArray(t) ? t.flat(Infinity).join(' ') : String(t));

// Reduce an axe result set to the small JSON shape the rest of the platform works with.
function shapeAxe(r) {
  const nodes = (x) => x.nodes.slice(0, 200).map((n) => ({
    selector: flatSelector(n.target),
    html: (n.html || '').slice(0, 600),
    summary: n.failureSummary || '',
  }));
  const issue = (x) => ({
    id: x.id, impact: x.impact || 'moderate', help: x.help, description: x.description,
    helpUrl: x.helpUrl, tags: x.tags, nodes: nodes(x),
  });
  return {
    axeVersion: r.testEngine && r.testEngine.version,
    violations: r.violations.map(issue),
    incomplete: r.incomplete.map(issue),
    passes: r.passes.length,
    inapplicable: r.inapplicable.length,
  };
}
module.exports = { UA, shapeAxe };
