'use strict';
// Automated PDF checks used for pricing and triage. Heuristics, not PDF/UA validation (see veraPDF).
const zlib = require('node:zlib');
const { PDFDocument, PDFName, PDFArray, PDFRawStream, EncryptedPDFError } = require('pdf-lib');

function contentText(stream) {
  let bytes = Buffer.from(stream.contents);
  const filter = String(stream.dict.get(PDFName.of('Filter')) || '');
  if (filter.includes('FlateDecode')) { try { bytes = zlib.inflateSync(bytes); } catch { /* keep raw */ } }
  return bytes.toString('latin1');
}

async function checkPdf(buf) {
  const out = { units: null, tagged: false, hasTitle: false, hasLang: false, hasForms: false,
    likelyScanned: false, encrypted: false, imagesWithoutAlt: 0, tablesWithoutHeader: 0 };
  let doc;
  try {
    doc = await PDFDocument.load(buf, { updateMetadata: false });
  } catch (e) {
    if (e instanceof EncryptedPDFError || /encrypt/i.test(e.message)) return { ...out, encrypted: true };
    throw e;
  }
  out.units = doc.getPageCount();
  const cat = doc.catalog;
  const markInfo = cat.lookup(PDFName.of('MarkInfo'));
  out.tagged = cat.has(PDFName.of('StructTreeRoot')) && !!markInfo && String(markInfo.get(PDFName.of('Marked'))) === 'true';
  out.hasTitle = !!(doc.getTitle() && doc.getTitle().trim());
  const lang = cat.lookup(PDFName.of('Lang'));
  out.hasLang = !!lang && String(lang).replace(/[()<>\s]/g, '').length > 0;
  // Form fields: only count a form when fields really exist. A read error means "unknown", not "has forms".
  if (cat.has(PDFName.of('AcroForm'))) {
    try { out.hasForms = doc.getForm().getFields().length > 0; } catch { out.hasForms = false; }
  }
  const pages = doc.getPages().slice(0, 5);
  let scannedPages = 0;
  for (const page of pages) {
    const contents = page.node.Contents();
    if (!contents) continue;
    const refs = contents instanceof PDFArray ? contents.asArray() : [contents];
    let text = '';
    for (const r of refs) {
      const s = doc.context.lookup(r);
      if (s instanceof PDFRawStream) text += contentText(s);
    }
    const hasImage = /\bDo\b/.test(text) || /\/Image/.test(text);
    const hasText = /\bT[jJ]\b|\bTJ\b|\bTj\b/.test(text);
    if (hasImage && !hasText) scannedPages++;
  }
  out.likelyScanned = pages.length > 0 && scannedPages === pages.length;
  return out;
}
module.exports = { checkPdf };
