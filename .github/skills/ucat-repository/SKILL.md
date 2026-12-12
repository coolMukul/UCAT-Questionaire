---
name: ucat-repository
description: Set up, install, run, verify, and extend the UCAT Questionnaire repository on a developer machine.
---

# UCAT Repository

Use this skill whenever working in the UCAT Questionnaire repository or when a user asks to set up and run it locally.

## Setup and run

On Windows, use the bootstrap first. It installs Node.js and Python with `winget`, refreshes the process and user `PATH`, installs Python PDF libraries, installs npm dependencies, builds, and starts the app:

```powershell
npm run setup:windows
```

If `npm` itself is missing, run the bootstrap script directly with PowerShell:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup.ps1
```

Do not assume the current terminal inherited a newly installed tool. The bootstrap refreshes `PATH` for its process and for the persistent user `PATH`; if Windows still cannot resolve Node.js or Python after installation, tell the user to reopen the terminal and rerun the command.

When dependencies are already available, use the normal setup:

1. Confirm that Node.js 20+ and npm are available:

   ```powershell
   node --version
   npm --version
   ```

2. Change to the repository root, the directory containing `package.json`.

3. Run the repository setup command:

   ```powershell
   npm run setup
   ```

   `npm run setup` installs dependencies, creates `dist/`, and starts both the Express API and Vite client. Keep the process running until setup is complete.

4. Verify the running services:

   - Frontend: `http://localhost:5173`
   - API health: `http://localhost:3050/api/health`

   The API initializes `data/ucat.sqlite` automatically.

## Alternative startup

If dependencies are already installed, use:

```powershell
npm run dev
```

Use `npm run build` before checking production assets.

## Architecture

- `src/` contains the React application.
- `server/index.js` contains Express routes and serves the built frontend.
- `server/database.js` owns SQLite schema initialization and migrations.
- `data/` contains the local SQLite database and is machine-local; do not commit database files.
- `scripts/setup.mjs` provides first-run dependency installation and startup automation.

## Repository conventions

- Do not commit `node_modules/`, `dist/`, `.env` files, or SQLite database files.
- Preserve JSON question fields and allowed types: `radio`, `matching-copy`, and `matching-remove`.
- Keep API routes under `/api`.
- Run `npm run build` after source changes that affect the frontend or integration contract.
- Use `npm run setup` for a complete developer-machine setup and startup.
