import { useEffect, useState } from 'react';

function formatDuration(milliseconds) {
  const totalSeconds = Math.max(0, Math.floor((milliseconds || 0) / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export default function Dashboard({ onNewAttempt }) {
  const [data, setData] = useState(null);
  const [sourceReference, setSourceReference] = useState('');
  const [jsonText, setJsonText] = useState('');
  const [workbookName, setWorkbookName] = useState('');
  const [prompt, setPrompt] = useState('');
  const [importError, setImportError] = useState('');
  const [importSuccess, setImportSuccess] = useState('');

  useEffect(() => {
    fetch('/api/dashboard')
      .then((response) => response.json())
      .then(setData);
    fetch('/api/prompts/question-json')
      .then((response) => response.text())
      .then(setPrompt);
  }, []);

  async function importJson(event) {
    event.preventDefault();
    setImportError('');
    setImportSuccess('');
    if (!jsonText.trim()) {
      setImportError('Paste the JSON returned by the external LLM.');
      return;
    }
    try {
      const payload = JSON.parse(jsonText);
      const response = await fetch('/api/workbooks/import-json', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payload,
          workbookName,
          sourceReference: sourceReference.trim() || 'Pasted JSON',
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Import failed');
      setImportSuccess(`Imported ${body.questionCount} questions.`);
      setJsonText('');
      const dashboard = await fetch('/api/dashboard').then((result) => result.json());
      setData(dashboard);
    } catch (error) {
      setImportError(error.message);
    }
  }

  if (!data) return <main className="dashboard"><p>Loading dashboard...</p></main>;

  return (
    <main className="dashboard">
      <header className="dashboard-header">
        <div>
          <p className="eyebrow">Performance</p>
          <h1>Progress dashboard</h1>
        </div>
        <button className="primary-button" type="button" onClick={onNewAttempt}>New attempt</button>
      </header>

      <section className="import-card">
        <div>
          <p className="eyebrow">Workbook import</p>
          <h2>Add questions from LLM output</h2>
        </div>
        <form onSubmit={importJson} className="import-form">
          <label className="field">
            <span>Questionnaire reference</span>
            <input
              value={sourceReference}
              onChange={(event) => setSourceReference(event.target.value)}
              placeholder="e.g. UCAT-ANZM [3.1] Decision Making Introduction Workbook.pdf"
            />
          </label>
          <label className="field">
            <span>Workbook name</span>
            <input value={workbookName} onChange={(event) => setWorkbookName(event.target.value)} placeholder="Optional" />
          </label>
          <label className="field json-field">
            <span>LLM JSON output</span>
            <textarea
              value={jsonText}
              onChange={(event) => setJsonText(event.target.value)}
              placeholder='Paste the JSON object returned by the external LLM'
            />
          </label>
          <div className="prompt-actions">
            <button className="secondary-button" type="button" disabled={!prompt} onClick={async () => navigator.clipboard.writeText(prompt)}>
              Copy LLM prompt
            </button>
            <button
              className="secondary-button"
              type="button"
              disabled={!prompt}
              onClick={() => {
                const url = URL.createObjectURL(new Blob([prompt], { type: 'text/plain;charset=utf-8' }));
                const link = document.createElement('a');
                link.href = url;
                link.download = 'UCAT-question-extraction-prompt.txt';
                link.click();
                URL.revokeObjectURL(url);
              }}
            >
              Download prompt
            </button>
            <button className="primary-button" type="submit">Import workbook</button>
          </div>
          {importError && <p className="error">{importError}</p>}
          {importSuccess && <p className="success">{importSuccess}</p>}
        </form>
      </section>

      <section className="metric-grid">
        <article><span>Attempts</span><strong>{data.attempts.length}</strong></article>
        <article><span>Workbooks</span><strong>{data.workbookStats.length}</strong></article>
        <article>
          <span>Average attempt time</span>
          <strong>{formatDuration(data.attempts.reduce((sum, item) => sum + (item.total_time_ms || 0), 0) / Math.max(data.attempts.length, 1))}</strong>
        </article>
        <article>
          <span>Excluded from metrics</span>
          <strong>{data.attempts.reduce((sum, item) => sum + (item.incorrect || 0) + (item.class_work || 0), 0)}</strong>
        </article>
      </section>

      <div className="dashboard-columns">
        <section className="table-card">
          <h2>Recent attempts</h2>
          {data.attempts.length === 0 ? <p className="muted">No completed attempts yet.</p> :
            <table>
              <thead><tr><th>Candidate</th><th>Workbook</th><th>Answered</th><th>Time</th><th>Status</th></tr></thead>
              <tbody>
                {data.attempts.map((attempt) => (
                  <tr key={attempt.id}>
                    <td>{attempt.candidate_name || 'Candidate'}</td>
                    <td>{attempt.workbook_name}</td>
                    <td>{attempt.answered || 0}</td>
                    <td>{formatDuration(attempt.total_time_ms)}</td>
                    <td>{attempt.finished_at ? 'Completed' : 'In progress'}</td>
                  </tr>
                ))}
              </tbody>
            </table>}
        </section>

        <section className="table-card">
          <h2>Category performance</h2>
          {data.categoryStats.length === 0 ? <p className="muted">No category data yet.</p> :
            <table>
              <thead><tr><th>Category</th><th>Answered</th><th>Avg time</th></tr></thead>
              <tbody>
                {data.categoryStats.map((item) => (
                  <tr key={item.category}>
                    <td>{item.category}</td>
                    <td>{item.answered || 0}</td>
                    <td>{formatDuration(item.average_answer_ms)}</td>
                  </tr>
                ))}
              </tbody>
            </table>}
        </section>
      </div>
    </main>
  );
}
