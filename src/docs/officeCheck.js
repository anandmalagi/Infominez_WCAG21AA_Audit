'use strict';
// Automated checks for DOCX, PPTX and XLSX (OOXML zip packages). Heuristics for triage and pricing.
const AdmZip = require('adm-zip');

function checkOffice(buf, kind) {
  const zip = new AdmZip(buf);
  const read = (name) => { const e = zip.getEntry(name); return e ? e.getData().toString('utf8') : null; };
  const core = read('docProps/core.xml') || '';
  const app = read('docProps/app.xml') || '';
  const out = { units: null, unitsAreEstimates: false, tagged: null, hasTitle: /<dc:title>\s*[^<\s][^<]*<\/dc:title>/.test(core),
    hasLang: /<dc:language>\s*[^<\s]/.test(core), hasForms: false, likelyScanned: false, encrypted: false,
    imagesWithoutAlt: 0, tablesWithoutHeader: 0 };

  if (kind === 'docx') {
    const m = /<Pages>(\d+)<\/Pages>/.exec(app); out.units = m ? Number(m[1]) : 1; out.unitsAreEstimates = !m;
    const body = read('word/document.xml') || '';
    for (const tag of body.match(/<wp:docPr\b[^>]*>/g) || []) if (!/descr="[^"]+"/.test(tag)) out.imagesWithoutAlt++;
    const tables = body.split('<w:tbl>').slice(1);
    for (const t of tables) { const firstRow = t.split('</w:tr>')[0]; if (!/<w:tblHeader/.test(firstRow)) out.tablesWithoutHeader++; }
    out.hasLang = out.hasLang || /w:lang w:val="[a-zA-Z]/.test(read('word/styles.xml') || '');
  } else if (kind === 'pptx') {
    const m = /<Slides>(\d+)<\/Slides>/.exec(app); out.units = m ? Number(m[1]) : 1; out.unitsAreEstimates = !m;
    for (const e of zip.getEntries()) {
      if (!/^ppt\/slides\/slide\d+\.xml$/.test(e.entryName)) continue;
      const xml = e.getData().toString('utf8');
      for (const pic of xml.match(/<p:pic>[\s\S]*?<\/p:pic>/g) || []) {
        const cnv = /<p:cNvPr\b[^>]*>/.exec(pic); if (!cnv || !/descr="[^"]+"/.test(cnv[0])) out.imagesWithoutAlt++;
      }
    }
  } else if (kind === 'xlsx') {
    const wb = read('xl/workbook.xml') || '';
    out.units = (wb.match(/<sheet\b/g) || []).length || 1; out.unitsAreEstimates = true;
  } else {
    throw new Error(`Unsupported office kind: ${kind}`);
  }
  return out;
}
module.exports = { checkOffice };
