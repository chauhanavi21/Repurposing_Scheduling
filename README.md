# Repostr

Paste a transcript or upload captions to create editable drafts for LinkedIn, X, and newsletters.
Each draft links to a source excerpt, updates its character count while you edit,
and can be copied from the studio. The product roadmap and implementation
decisions live in [PLAN.md](PLAN.md) and [DECISIONS.md](DECISIONS.md).

## Requirements

- Node.js 24 LTS (see `.nvmrc`). Node 20.19+ still works for now but is
  end-of-life.
- npm 10+

## Run locally

```bash
npm ci
npm run dev                  # http://localhost:3000
```

The studio starts in local preview mode. **Try sample** loads an example transcript
and one preview per format. A full batch with all three formats produces
four LinkedIn drafts, four X posts, and two newsletter drafts.

**Upload captions** accepts UTF-8 SubRip files (.srt) and WebVTT files (.vtt) up
to 1 MB. Repostr previews the first three cues in the browser and accepts
120–60,000 characters of dialogue for drafting. The source below each generated
draft shows the filename and time range. Choose **Remove** to return to the
pasted transcript.

For Claude generation, copy `.env.example` to `.env.local`, fill in the server-side
`ANTHROPIC_API_KEY`, and restart Repostr. The button changes to **Draft with Claude**.
The default model is Claude Haiku 5.5. Configuration is validated at startup.
[Environment schema](src/env.ts) · [Integration notes](docs/integrations.md)

## Scripts

| Command                | What it does                                     |
| ---------------------- | ------------------------------------------------ |
| `npm run dev`          | Start the dev server                             |
| `npm run build`        | Production build                                 |
| `npm start`            | Serve the production build                       |
| `npm test`             | Run unit tests once (Vitest)                     |
| `npm run test:e2e`     | Exercise the production studio in Chromium       |
| `npm run test:watch`   | Run unit tests in watch mode                     |
| `npm run lint`         | ESLint                                           |
| `npm run format`       | Format everything with Prettier                  |
| `npm run format:check` | Fail if anything is unformatted                  |
| `npm run typecheck`    | TypeScript type check                            |
| `npm run check`        | Lint + format check + typecheck + tests (pre-PR) |

CI runs lint, formatting, type checks, unit tests, a production build, and browser
tests on pushes to `main` and pull requests. To run browser checks locally, run
`npm run build`, `npx playwright install chromium`, then `npm run test:e2e`.
The tests start the production build on a temporary local server with preview mode.
[CI definition](.github/workflows/ci.yml)

## Stack

Next.js App Router, TypeScript, Tailwind, Zod, Claude Messages with structured
outputs, Vitest, and Playwright.
