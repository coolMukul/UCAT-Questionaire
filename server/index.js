import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { db } from './database.js';

const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });
app.use(cors());
app.use(express.json({ limit: '10mb' }));

const insertQuestion = db.prepare(`
  INSERT INTO questions (
    workbook_id, position, category, type, prompt, context, options, destinations, correct_answer, source
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.get('/api/prompts/question-json', (_req, res) => {
  res.type('text/plain').send(`You are converting a UCAT preparation PDF into a JSON questionnaire.

The PDF may contain instructions, examples, answer explanations, or unrelated workbook text. Extract only actual candidate questions and preserve the wording as closely as possible.

Attach or provide the PDF, then return exactly one valid JSON object with this shape:

{
  "workbookName": "Short workbook title",
  "sourceDescription": "Optional description of the source PDF",
  "questions": [
    {
      "position": 1,
      "category": "Decision Making",
      "type": "radio",
      "prompt": "Question stem",
      "context": "Optional scenario, passage, table, or instructions",
      "options": ["Option A", "Option B", "Option C"],
      "destinations": [],
      "correctAnswer": "Option A",
      "needsReview": false
    },
    {
      "position": 2,
      "category": "Decision Making",
      "type": "matching-copy",
      "prompt": "Match each statement to one of the conclusions.",
      "context": "Optional scenario or instructions",
      "options": ["Statement 1", "Statement 2", "Statement 3"],
      "destinations": ["Conclusion A", "Conclusion B", "Conclusion C"],
      "correctAnswer": {"Conclusion A": "Statement 1"},
      "needsReview": false
    },
    {
      "position": 3,
      "category": "Decision Making",
      "type": "matching-remove",
      "prompt": "Place each option in the correct destination.",
      "context": "Optional scenario or instructions",
      "options": ["Option 1", "Option 2", "Option 3"],
      "destinations": ["Yes", "No"],
      "correctAnswer": {"Yes": "Option 1", "No": "Option 2"},
      "needsReview": false
    }
  ]
}

Rules:
- type must be exactly radio, matching-copy, or matching-remove.
- Use radio for one selectable answer.
- Use matching-copy when an option can be used in more than one destination.
- Use matching-remove when an option can be placed in only one destination.
- Keep option text and prompt text accurate.
- Preserve every source statement and every option exactly as written. Do not merge, paraphrase, shorten, or omit lines.
- Preserve paragraph and line breaks using \n in prompt and context strings.
- For matching questions, options is the draggable source list and destinations is the destination/answer column.
- For a Yes/No matching question, put the five statements in options and ["Yes", "No"] in destinations.
- For conclusion/Yes-No questions, options must be the five conclusion statements, and destinations must be ["Yes", "No"]. The app automatically renders Yes/No as draggable source items and each statement as a destination.
- For conclusion matching questions, options must contain all left-side statements exactly, while destinations must contain "Yes" and "No".
- If a matching question has left-side questions and right-side Yes/No boxes, do not put Yes/No in options.
- Position numbers must start at 1 and increase without gaps.
- Category is a short category such as Verbal Reasoning, Decision Making, Quantitative Reasoning, Situational Judgement, or Abstract Reasoning.
- destinations must be an array for matching questions and an empty array for radio questions.
- correctAnswer may be a string, array, object, or null.
- Set needsReview true if extraction, wording, or answer correctness is uncertain.
- Do not include Markdown fences or commentary outside the JSON object.
- Validate that the final result is parseable JSON.
`);
});

app.get('/api/workbooks', (_req, res) => {
  const workbooks = db.prepare(`
    SELECT w.*, COUNT(q.id) AS question_count
    FROM workbooks w
    LEFT JOIN questions q ON q.workbook_id = w.id
    GROUP BY w.id
    ORDER BY w.created_at DESC
  `).all();
  res.json(workbooks);
});

function validateAndNormalizeQuestions(payload) {
  const questions = Array.isArray(payload) ? payload : payload?.questions;
  if (!Array.isArray(questions) || questions.length === 0) {
    throw new Error('JSON must contain a non-empty questions array.');
  }

  const allowedTypes = new Set(['radio', 'matching-copy', 'matching-remove']);
  for (let index = 0; index < questions.length; index += 1) {
    const question = questions[index];
    if (!question.prompt || !allowedTypes.has(question.type)) {
      throw new Error(`Question ${index + 1} must include prompt and type (radio, matching-copy, or matching-remove).`);
    }
    if (question.type === 'radio' && (!Array.isArray(question.options) || question.options.length < 2)) {
      throw new Error(`Radio question ${index + 1} must include at least two options.`);
    }
    if (question.type !== 'radio' &&
      (!Array.isArray(question.options) || !Array.isArray(question.destinations))) {
      throw new Error(`Matching question ${index + 1} must include options and destinations arrays.`);
    }
  }
  return questions;
}

function insertWorkbook(payload, originalName, workbookName, sourceReference) {
  const questions = validateAndNormalizeQuestions(payload);
  const result = db.prepare(`
    INSERT INTO workbooks (name, original_name, source_reference, extracted_text, parsing_status)
    VALUES (?, ?, ?, ?, 'ready')
  `).run(
    workbookName?.trim() || payload.workbookName || originalName.replace(/\.json$/i, '').replace(/\.pdf$/i, ''),
    originalName,
    sourceReference || originalName,
    payload.sourceDescription || null,
  );

  const workbookId = Number(result.lastInsertRowid);
  const insertMany = db.transaction((items) => {
    for (let index = 0; index < items.length; index += 1) {
      const question = items[index];
      insertQuestion.run(
        workbookId,
        question.position || index + 1,
        question.category || 'Uncategorised',
        question.type,
        question.prompt,
        question.context || null,
        JSON.stringify(question.options || []),
        JSON.stringify(question.destinations || []),
        question.correctAnswer !== undefined ? JSON.stringify(question.correctAnswer) : null,
        'llm-json',
      );
    }
  });
  insertMany(questions);
  return { workbookId, questionCount: questions.length, reviewNeeded: questions.filter((question) => question.needsReview).length };
}

app.post('/api/workbooks/import-json', (req, res) => {
  try {
    const payload = typeof req.body.payload === 'string'
      ? JSON.parse(req.body.payload)
      : req.body.payload;
    const result = insertWorkbook(
      payload,
      req.body.sourceReference || 'Pasted JSON',
      req.body.workbookName,
      req.body.sourceReference,
    );
    res.status(201).json(result);
  } catch (error) {
    res.status(400).json({ error: error.message || 'Unable to import JSON.' });
  }
});

app.post('/api/workbooks/upload', upload.single('questions'), (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'A JSON file is required.' });
    if (!req.file.originalname.toLowerCase().endsWith('.json')) {
      return res.status(400).json({ error: 'Only JSON files are supported.' });
    }

    let payload;
    try {
      payload = JSON.parse(req.file.buffer.toString('utf8'));
    } catch (_error) {
      return res.status(400).json({ error: 'The uploaded file is not valid JSON.' });
    }

    const questions = Array.isArray(payload) ? payload : payload.questions;
    if (!Array.isArray(questions) || questions.length === 0) {
      return res.status(400).json({ error: 'JSON must contain a non-empty questions array.' });
    }

    const allowedTypes = new Set(['radio', 'matching-copy', 'matching-remove']);
    for (let index = 0; index < questions.length; index += 1) {
      const question = questions[index];
      if (!question.prompt || !allowedTypes.has(question.type)) {
        return res.status(400).json({
          error: `Question ${index + 1} must include prompt and type (radio, matching-copy, or matching-remove).`,
        });
      }
      if (question.type === 'radio' && (!Array.isArray(question.options) || question.options.length < 2)) {
        return res.status(400).json({ error: `Radio question ${index + 1} must include at least two options.` });
      }
      if (question.type !== 'radio' &&
        (!Array.isArray(question.options) || !Array.isArray(question.destinations))) {
        return res.status(400).json({ error: `Matching question ${index + 1} must include options and destinations arrays.` });
      }
    }

    const result = db.prepare(`
      INSERT INTO workbooks (name, original_name, extracted_text, parsing_status)
      VALUES (?, ?, ?, 'ready')
    `).run(
      req.body.name?.trim() || payload.workbookName || req.file.originalname.replace(/\.json$/i, ''),
      req.file.originalname,
      payload.sourceDescription || null,
    );

    const workbookId = Number(result.lastInsertRowid);

    const insertMany = db.transaction((items) => {
      for (let index = 0; index < items.length; index += 1) {
        const question = items[index];
        insertQuestion.run(
          workbookId,
          question.position || index + 1,
          question.category || 'Uncategorised',
          question.type,
          question.prompt,
          question.context || null,
          JSON.stringify(question.options || []),
          JSON.stringify(question.destinations || []),
          question.correctAnswer ? JSON.stringify(question.correctAnswer) : null,
          'llm-json',
        );
      }
    });
    insertMany(questions);

    res.status(201).json({
      workbookId,
      questionCount: questions.length,
      reviewNeeded: questions.filter((question) => question.needsReview).length,
    });
  } catch (error) {
    next(error);
  }
});

app.get('/api/workbooks/:id/questions', (req, res) => {
  const workbookId = Number(req.params.id);
  const workbook = db.prepare('SELECT * FROM workbooks WHERE id = ?').get(workbookId);
  if (!workbook) return res.status(404).json({ error: 'Workbook not found.' });

  const questions = db.prepare('SELECT * FROM questions WHERE workbook_id = ? ORDER BY position').all(workbookId)
    .map((question) => ({
      ...question,
      options: JSON.parse(question.options),
      destinations: JSON.parse(question.destinations),
    }));
  res.json({ workbook, questions });
});

app.post('/api/attempts', (req, res) => {
  const workbookId = Number(req.body.workbookId);
  if (!workbookId) return res.status(400).json({ error: 'workbookId is required.' });
  const workbook = db.prepare('SELECT id FROM workbooks WHERE id = ?').get(workbookId);
  if (!workbook) return res.status(404).json({ error: 'Workbook not found.' });

  const startedAt = req.body.startedAt || new Date().toISOString();
  const result = db.prepare(`
    INSERT INTO attempts (workbook_id, candidate_name, started_at)
    VALUES (?, ?, ?)
  `).run(workbookId, req.body.candidateName?.trim() || null, startedAt);
  res.status(201).json({ attemptId: Number(result.lastInsertRowid), startedAt });
});

app.post('/api/attempts/:id/display', (req, res) => {
  const attemptId = Number(req.params.id);
  const questionId = Number(req.body.questionId);
  const displayedAt = req.body.displayedAt || new Date().toISOString();
  if (!attemptId || !questionId) return res.status(400).json({ error: 'attemptId and questionId are required.' });
  db.prepare(`
    INSERT INTO answers (attempt_id, question_id, displayed_at)
    VALUES (?, ?, ?)
    ON CONFLICT(attempt_id, question_id) DO UPDATE SET
      displayed_at = COALESCE(answers.displayed_at, excluded.displayed_at)
  `).run(attemptId, questionId, displayedAt);
  res.json({ ok: true });
});

app.put('/api/attempts/:id/answers/:questionId', (req, res) => {
  const attemptId = Number(req.params.id);
  const questionId = Number(req.params.questionId);
  if (!attemptId || !questionId) return res.status(400).json({ error: 'Invalid attempt or question.' });

  db.prepare(`
    INSERT INTO answers (
      attempt_id, question_id, answer, flagged, incorrect, class_work, answered_at, elapsed_ms, selected_timer_seconds, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(attempt_id, question_id) DO UPDATE SET
      answer = excluded.answer,
      flagged = excluded.flagged,
      incorrect = excluded.incorrect,
      class_work = excluded.class_work,
      answered_at = excluded.answered_at,
      elapsed_ms = excluded.elapsed_ms,
      selected_timer_seconds = COALESCE(excluded.selected_timer_seconds, answers.selected_timer_seconds),
      updated_at = excluded.updated_at
  `).run(
    attemptId,
    questionId,
    JSON.stringify(req.body.answer ?? null),
    req.body.flagged ? 1 : 0,
    req.body.incorrect ? 1 : 0,
    req.body.classWork ? 1 : 0,
    req.body.answeredAt || null,
    Number(req.body.elapsedMs || 0),
    req.body.selectedTimerSeconds ?? null,
    new Date().toISOString(),
  );
  res.json({ ok: true });
});

app.post('/api/attempts/:id/finish', (req, res) => {
  const attemptId = Number(req.params.id);
  const attempt = db.prepare('SELECT * FROM attempts WHERE id = ?').get(attemptId);
  if (!attempt) return res.status(404).json({ error: 'Attempt not found.' });

  const finishedAt = req.body.finishedAt || new Date().toISOString();
  const totalTimeMs = Number(req.body.totalTimeMs || 0);
  db.prepare(`
    UPDATE attempts SET finished_at = ?, total_time_ms = ? WHERE id = ?
  `).run(finishedAt, totalTimeMs, attemptId);

  const summary = db.prepare(`
    SELECT
      COUNT(*) AS total_answers,
      SUM(CASE WHEN answer IS NOT NULL AND answer != 'null' THEN 1 ELSE 0 END) AS answered,
      SUM(flagged) AS flagged,
      SUM(incorrect) AS incorrect,
      COALESCE(SUM(elapsed_ms), 0) AS elapsed_ms
    FROM answers
    WHERE attempt_id = ? AND incorrect = 0 AND class_work = 0
  `).get(attemptId);
  res.json({ ok: true, summary });
});

app.get('/api/dashboard', (_req, res) => {
  const attempts = db.prepare(`
    SELECT
      a.id,
      a.candidate_name,
      a.started_at,
      a.finished_at,
      a.total_time_ms,
      w.name AS workbook_name,
      COUNT(CASE WHEN ans.incorrect = 0 AND ans.class_work = 0 THEN ans.id END) AS answer_rows,
      SUM(CASE WHEN ans.incorrect = 0 AND ans.class_work = 0 AND ans.answer IS NOT NULL AND ans.answer != 'null' THEN 1 ELSE 0 END) AS answered,
      SUM(ans.flagged) AS flagged,
      SUM(CASE WHEN ans.incorrect = 1 THEN 1 ELSE 0 END) AS incorrect,
      SUM(CASE WHEN ans.class_work = 1 THEN 1 ELSE 0 END) AS class_work,
      COALESCE(AVG(CASE WHEN ans.incorrect = 0 AND ans.class_work = 0 THEN ans.elapsed_ms END), 0) AS average_answer_ms
    FROM attempts a
    JOIN workbooks w ON w.id = a.workbook_id
    LEFT JOIN answers ans ON ans.attempt_id = a.id
    GROUP BY a.id
    ORDER BY a.started_at DESC
  `).all();

  const categoryStats = db.prepare(`
    SELECT q.category,
      COUNT(CASE WHEN ans.incorrect = 0 AND ans.class_work = 0 THEN ans.id END) AS answer_rows,
      AVG(CASE WHEN ans.incorrect = 0 AND ans.class_work = 0 THEN ans.elapsed_ms END) AS average_answer_ms,
      SUM(CASE WHEN ans.incorrect = 0 AND ans.class_work = 0 AND ans.answer IS NOT NULL AND ans.answer != 'null' THEN 1 ELSE 0 END) AS answered
    FROM answers ans
    JOIN questions q ON q.id = ans.question_id
    GROUP BY q.category
  `).all();

  const workbookStats = db.prepare(`
    SELECT w.name, COUNT(DISTINCT a.id) AS attempts,
      AVG(a.total_time_ms) AS average_total_ms
    FROM workbooks w
    LEFT JOIN attempts a ON a.workbook_id = w.id
    GROUP BY w.id
  `).all();

  res.json({ attempts, categoryStats, workbookStats });
});

app.get('/api/attempts/:id/report', (req, res) => {
  const attemptId = Number(req.params.id);
  const attempt = db.prepare(`
    SELECT a.*, w.name AS workbook_name
    FROM attempts a JOIN workbooks w ON w.id = a.workbook_id
    WHERE a.id = ?
  `).get(attemptId);
  if (!attempt) return res.status(404).json({ error: 'Attempt not found.' });

  const answers = db.prepare(`
    SELECT q.position, q.category, q.type, q.prompt, ans.answer, ans.flagged, ans.incorrect, ans.class_work,
      ans.displayed_at, ans.answered_at, ans.elapsed_ms, ans.selected_timer_seconds
    FROM answers ans
    JOIN questions q ON q.id = ans.question_id
    WHERE ans.attempt_id = ?
    ORDER BY q.position
  `).all(attemptId).map((answer) => ({
    ...answer,
    answer: answer.answer ? JSON.parse(answer.answer) : null,
  }));

  res.json({ attempt, answers });
});

app.use(express.static(path.resolve(process.cwd(), 'dist')));
app.use((_req, res) => {
  if (fs.existsSync(path.resolve(process.cwd(), 'dist', 'index.html'))) {
    res.sendFile(path.resolve(process.cwd(), 'dist', 'index.html'));
  } else {
    res.status(404).json({ error: 'Frontend build not found. Run npm run build.' });
  }
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: error.message || 'Unexpected server error.' });
});

const port = Number(process.env.PORT || 3050);
app.listen(port, () => console.log(`UCAT app listening at http://localhost:${port}`));
