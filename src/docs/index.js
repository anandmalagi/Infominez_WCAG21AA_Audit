'use strict';
const { PLAN, DOC_ISSUE_TEXT } = require('../config/titleII');
const { fetchDocument } = require('./fetchDoc');
const { checkPdf } = require('./pdfCheck');
const { checkOffice } = require('./officeCheck');

const DOC_KINDS = ['pdf', 'docx', 'pptx', 'xlsx'];

// Map raw checks to a pricing tier and an issue list. Tiers follow the plan's three per-page prices.
function classify(kind, c) {
  const issues = [];
  if (c.encrypted) return { tier: 'blocked', unitPrice: null, issues: ['encrypted'] };
  if (kind === 'pdf') {
    if (c.likelyScanned) issues.push('scanned');
    if (c.hasForms) issues.push('forms');
    if (!c.tagged) issues.push('untagged');
    if (!c.hasTitle) issues.push('no_title');
    if (!c.hasLang) issues.push('no_lang');
    if (c.likelyScanned || c.hasForms) return { tier: 'scanned-or-forms', unitPrice: PLAN.pricing.scannedOrFormsPerPage, issues };
    if (!c.tagged) return { tier: 'untagged', unitPrice: PLAN.pricing.complexPerPage, issues };
    return { tier: 'tagged', unitPrice: PLAN.pricing.standardPerPage, issues };
  }
  if (!c.hasTitle) issues.push('no_title');
  if (c.imagesWithoutAlt > 0) issues.push('images_no_alt');
  if (c.tablesWithoutHeader > 0) issues.push('tables_no_header');
  if (c.tablesWithoutHeader >= 3) return { tier: 'complex', unitPrice: PLAN.pricing.complexPerPage, issues };
  return { tier: 'standard', unitPrice: PLAN.pricing.standardPerPage, issues };
}

// Fetch and check one document. Never throws. Download failures become 'not_checked' with a reason code.
async function checkDocument(doc, { guard, maxBytes, timeoutMs }) {
  let buf;
  try {
    buf = await fetchDocument(doc.url, { guard, maxBytes, timeoutMs });
  } catch (e) {
    const code = e.code || 'network';
    return { tier: 'not_checked', issues: [code], error: e.message, reasonCode: code, unitPrice: null, units: null, estPrice: null };
  }
  let c;
  try {
    c = doc.kind === 'pdf' ? await checkPdf(buf) : checkOffice(buf, doc.kind);
  } catch (e) {
    return { bytes: buf.length, error: `Could not be read as a valid ${doc.kind.toUpperCase()}: ${e.message}`, tier: 'unreadable', issues: ['unreadable'],
      unitPrice: null, units: null, estPrice: null };
  }
  const cls = classify(doc.kind, c);
  const units = c.units == null ? null : Math.min(c.units, PLAN.docPriceLimits.maxUnitsPerDocument);
  const estPrice = cls.unitPrice == null || units == null ? null : Math.round(units * cls.unitPrice * 100) / 100;
  return { bytes: buf.length, c, ...cls, units, unitsAreEstimates: !!c.unitsAreEstimates, estPrice };
}
module.exports = { DOC_KINDS, classify, checkDocument, DOC_ISSUE_TEXT };
