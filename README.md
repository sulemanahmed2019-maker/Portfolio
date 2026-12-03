# Portfolio · Suleman Ahmed Cheema

Personal portfolio of a Software QA Engineer.

**Stack:** plain HTML, CSS and vanilla JavaScript. There's no framework, no build step and no dependencies, so it loads fast and deploys anywhere as static files.

## Structure

```
index.html        Home: hero with an animated test runner, stats, services, CTA
about.html        Summary, QA process, experience timeline, products tested, education
skills.html       Filterable skill groups (manual, automation, API, AI, process, tools)
contact.html      Contact channels (copy to clipboard), validated contact form
404.html          Not-found page
css/styles.css    Design system (tokens, light and dark themes) and all components
js/main.js        Theme toggle, nav, scroll reveals, counters, test runner, filters,
                  form validation and submit, hidden-bug easter egg
vercel.json       Clean URLs (/about instead of /about.html) and cache headers
Suleman_Ahmed_Cheema_CV.pdf   The CV that the download buttons serve
```

## Run locally

Open `index.html` in a browser, or serve the folder so paths behave like production:

```
npx serve .
```

Then open http://localhost:3000.

## Deploy

The repo is connected to Vercel, so pushing to `main` deploys automatically.
For a new Vercel project, import the repo with framework preset **Other**, no build command and output directory `.`. Netlify, GitHub Pages or any static host also works.

## Notes

- The contact form posts to Formspree (`FORM_ENDPOINT` in `js/main.js`).
- To update the CV, use the admin dashboard (below), or replace `Suleman_Ahmed_Cheema_CV.pdf` and keep the same file name.
- Animations respect `prefers-reduced-motion`. The theme follows the OS setting until the visitor toggles it.
- There's one hidden bug on each page. The footer counts how many a visitor has found.

## Admin dashboard (Grout Control 🧱)

An editor for every piece of content on the site. It lives in `admin/` and runs two ways:

- **Local** (`node admin/server.mjs`): saves to the files on your computer, and **Ship it** pushes them.
- **Hosted** (its own Vercel project, e.g. `grout-control.vercel.app`): every save is a commit on `main` through the GitHub API, so the site updates about a minute later. It works from any browser.

The portfolio site itself never serves `admin/`, because the root `.vercelignore` excludes it.

### Run it

Requires Node 18 or newer. There's nothing to install. From the repo root:

```
node admin/server.mjs
```

Then open http://localhost:4747/admin/. On the first run it creates `admin/.env` with a random password and prints it in the terminal. Change `ADMIN_PASSWORD` (and `PORT` if you like) in that file any time. It's git-ignored.

### Use it

1. Pick a page in the sidebar (Alt+1…8) and open a card. Edit text, links, lists and tags. The live preview on the right shows your draft and jumps to whatever you're editing.
   - `**bold**` makes bold text, and `==text==` makes the yellow highlight.
   - Drag the ⠿ grip, or use ↑ ↓, to reorder. ⧉ duplicates an item and 🗑 deletes it (always after a confirm).
   - **Section order** on each page reorders whole sections and renumbers the “01 / …” labels.
   - **Site-wide** edits email, phone, LinkedIn/GitHub and the footer on every page at once. It also has find & replace across all pages.
   - **CV & images** replaces the CV PDF, the link-preview image or the favicons (the file name stays the same).
2. **🧱 Grout bhar do** (Ctrl+S) saves to the HTML files on disk. Nothing is live yet. Undo and redo work across pages (Ctrl+Z / Ctrl+Shift+Z outside a text box).
3. **🚀 Ship it** commits only the changed content files (HTML, CV, images) and pushes `main`. Vercel then deploys in about a minute.

### Host it on Vercel (one-time setup)

1. **GitHub token.** Go to GitHub > Settings > Developer settings > Fine-grained tokens > Generate new token.
   - Repository access: *Only select repositories* > `Portfolio`.
   - Permissions: **Contents: Read and write**, plus **Commit statuses: Read-only** so the Deploys tab can show deploy status.
