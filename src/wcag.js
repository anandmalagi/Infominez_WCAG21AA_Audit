'use strict';
// WCAG 2.1 Level A and AA success criteria (the 50 required by the ADA Title II rule).
const SC = [
  ['1.1.1', 'Non-text Content', 'A'], ['1.2.1', 'Audio-only and Video-only (Prerecorded)', 'A'],
  ['1.2.2', 'Captions (Prerecorded)', 'A'], ['1.2.3', 'Audio Description or Media Alternative (Prerecorded)', 'A'],
  ['1.2.4', 'Captions (Live)', 'AA'], ['1.2.5', 'Audio Description (Prerecorded)', 'AA'],
  ['1.3.1', 'Info and Relationships', 'A'], ['1.3.2', 'Meaningful Sequence', 'A'],
  ['1.3.3', 'Sensory Characteristics', 'A'], ['1.3.4', 'Orientation', 'AA'], ['1.3.5', 'Identify Input Purpose', 'AA'],
  ['1.4.1', 'Use of Color', 'A'], ['1.4.2', 'Audio Control', 'A'], ['1.4.3', 'Contrast (Minimum)', 'AA'],
  ['1.4.4', 'Resize Text', 'AA'], ['1.4.5', 'Images of Text', 'AA'], ['1.4.10', 'Reflow', 'AA'],
  ['1.4.11', 'Non-text Contrast', 'AA'], ['1.4.12', 'Text Spacing', 'AA'], ['1.4.13', 'Content on Hover or Focus', 'AA'],
  ['2.1.1', 'Keyboard', 'A'], ['2.1.2', 'No Keyboard Trap', 'A'], ['2.1.4', 'Character Key Shortcuts', 'A'],
  ['2.2.1', 'Timing Adjustable', 'A'], ['2.2.2', 'Pause, Stop, Hide', 'A'], ['2.3.1', 'Three Flashes or Below Threshold', 'A'],
  ['2.4.1', 'Bypass Blocks', 'A'], ['2.4.2', 'Page Titled', 'A'], ['2.4.3', 'Focus Order', 'A'],
  ['2.4.4', 'Link Purpose (In Context)', 'A'], ['2.4.5', 'Multiple Ways', 'AA'], ['2.4.6', 'Headings and Labels', 'AA'],
  ['2.4.7', 'Focus Visible', 'AA'], ['2.5.1', 'Pointer Gestures', 'A'], ['2.5.2', 'Pointer Cancellation', 'A'],
  ['2.5.3', 'Label in Name', 'A'], ['2.5.4', 'Motion Actuation', 'A'],
  ['3.1.1', 'Language of Page', 'A'], ['3.1.2', 'Language of Parts', 'AA'], ['3.2.1', 'On Focus', 'A'],
  ['3.2.2', 'On Input', 'A'], ['3.2.3', 'Consistent Navigation', 'AA'], ['3.2.4', 'Consistent Identification', 'AA'],
  ['3.3.1', 'Error Identification', 'A'], ['3.3.2', 'Labels or Instructions', 'A'], ['3.3.3', 'Error Suggestion', 'AA'],
  ['3.3.4', 'Error Prevention (Legal, Financial, Data)', 'AA'],
  ['4.1.1', 'Parsing', 'A'], ['4.1.2', 'Name, Role, Value', 'A'], ['4.1.3', 'Status Messages', 'AA'],
].map(([id, name, level]) => ({ id, name, level }));

const SC_IDS = new Set(SC.map((s) => s.id));
const WCAG21_NEW = new Set(['1.3.4', '1.3.5', '1.4.10', '1.4.11', '1.4.12', '1.4.13', '2.1.4', '2.5.1', '2.5.2', '2.5.3', '2.5.4', '4.1.3']);
const PRINCIPLES = { 1: 'Perceivable', 2: 'Operable', 3: 'Understandable', 4: 'Robust' };
const DEFAULT_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const IMPACTS = ['critical', 'serious', 'moderate', 'minor'];

// axe tags such as "wcag143" or "wcag1410" -> "1.4.3" / "1.4.10"
function tagToSc(tag) {
  const m = /^wcag(\d)(\d)(\d{1,2})$/.exec(tag);
  return m ? `${m[1]}.${m[2]}.${m[3]}` : null;
}
function scsForTags(tags) {
  return [...new Set((tags || []).map(tagToSc).filter((id) => id && SC_IDS.has(id)))];
}
const principleOf = (id) => PRINCIPLES[id.split('.')[0]];
const guidelineOf = (id) => id.split('.').slice(0, 2).join('.');

module.exports = { SC, SC_IDS, PRINCIPLES, DEFAULT_TAGS, IMPACTS, WCAG21_NEW, tagToSc, scsForTags, principleOf, guidelineOf };
