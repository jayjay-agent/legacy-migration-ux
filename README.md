# Agent Studio search migration — Variant A prototype

This repository is a static, moderated-research prototype of one Agent Studio search-tool migration journey. It contains only Variant A: a participant can open the fabricated **Shop assistant** agent, review the upgrade, confirm it, and return to the legacy search tool.

The experience is intentionally a simulation. All agent names, IDs, timestamps, indices, copy-adjacent content, and assets are fabricated and public-safe. There is no authentication, Algolia/customer data, backend, API integration, telemetry, analytics, or real migration. Controls outside the research task are disabled or omitted.

## Run locally

Node.js 20 or newer is recommended.

```sh
npm ci
npm run serve
```

Open <http://127.0.0.1:4173>. Set a different port with `PORT=8080 npm run serve` or `npm run serve -- --port 8080`.

## Browser tests

Install Chromium once, then run the Playwright suite:

```sh
npx playwright install chromium
npm test
```

The complete acceptance suite runs at 1024×768, 1280×800, and 1440×900 so interaction and layout behavior are verified together at every target viewport.

To smoke-test a deployed copy without starting the local server:

```sh
BASE_URL=https://your-deployment.example npm test
```

## Start a clean research session

Migration status is stored in `sessionStorage`, so it persists across navigation and refresh in the current tab. Before every participant session, open:

```text
https://your-deployment.example/?reset=1
```

The reset is applied before the first render and returns the participant to the canonical legacy list state. A fresh isolated browser context starts clean, but an opened or duplicated tab may inherit a snapshot of the opener's state. Moderators must still use `?reset=1` before every participant session.

## Vercel deployment

The Git repository and deployment are public. Everything committed here must remain intentionally fabricated, approved for public sharing, and free of internal or customer information.

Deployment uses the repository's existing Vercel Git integration, not a local Vercel CLI workflow. In the Vercel project settings use:

- Framework Preset: **Other**
- Root Directory: repository root
- Build Command: none (leave empty/disabled)
- Output Directory: repository root/default static output
- Install Command: none required for the deployed runtime
- Environment variables: none
- Functions/runtime: none

`vercel.json` serves existing static files normally and rewrites clean `/agents/:path*` application routes to `index.html`. Requests that look like missing assets are not rewritten to the app shell.

## Research limitations

This artifact is for facilitated, moderated sessions. It deliberately has no analytics, response capture, participant identification, unmoderated-study safeguards, or production migration semantics. A researcher must reset the prototype, provide the task, observe the session, and capture notes outside the site. Confirm brand, copy, and asset approval before sharing the public URL.
