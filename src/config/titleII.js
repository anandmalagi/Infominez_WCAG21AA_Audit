'use strict';
// Parameters from "Infominez ADA Title II market entry plan" (Dec 14, 2026).
// These are planning assumptions from the plan, not verified market data. Calibrate in the week-2 pilot.
// Deadlines are as the plan summarises them; confirm against the Federal Register before quoting them to a customer.

const PLAN = {
  vendorName: process.env.A11Y_VENDOR_NAME || 'Infominez',
  pricing: {
    standardPerPage: 3.5,          // text, headings, simple tables
    complexPerPage: 6.5,           // complex tables, charts, multi-column; also untagged PDFs
    scannedOrFormsPerPage: 12,     // fillable forms, scanned files needing OCR
    webHourlyUsd: 40,              // midpoint of the plan's $35–45/hour web fix rate
    assessmentSmallUsd: 3500,      // plan: small entity
    assessmentCityCountyUsd: 9500, // plan: county or city
  },
  // Cost ranges reflect proxy uncertainty. Replace with pilot measurements.
  rangeFactors: { low: 0.8, high: 1.3 },
  // Assumed engineer hours per affected element, by axe rule. Calibrate in the pilot.
  webHoursPerElement: {
    'image-alt': 0.05, 'button-name': 0.05, 'link-name': 0.05, 'select-name': 0.05,
    'label': 0.1, 'html-has-lang': 0.02, 'document-title': 0.1,
  },
  webHoursDefault: 0.25,
  // Weights for the web part of the risk score (per affected element).
  impactWeights: { critical: 3, serious: 2, moderate: 1, minor: 0.5 },
  docPriceLimits: { maxUnitsPerDocument: 2000 },
};

// Deadlines as summarised in the plan (interim final rule, April 2026).
function deadlineFor({ entityType, population }) {
  const t = (entityType || '').toLowerCase();
  if (t === 'hhs') return { date: 'May 11, 2027', basis: 'HHS-funded provider, Section 504 (per plan)' };
  if (t === 'state') return { date: 'April 26, 2027', basis: 'State government (per plan)' };
  if (t === 'special_district') return { date: 'April 26, 2028', basis: 'Special district (per plan)' };
  if (population == null || Number.isNaN(Number(population))) {
    return { date: 'Unknown', basis: 'Population needed: 50,000 is the cut-off for the earlier date' };
  }
  if (Number(population) >= 50000) return { date: 'April 26, 2027', basis: 'Local government with 50,000+ residents (per plan)' };
  return { date: 'April 26, 2028', basis: 'Local government under 50,000 residents (per plan)' };
}

// ASSUMPTION: the plan prices "county or city" at $9,500 and "small entity" at $3,500 but does not define the
// boundary. We treat a city or county with 50,000+ residents (or unknown population) as "county or city", and
// everything smaller as a small entity. Confirm this with the business before quoting.
function assessmentFeeFor({ entityType, population }) {
  const t = (entityType || '').toLowerCase();
  const isCityOrCounty = t === 'city' || t === 'county';
  const big = population == null || Number(population) >= 50000;
  return (isCityOrCounty && big) ? PLAN.pricing.assessmentCityCountyUsd : PLAN.pricing.assessmentSmallUsd;
}

// Plain-language explanations for non-technical readers (executive report).
const PLAIN_RULE = {
  'image-alt': 'Images have no text description, so screen reader users cannot tell what they show.',
  'label': 'Form fields have no label, so users cannot tell what to type.',
  'button-name': 'Buttons have no name, so screen reader users hear only "button".',
  'link-name': 'Links have no text, so users cannot tell where they lead.',
  'select-name': 'Dropdown menus have no label.',
  'html-has-lang': 'Pages do not declare their language, so screen readers may mispronounce them.',
  'document-title': 'Pages have no title, so people cannot identify them in browser tabs.',
  'color-contrast': 'Some text is too faint to read comfortably for many people.',
  'heading-order': 'Headings skip levels, which makes pages hard to scan with a screen reader.',
  'page-has-heading-one': 'Pages have no main heading.',
  'duplicate-id': 'Duplicate page identifiers can break labels and assistive technology.',
  'list': 'Lists are not marked up as real lists.',
  'region': 'Page content is not grouped into landmarks for navigation.',
};

const DOC_ISSUE_TEXT = {
  untagged: 'PDF has no internal structure (untagged), so screen readers read it as one block.',
  no_title: 'Document has no title in its properties.',
  no_lang: 'Document has no language set.',
  scanned: 'PDF appears to be scanned pages with no real text, so it needs OCR and tagging.',
  forms: 'PDF contains fillable form fields that need labels and tagging.',
  encrypted: 'Encrypted file, so it could not be checked. It may also be unreadable to assistive technology.',
  images_no_alt: 'Word or PowerPoint file has images without alternative text.',
  tables_no_header: 'Word tables have no header row marked.',
  unreadable: 'File could not be read as a valid document.',
  too_large: 'File is larger than the check limit, so its contents were not checked.',
  timeout: 'File took too long to download, so it was not checked.',
  http_error: 'File link returns a server error or the file is missing.',
  blocked: 'File address is not allowed for scanning.',
  network: 'Network error while downloading the file, so it was not checked.',
  external: 'File is hosted on another organization\'s website, not the county\'s own site.',
};

module.exports = { PLAN, deadlineFor, assessmentFeeFor, PLAIN_RULE, DOC_ISSUE_TEXT };
