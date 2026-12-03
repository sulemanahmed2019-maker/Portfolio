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
- To update the CV, replace `Suleman_Ahmed_Cheema_CV.pdf` and keep the same file name.
- Animations respect `prefers-reduced-motion`. The theme follows the OS setting until the visitor toggles it.
- There's one hidden bug on each page. The footer counts how many a visitor has found.
