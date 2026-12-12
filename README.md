# UCAT Questionnaire

A local React and Express application for importing UCAT questionnaire JSON, running timed practice attempts, and reviewing a progress dashboard.

## Requirements

- Node.js 20 or newer
- npm

## Automatic setup and start

On Windows, the bootstrap script can install Node.js and Python, refresh `PATH`, install Python PDF libraries, install npm dependencies, build, and start the app:

```powershell
npm run setup:windows
```

If Node.js is already unavailable, run this command once from PowerShell; it uses `winget` to install the Node.js LTS and Python 3.12. Reopen the terminal if Windows reports that Node.js or Python is still not on `PATH`, then rerun `npm run setup:windows`.

From the repository root, run:

```powershell
npm run setup
```

This command installs dependencies, creates a production build, starts the API and Vite development server, and initializes the SQLite database in `data/`.

Open `http://localhost:5173`.

The Express API is available at `http://localhost:3050`.

## Manual commands

```powershell
npm install
npm run dev
```

Use `npm run build` for a production build and `npm start` to serve the built application and API together.

## PDF text extraction

Install the Python PDF dependency and extract a PDF:

```powershell
python -m pip install -r requirements.txt
python scripts/pdf_to_json.py "C:\path\to\workbook.pdf" -o "C:\path\to\workbook.extracted.json"
```

## Repository automation skill

The project-level [UCAT repository setup skill](.github/skills/ucat-repository/SKILL.md) tells GitHub Copilot coding agents how to clone, install, build, start, verify, and extend this repository.
