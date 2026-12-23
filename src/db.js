'use strict';
const Database = require('better-sqlite3');
const fs = require('node:fs');
const path = require('node:path');
const { SC, WCAG21_NEW, principleOf, guidelineOf } = require('./wcag');

function openDb(file = ':memory:') {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8'));
  const ins = db.prepare('INSERT OR IGNORE INTO wcag_criteria (sc_id,name,level,principle,guideline,wcag_version) VALUES (?,?,?,?,?,?)');
  db.transaction(() => {
    for (const s of SC) ins.run(s.id, s.name, s.level, principleOf(s.id), guidelineOf(s.id), WCAG21_NEW.has(s.id) ? '2.1' : '2.0');
    db.prepare("INSERT OR IGNORE INTO organizations (id,name) VALUES (1,'Default organization')").run();
  })();
  return db;
}
module.exports = { openDb };
