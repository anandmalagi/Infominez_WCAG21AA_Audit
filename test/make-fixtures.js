// Generates real PDF and DOCX fixtures with known properties. Run: node test/make-fixtures.js
const fs = require('node:fs'); const path = require('node:path');
const { PDFDocument, StandardFonts, PDFName, PDFString } = require('pdf-lib');
const AdmZip = require('adm-zip');
const dir = path.join(__dirname, 'fixtures', 'site', 'files');
fs.mkdirSync(dir, { recursive: true });

const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');

async function make() {
  // 1. Untagged PDF, no title, real text. Should be "tagged: no", "title: no", "lang: no".
  {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const p = doc.addPage([612, 792]);
    p.drawText('Annual report 2026. Budget summary and agenda.', { x: 72, y: 700, size: 14, font });
    fs.writeFileSync(path.join(dir, 'report.pdf'), await doc.save());
  }
  // 2. Tagged PDF with title, language and a fillable form. Should be tagged, titled, has lang, has forms.
  {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    doc.setTitle('Permit application');
    doc.catalog.set(PDFName.of('Lang'), PDFString.of('en-US'));
    doc.catalog.set(PDFName.of('MarkInfo'), doc.context.obj({ Marked: true }));
    doc.catalog.set(PDFName.of('StructTreeRoot'), doc.context.obj({ Type: PDFName.of('StructTreeRoot') }));
    const p = doc.addPage([612, 792]);
    p.drawText('Permit application form', { x: 72, y: 700, size: 14, font });
    const form = doc.getForm();
    form.createTextField('applicant_name').addToPage(p, { x: 72, y: 640, width: 200, height: 20 });
    fs.writeFileSync(path.join(dir, 'permit-form.pdf'), await doc.save());
  }
  // 3. Scanned-style PDF: only an image, no text. Should be "likely scanned".
  {
    const doc = await PDFDocument.create();
    const img = await doc.embedPng(PNG_1PX);
    const p = doc.addPage([612, 792]);
    p.drawImage(img, { x: 72, y: 600, width: 200, height: 200 });
    fs.writeFileSync(path.join(dir, 'scanned-minutes.pdf'), await doc.save());
  }
  // 4. DOCX with: no core title, one image without alt text, one table without header row, 2 pages.
  {
    const zip = new AdmZip();
    zip.addFile('[Content_Types].xml', Buffer.from('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'));
    zip.addFile('docProps/core.xml', Buffer.from('<?xml version="1.0"?><cp:coreProperties xmlns:cp="x" xmlns:dc="http://purl.org/dc/elements/1.1/"/>'));
    zip.addFile('docProps/app.xml', Buffer.from('<?xml version="1.0"?><Properties><Pages>2</Pages></Properties>'));
    zip.addFile('word/document.xml', Buffer.from('<?xml version="1.0"?><w:document xmlns:w="w" xmlns:wp="wp"><w:body>' +
      '<wp:inline><wp:docPr id="1" name="Picture 1"/></wp:inline>' +
      '<w:tbl><w:tr><w:tc><w:p>Item</w:p></w:tc><w:tc><w:p>Cost</w:p></w:tc></w:tr><w:tr><w:tc><w:p>Pens</w:p></w:tc><w:tc><w:p>4</w:p></w:tc></w:tr></w:tbl>' +
      '</w:body></w:document>'));
    fs.writeFileSync(path.join(dir, 'agenda.docx'), zip.toBuffer());
  }
  console.log('fixtures written to', dir);
}
make().catch((e) => { console.error(e); process.exit(1); });
