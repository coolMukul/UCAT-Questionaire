import { useEffect, useRef, useState } from 'react';

async function api(path, options) {
  const response = await fetch(path, options);
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || 'Request failed');
  return body;
}

function formatDuration(milliseconds) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function MatchingQuestion({ question, answer, onChange, removeFromSource = false }) {
  const matches = answer?.matches || {};
  let sourceOptions = question.options || [];
  let destinations = question.destinations?.length ? question.destinations : ['Match'];
  let yesNoSource = false;
  const rawDestinationsAreYesNo =
    destinations.length > 0 &&
    destinations.every((destination) => /^yes$/i.test(destination) || /^no$/i.test(destination));

  if (rawDestinationsAreYesNo && sourceOptions.length > destinations.length) {
    yesNoSource = true;
    const statementDestinations = sourceOptions;
    const yesNoOptions = destinations;
    sourceOptions = yesNoOptions;
    destinations = statementDestinations;
  }
  yesNoSource ||= sourceOptions.length > 0 &&
    sourceOptions.every((option) => /^yes$/i.test(option) || /^no$/i.test(option));

  function dragStart(event, option) {
    event.dataTransfer.setData('text/plain', option);
  }

  function drop(event, destination) {
    event.preventDefault();
    const option = event.dataTransfer.getData('text/plain');
    if (!option) return;
    onChange({ matches: { ...matches, [destination]: option } });
  }

  const remainingOptions = removeFromSource && !yesNoSource
    ? sourceOptions.filter((option) => !Object.values(matches).includes(option))
    : sourceOptions;

  return (
    <div className="matching-layout">
      <div>
        <div className="section-label">Destinations</div>
        <div className="destinations">
          {destinations.map((destination) => (
            <div
              className="destination-row"
              key={destination}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => drop(event, destination)}
            >
              <span>{destination}</span>
              <div className="destination-box">{matches[destination] || 'Drop here'}</div>
              {matches[destination] && (
                <button
                  className="clear-choice"
                  type="button"
                  onClick={() => {
                    const next = { ...matches };
                    delete next[destination];
                    onChange({ matches: next });
                  }}
                >
                  Clear
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="options-column">
        <div className="section-label">Options</div>
        <div className="source-box">
          {remainingOptions.map((option) => (
            <div
              className="source-option"
              draggable
              onDragStart={(event) => dragStart(event, option)}
              key={option}
            >
              {option}
            </div>
          ))}
          {remainingOptions.length === 0 && <p className="muted">All options placed</p>}
        </div>
      </div>
    </div>
  );
}

function RadioQuestion({ question, answer, onChange }) {
  const selected = answer?.selected;
  return (
    <div className="radio-options">
      {(question.options || []).map((option) => (
        <label className={`radio-option ${selected === option ? 'selected' : ''}`} key={option}>
          <input
            type="radio"
            name={`question-${question.id}`}
            checked={selected === option}
            onChange={() => onChange({ selected: option })}
          />
          <span>{option}</span>
        </label>
      ))}
      {(!question.options || question.options.length === 0) && (
        <div className="manual-answer">
          <label htmlFor="answer-text">Write or record your answer</label>
          <textarea
            id="answer-text"
            value={selected || ''}
            onChange={(event) => onChange({ selected: event.target.value })}
            placeholder="Enter your answer..."
          />
        </div>
      )}
    </div>
  );
}

export default function Assessment({ workbook, attempt, onFinish }) {
  const questions = workbook.questions;
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [flags, setFlags] = useState({});
  const [incorrect, setIncorrect] = useState({});
  const [classWork, setClassWork] = useState({});
  const [timerRemaining, setTimerRemaining] = useState(null);
  const [selectedTimer, setSelectedTimer] = useState(null);
  const [showReview, setShowReview] = useState(false);
  const startedAtRef = useRef(Date.now());
  const questionDisplayRef = useRef(Date.now());
  const elapsedByQuestion = useRef({});

  const question = questions[index];

  useEffect(() => {
    if (!question) return;
    const displayedAt = new Date().toISOString();
    questionDisplayRef.current = Date.now();
    api(`/api/attempts/${attempt.attemptId}/display`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questionId: question.id, displayedAt }),
    }).catch(() => {});
  }, [index, question, attempt.attemptId]);

  useEffect(() => {
    if (timerRemaining === null) return;
    if (timerRemaining <= 0) return;
    const timeout = window.setTimeout(() => setTimerRemaining((value) => value - 1), 1000);
    return () => window.clearTimeout(timeout);
  }, [timerRemaining]);

  function elapsedForQuestion() {
    return Date.now() - questionDisplayRef.current;
  }

  function saveQuestion(
    nextAnswer = answers[question.id],
    nextFlag = flags[question.id],
    nextIncorrect = incorrect[question.id],
    nextClassWork = classWork[question.id],
  ) {
    const elapsed = elapsedForQuestion();
    elapsedByQuestion.current[question.id] = (elapsedByQuestion.current[question.id] || 0) + elapsed;
    api(`/api/attempts/${attempt.attemptId}/answers/${question.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        answer: nextAnswer,
        flagged: Boolean(nextFlag),
        incorrect: Boolean(nextIncorrect),
        classWork: Boolean(nextClassWork),
        answeredAt: new Date().toISOString(),
        elapsedMs: elapsedByQuestion.current[question.id],
        selectedTimerSeconds: selectedTimer,
      }),
    }).catch(() => {});
  }

  function changeAnswer(answer) {
    setAnswers((current) => ({ ...current, [question.id]: answer }));
  }

  function toggleFlag() {
    const next = !flags[question.id];
    setFlags((current) => ({ ...current, [question.id]: next }));
    saveQuestion(answers[question.id], next, incorrect[question.id], classWork[question.id]);
  }

  function toggleIncorrect() {
    const next = !incorrect[question.id];
    setIncorrect((current) => ({ ...current, [question.id]: next }));
    saveQuestion(answers[question.id], flags[question.id], next, classWork[question.id]);
  }

  function toggleClassWork() {
    const next = !classWork[question.id];
    setClassWork((current) => ({ ...current, [question.id]: next }));
    saveQuestion(answers[question.id], flags[question.id], incorrect[question.id], next);
  }

  function chooseTimer(seconds) {
    setSelectedTimer(seconds);
    setTimerRemaining(seconds);
  }

  function resetQuestionTiming() {
    elapsedByQuestion.current[question.id] = 0;
    questionDisplayRef.current = Date.now();
    if (selectedTimer) {
      setTimerRemaining(selectedTimer);
    }

    api(`/api/attempts/${attempt.attemptId}/answers/${question.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        answer: answers[question.id] ?? null,
        flagged: Boolean(flags[question.id]),
        incorrect: Boolean(incorrect[question.id]),
        classWork: Boolean(classWork[question.id]),
        answeredAt: null,
        elapsedMs: 0,
        selectedTimerSeconds: selectedTimer,
      }),
    }).catch(() => {});
  }

  function navigate(nextIndex) {
    saveQuestion();
    setTimerRemaining(null);
    setSelectedTimer(null);
    setIndex(nextIndex);
  }

  async function finishAttempt() {
    saveQuestion();
    const finishedAt = new Date().toISOString();
    const totalTimeMs = Date.now() - startedAtRef.current;
    try {
      await api(`/api/attempts/${attempt.attemptId}/finish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ finishedAt, totalTimeMs }),
      });
      onFinish(attempt.attemptId);
    } catch (error) {
      alert(error.message);
    }
  }

  function statusFor(questionId) {
    if (classWork[questionId]) return 'class-work';
    if (incorrect[questionId]) return 'incorrect';
    if (flags[questionId]) return 'flagged';
    if (answers[questionId]) return 'answered';
    return 'unanswered';
  }

  if (showReview) {
    return (
      <main className="assessment-page review-page">
        <header className="assessment-header">
          <div>
            <p className="eyebrow">Review</p>
            <h1>{workbook.workbook.name}</h1>
          </div>
          <button className="primary-button" type="button" onClick={finishAttempt}>Finish attempt</button>
        </header>
        <div className="review-grid">
          {questions.map((item, itemIndex) => (
            <button
              type="button"
              className={`review-item ${statusFor(item.id)}`}
              key={item.id}
              onClick={() => {
                setShowReview(false);
                setIndex(itemIndex);
              }}
            >
              <span className="review-number">{itemIndex + 1}</span>
              <span className="status-icon">
                {statusFor(item.id) === 'answered' ? '✓' :
                  statusFor(item.id) === 'class-work' ? 'C' :
                  statusFor(item.id) === 'incorrect' ? '×' :
                  statusFor(item.id) === 'flagged' ? '⚑' : '•'}
              </span>
              <span>{item.category}</span>
            </button>
          ))}
        </div>
        <div className="legend">
          <span><b className="answered-dot">✓</b> Answered</span>
          <span><b className="flagged-dot">⚑</b> Review</span>
          <span><b className="incorrect-dot">×</b> Incorrect</span>
          <span><b className="class-work-dot">C</b> Class work</span>
          <span><b className="unanswered-dot">•</b> Unanswered</span>
        </div>
      </main>
    );
  }

  return (
    <main className="assessment-page">
      <header className="assessment-header">
        <div>
          <p className="eyebrow">Question {index + 1} of {questions.length}</p>
          <h1>{question.category}</h1>
        </div>
        <div className="header-actions">
          <button className={`flag-button ${flags[question.id] ? 'active' : ''}`} type="button" onClick={toggleFlag}>
            <span aria-hidden="true">⚑</span> Review
          </button>
          <button className={`flag-button incorrect-button ${incorrect[question.id] ? 'active' : ''}`} type="button" onClick={toggleIncorrect}>
            <span aria-hidden="true">×</span> Incorrect
          </button>
          <button className={`flag-button class-work-button ${classWork[question.id] ? 'active' : ''}`} type="button" onClick={toggleClassWork}>
            <span aria-hidden="true">C</span> Class work
          </button>
          <button className="flag-button reset-button" type="button" onClick={resetQuestionTiming}>
            <span aria-hidden="true">↺</span> Reset timer
          </button>
        </div>
      </header>

      <div className="assessment-layout">
        <section className="question-panel">
          <div className="question-copy">
            {question.prompt && <p>{question.prompt}</p>}
            {question.context && question.prompt !== question.context && (
              <pre>{question.context}</pre>
            )}
          </div>

          {question.type === 'radio' ? (
            <RadioQuestion question={question} answer={answers[question.id]} onChange={changeAnswer} />
          ) : (
            <MatchingQuestion
              question={question}
              answer={answers[question.id]}
              onChange={changeAnswer}
              removeFromSource={question.type === 'matching-remove'}
            />
          )}

          <div className="navigation">
            <button
              className="secondary-button"
              type="button"
              disabled={index === 0}
              onClick={() => navigate(index - 1)}
            >
              Previous
            </button>
            {index === questions.length - 1 ? (
              <button className="primary-button" type="button" onClick={() => {
                saveQuestion();
                setShowReview(true);
              }}>
                Review
              </button>
            ) : (
              <button className="primary-button" type="button" onClick={() => navigate(index + 1)}>
                Next
              </button>
            )}
          </div>
        </section>

        <aside className="timer-panel">
          {timerRemaining === null ? (
            <>
              <h2>Question timer</h2>
              <div className="timer-options">
                {[30, 45, 60, 75, 90, 105, 120].map((seconds) => (
                  <button type="button" key={seconds} onClick={() => chooseTimer(seconds)}>
                    {seconds < 60 ? `${seconds} sec` :
                      `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="countdown">
              <span>Time left</span>
              <strong>{formatDuration(timerRemaining * 1000)}</strong>
              {timerRemaining === 0 && <button type="button" onClick={() => setTimerRemaining(null)}>Hide timer</button>}
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
