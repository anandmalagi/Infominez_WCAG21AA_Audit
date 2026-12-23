'use strict';
// One-line checks for the human auditor. Shown in the audit status report.
module.exports = {
  document: {
    untagged: 'Open in Acrobat and check the reading order, heading structure, and table headers match the layout.',
    no_title: 'Confirm the document title in File > Properties, and that it describes the content.',
    no_lang: 'Confirm the document language is set and matches the text.',
    scanned: 'Check the OCR text matches the page image, including numbers and names.',
    forms: 'Tab through every field: each needs a label, a logical order, and an accessible name.',
    images_no_alt: 'Check each image description says what the image shows, and decorative images are marked.',
    tables_no_header: 'Check that header rows are marked and each column has a clear name.',
    encrypted: 'Ask the owner for an unprotected copy, then check it using the lines above.',
    unreadable: 'Open the file in its application. If it fails, ask the owner to re-export it.',
    default: 'Open the file and check reading order, alternative text, table headers, and that the text is accurate.',
  },
  page: 'Tab through the page with the keyboard, read it with a screen reader, and zoom to 200% and 400%.',
};
