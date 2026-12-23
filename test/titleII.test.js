'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { deadlineFor, assessmentFeeFor, PLAN } = require('../src/config/titleII');
const { classify } = require('../src/docs');
const { checkPdf } = require('../src/docs/pdfCheck');
const { checkOffice } = require('../src/docs/officeCheck');
const { parseCsv } = require('../src/batch');
const { band } = require('../src/risk');

const F = path.join(__dirname, 'fixtures', 'site', 'files');

test('deadlines follow the plan: 50k threshold, HHS, special districts, states', () => {
  assert.equal(deadlineFor({ entityType: 'city', population: 52000 }).date, 'April 26, 2027');
  assert.equal(deadlineFor({ entityType: 'city', population: 4000 }).date, 'April 26, 2028');
  assert.equal(deadlineFor({ entityType: 'special_district', population: 90000 }).date, 'April 26, 2028');
  assert.equal(deadlineFor({ entityType: 'hhs' }).date, 'May 11, 2027');
  assert.equal(deadlineFor({ entityType: 'state' }).date, 'April 26, 2027');
  assert.equal(deadlineFor({ entityType: 'city' }).date, 'Unknown');
});
test('assessment fee follows the plan: $9,500 county or city, $3,500 otherwise', () => {
  assert.equal(assessmentFeeFor({ entityType: 'county' }), PLAN.pricing.assessmentCityCountyUsd);
  assert.equal(assessmentFeeFor({ entityType: 'school_district' }), PLAN.pricing.assessmentSmallUsd);
  assert.equal(assessmentFeeFor({ entityType: 'city', population: 4000 }), PLAN.pricing.assessmentSmallUsd);
  assert.equal(assessmentFeeFor({ entityType: 'city', population: 52000 }), PLAN.pricing.assessmentCityCountyUsd);
});
test('document tiers match the plan price points', () => {
  assert.equal(classify('pdf', { tagged: true, hasTitle: true, hasLang: true }).unitPrice, 3.5);
  assert.equal(classify('pdf', { tagged: false, hasTitle: true, hasLang: true }).unitPrice, 6.5);
  assert.equal(classify('pdf', { tagged: true, hasForms: true }).unitPrice, 12);
  assert.equal(classify('pdf', { tagged: true, likelyScanned: true }).unitPrice, 12);
  assert.equal(classify('pdf', { encrypted: true }).tier, 'blocked');
});
test('PDF checker detects tagging, title, language, forms, scanned pages on real files', async () => {
  const plain = await checkPdf(fs.readFileSync(path.join(F, 'report.pdf')));
  assert.equal(plain.tagged, false); assert.equal(plain.hasTitle, false); assert.equal(plain.hasLang, false);
  const form = await checkPdf(fs.readFileSync(path.join(F, 'permit-form.pdf')));
  assert.equal(form.tagged, true); assert.equal(form.hasTitle, true); assert.equal(form.hasLang, true); assert.equal(form.hasForms, true);
  const scan = await checkPdf(fs.readFileSync(path.join(F, 'scanned-minutes.pdf')));
  assert.equal(scan.likelyScanned, true);
});
test('Office checker finds images without alt text and tables without header rows', () => {
  const d = checkOffice(fs.readFileSync(path.join(F, 'agenda.docx')), 'docx');
  assert.equal(d.imagesWithoutAlt, 1); assert.equal(d.tablesWithoutHeader, 1);
  assert.equal(d.units, 2); assert.equal(d.hasTitle, false);
});
test('risk bands and CSV parsing (quoted commas, blank lines)', () => {
  assert.equal(band(10), 'Low'); assert.equal(band(30), 'Moderate'); assert.equal(band(60), 'High'); assert.equal(band(80), 'Severe');
  const rows = parseCsv('name,website,population\n"City of Smith, TX",https://smith.example,52000\n\n');
  assert.equal(rows.length, 1); assert.equal(rows[0].name, 'City of Smith, TX'); assert.equal(rows[0].population, '52000');
});

test('every website rule and document issue has a plain-language fix', () => {
  const { WEB_FIXES, DOC_FIXES } = require('../src/fixes');
  for (const rule of ['image-alt', 'label', 'button-name', 'link-name', 'html-has-lang', 'select-name', 'document-title', 'color-contrast']) {
    assert.ok(WEB_FIXES[rule] && WEB_FIXES[rule].fix.length > 20, rule);
  }
  for (const code of ['untagged', 'no_title', 'no_lang', 'scanned', 'forms', 'encrypted', 'images_no_alt', 'tables_no_header', 'unreadable']) {
    assert.ok(DOC_FIXES[code] && DOC_FIXES[code].fix.length > 20, code);
  }
});