2. **Vercel project.** Vercel > Add New > Project > import `Portfolio` again.
   - Project name: `grout-control`. This becomes your domain, e.g. https://grout-control.vercel.app.
   - **Root Directory: `admin`**, Framework: *Other*, no build command.
3. **Environment variables** (Production): `ADMIN_PASSWORD`, `SESSION_SECRET`, `GITHUB_TOKEN` and optionally `BANNED_WORDS` (comma-separated). Ready-made values, except the token, are in `admin/.env.hosted` (git-ignored). Then Deploy.

Optional extras: `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_BRANCH`, `SITE_ORIGIN`.

`admin/vercel.json` makes the dashboard project skip deploys unless `admin/` changed, and the root `vercel.json` makes the site skip deploys that only touch `admin/`. To rotate the password, change `ADMIN_PASSWORD` in Vercel and redeploy: every old login stops working.

### How it stays safe

- **Same source as the site.** It edits the HTML files themselves, with no separate database, so the dashboard and the site can't drift apart.
- **No silent rewrites.** Each page is parsed and re-serialised on load, and must come back byte-for-byte identical, or it opens read-only. Only what you change differs on save.
- **No silent overwrites.** If a file changed on disk since the dashboard loaded it (VS Code, `git pull`), Save stops and asks. Pages you haven't edited just reload.
- Every save and upload keeps a copy of the previous file in `admin/.backups/` (the last 60, git-ignored).
- **No project names.** Put one name per line in `admin/banned-words.local.txt` (git-ignored). Save warns you if any of them appear on the site.
- **The login (local).** The server only listens on 127.0.0.1 and accepts only its own Host and Origin. The session cookie is HttpOnly and SameSite=Strict, and repeated wrong passwords trigger a cooldown.
- **The login (hosted).** The password and secrets live only in Vercel environment variables. The cookie is HMAC-signed, HttpOnly, Secure and SameSite=Strict, and expires after 12 hours. Requests from other sites are rejected, and every wrong password waits 1.5 s. The GitHub token can only touch this one repo, and the pages send noindex headers. No credentials are committed.
- **Hosted conflicts.** Saves check each file's git blob SHA. If anything changed on GitHub since you loaded it, or `main` moved during the commit, nothing is written and the dashboard asks what to do.

### Maintain it

- `admin/public/schema.js` maps every editable field to where it lives in the HTML. If you add a new section to a page, add a card there, following the existing ones.
- `admin/public/engine.js` holds the parser, serialiser and list helpers. `admin/server.mjs` is the local backend (files, backups, git). `admin/api/handler.js` is the hosted backend (GitHub API). Both share `admin/lib/shared.mjs` and the same API shape, so the UI is identical.
- If a page shows as read-only after you hand-edit it, the message shows the first difference. That's usually markup the serialiser writes differently, so match the existing style.

### Tests (Playwright)

The `e2e/` folder holds Playwright tests for the dashboard: happy paths and negative cases.

- **`local` project.** Starts the real `admin/server.mjs` against a throwaway copy of this repo with a fake git remote, so saves, uploads and Ship never touch your files or GitHub. It covers:
  - Happy paths: login, editing and saving, undo/redo, lists, chips, section order, site-wide edits, find & replace, uploads, Ship and logout.
  - Negative cases: wrong password and lockout, CSRF and Host checks, expired sessions, validation errors, refused deletes, save conflicts, the project-name guard, fake files, and attempts to read secret files.
- **`hosted` project.** Read-only smoke checks against https://grout-control.vercel.app: the gate, headers, API locked, wrong password and bad origin rejected, no secret files served. It never saves.
  - Optional: add a `GC_HOSTED_PASSWORD` repository secret to also run a read-only logged-in check.

Run them:

```bash
cd e2e
npm ci
npx playwright install chromium
npx playwright test                    # everything
npx playwright test --project=local    # only the sandboxed dashboard tests
npx playwright show-report             # open the last HTML report
```

GitHub Actions runs both projects on every push and pull request (`.github/workflows/admin-e2e.yml`) and uploads the HTML report as an artifact. Changes only under `e2e/` or `.github/` don't trigger a Vercel deploy.
