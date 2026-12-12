import Database from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';

const dataDir = path.resolve(process.cwd(), 'data');
fs.mkdirSync(dataDir, { recursive: true });

export const db = new Database(path.join(dataDir, 'ucat.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS workbooks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    original_name TEXT NOT NULL,
    source_reference TEXT,
    extracted_text TEXT,
    parsing_status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workbook_id INTEGER NOT NULL,
    position INTEGER NOT NULL,
    category TEXT NOT NULL DEFAULT 'Uncategorised',
    type TEXT NOT NULL,
    prompt TEXT NOT NULL,
    context TEXT,
    options TEXT NOT NULL DEFAULT '[]',
    destinations TEXT NOT NULL DEFAULT '[]',
    correct_answer TEXT,
    source TEXT NOT NULL DEFAULT 'text',
    UNIQUE(workbook_id, position),
    FOREIGN KEY(workbook_id) REFERENCES workbooks(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workbook_id INTEGER NOT NULL,
    candidate_name TEXT,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    total_time_ms INTEGER,
    FOREIGN KEY(workbook_id) REFERENCES workbooks(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS answers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    attempt_id INTEGER NOT NULL,
    question_id INTEGER NOT NULL,
    answer TEXT,
    flagged INTEGER NOT NULL DEFAULT 0,
    displayed_at TEXT,
    answered_at TEXT,
    elapsed_ms INTEGER NOT NULL DEFAULT 0,
    selected_timer_seconds INTEGER,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(attempt_id, question_id),
    FOREIGN KEY(attempt_id) REFERENCES attempts(id) ON DELETE CASCADE,
    FOREIGN KEY(question_id) REFERENCES questions(id) ON DELETE CASCADE
  );
`);

const answerColumns = db.prepare('PRAGMA table_info(answers)').all();
if (!answerColumns.some((column) => column.name === 'incorrect')) {
  db.exec('ALTER TABLE answers ADD COLUMN incorrect INTEGER NOT NULL DEFAULT 0');
}
if (!answerColumns.some((column) => column.name === 'class_work')) {
  db.exec('ALTER TABLE answers ADD COLUMN class_work INTEGER NOT NULL DEFAULT 0');
}

const workbookColumns = db.prepare('PRAGMA table_info(workbooks)').all();
if (!workbookColumns.some((column) => column.name === 'source_reference')) {
  db.exec('ALTER TABLE workbooks ADD COLUMN source_reference TEXT');
}
