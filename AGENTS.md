# Repository Guidelines

## Project Structure & Module Organization

This repository is a static quiz web app with small Node/Vercel API functions.

- Root HTML/CSS/JS files are the browser UI: `index.html`, `app.js`, `styles.css`, `quiz-builder.html`, `quiz-builder.js`, `quiz-builder.css`, `quiz-player.html`, and `quiz-player.js`.
- `api/` contains serverless handlers, including `parse-pdf.js` and `generate-questions.js`; root `package.json` owns dependencies used by Vercel Functions.
- `data/` stores quiz source markdown and generated JSON under `data/generated/`.
- `scripts/` contains utility and verification scripts, including `verify-pdf-parser.js`.
- `admin/` contains the lightweight admin page.
- `pdf-quiz-builder-spec.md` documents the PDF Quiz Builder design.

## Build, Test, and Development Commands

- `node server.js` starts the local static/API server on `http://localhost:3000`.
- `.\start-server.ps1` starts the same server from PowerShell.
- `cd api; npm install` installs API dependencies when `node_modules/` is missing.
- `npm run verify:deploy-readiness` checks Vercel-specific deployment constraints, including invalid `builds` config, dependency placement, upload caps, and response caps.
- `node scripts\verify-pdf-parser.js` runs deterministic PDF parser verification, including mixed image/table PDFs, 50-page parsing, image-only handling, and Vercel-safe upload size rejection.
- `node --check api\parse-pdf.js` checks JavaScript syntax for a changed file. Use the same pattern for other JS files.

There is no central build step or `npm test` script at the repo root.

## Coding Style & Naming Conventions

Use plain JavaScript, HTML, and CSS with two-space indentation. Keep browser code framework-free and avoid adding build tooling unless it is required. Prefer descriptive kebab-case filenames for pages and assets, for example `quiz-builder.html`, and camelCase for JavaScript variables and functions. Keep API handlers CommonJS-style (`module.exports`) to match existing Vercel functions.

## Testing Guidelines

Add focused verification scripts under `scripts/` when behavior spans API handlers or generated fixtures. Name them `verify-*.js`. For PDF changes, always run `node scripts\verify-pdf-parser.js`. For JavaScript edits, run `node --check` on every changed JS file. If UI behavior changes, manually test through `node server.js` and the affected page.

## Commit & Pull Request Guidelines

Git history uses short, direct commit messages such as `back to core` and `Initial commit: AI quiz builder`. Keep commits concise and scoped to one change. Pull requests should include a short summary, changed areas, verification commands run, linked issue if applicable, and screenshots or screen recordings for visible UI changes.

## Security & Configuration Tips

Never commit secrets. `.env.local` and `.env` are ignored and should hold values like `OPENROUTER_API_KEY` and `OPENROUTER_MODEL`. Keep large generated files and `node_modules/` out of commits.
