import { useEffect, useMemo, useRef, useState } from 'react';
import Assessment from './Assessment.jsx';
import Dashboard from './Dashboard.jsx';

const API = '';
const TIMER_OPTIONS = [30, 45, 60, 75, 90, 105, 120];

function formatDuration(milliseconds) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

async function api(path, options) {
  const response = await fetch(`${API}${path}`, options);
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || 'Request failed');
  return body;
}

function MatchingQuestion({ question, answer, onChange, removeFromSource = false }) {
  const matches = answer?.matches || {};
  const sourceOptions = question.options || [];
  const destinations = question.destinations?.length
    ? question.destinations
    : ['Select one'];

  function dragStart(event, option) {
    event.dataTransfer.setData('text/plain', option);
    event.dataTransfer.effectAllowed = 'copy';
  }

  function drop(event, destination) {
    event.preventDefault();
    const option = event.dataTransfer.getData('text/plain');
    if (!option) return;
    onChange({
      matches: { ...matches, [destination]: option },
    });
  }

  const remainingOptions = removeFromSource
    ? sourceOptions.filter((option) => !Object.values(matches).includes(option))
    : sourceOptions;

  return (
    <div className="matching-layout">
      <div>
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
              <div className="destination-box">
                {matches[destination] || 'Drop here'}
              </div>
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

function StartScreen({ onStart, onDashboard }) {
  const [workbooks, setWorkbooks] = useState([]);
  const [selectedWorkbook, setSelectedWorkbook] = useState('');
  const [candidateName, setCandidateName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/api/workbooks')
      .then(setWorkbooks)
      .catch((err) => setError(err.message));
  }, []);

  async function startAttempt() {
    if (!selectedWorkbook) {
      setError('Choose or upload a workbook.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const workbook = await api(`/api/workbooks/${selectedWorkbook}/questions`);
      const attempt = await api('/api/attempts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workbookId: Number(selectedWorkbook),
          candidateName,
          startedAt: new Date().toISOString(),
        }),
      });
      onStart(workbook, attempt);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="start-page">
      <section className="start-card">
        <p className="eyebrow">UCAT practice</p>
        <h1>Preparation workspace</h1>
        <p>Select a workbook and start a timed practice attempt.</p>

        <label className="field">
          <span>Candidate name</span>
          <input value={candidateName} onChange={(event) => setCandidateName(event.target.value)} />
        </label>

        <label className="field">
          <span>Existing workbook</span>
          <select value={selectedWorkbook} onChange={(event) => setSelectedWorkbook(event.target.value)}>
            <option value="">Select workbook</option>
            {workbooks.map((workbook) => (
              <option value={workbook.id} key={workbook.id}>
                {workbook.name} ({workbook.question_count} questions)
              </option>
            ))}
          </select>
        </label>

        {error && <p className="error">{error}</p>}
        <button className="primary-button" type="button" onClick={startAttempt} disabled={loading}>
          Start practice
        </button>
        <button className="text-button" type="button" onClick={onDashboard}>
          View progress dashboard
        </button>
      </section>
    </main>
  );
}

export default function App() {
  const [screen, setScreen] = useState('start');
  const [workbook, setWorkbook] = useState(null);
  const [attempt, setAttempt] = useState(null);

  if (screen === 'assessment') {
    return (
      <Assessment
        workbook={workbook}
        attempt={attempt}
        onFinish={() => setScreen('dashboard')}
      />
    );
  }

  if (screen === 'dashboard') {
    return <Dashboard onNewAttempt={() => setScreen('start')} />;
  }

  return (
    <StartScreen
      onStart={(nextWorkbook, nextAttempt) => {
        setWorkbook(nextWorkbook);
        setAttempt(nextAttempt);
        setScreen('assessment');
      }}
      onDashboard={() => setScreen('dashboard')}
    />
  );
}
