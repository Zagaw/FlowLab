# FlowLab

Visual business-process design and deterministic scenario simulation. React/JSX, Express, Node 24, MongoDB, JavaScript ESM npm workspaces. The shared `@flowlab/domain` package owns validation, rule evaluation and simulation; the server authorizes execution and persists its complete results.

## Start locally

1. Install Node **24.24.0** (see `.nvmrc`; npm **11.21.3** tested) and MongoDB **8.0**, or Docker Compose.
2. Copy `.env.example` to `.env`. Replace `SESSION_SECRET` with a random secret of at least 32 characters. Generate one with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
3. Start MongoDB: `docker compose up -d mongo`, or start your installed MongoDB listening on `127.0.0.1:27017`. The Compose service uses a persistent named volume.
4. Run `npm ci`, then `npm run db:indexes`, then `npm run dev`.
5. Open **http://localhost:5173** for the public landing page, then register your own private account and instantiate a template. Create a snapshot, choose a scenario, and run it. Signed-in visitors can open their workspace at `/workflows`.

The client uses `/api/v1` through Vite's port-5000 proxy. Vite is deliberately strict on port 5173: stop the occupying process or deliberately change `client/vite.config.js`, `APP_ORIGIN`, and browser/E2E configuration together. Use `localhost` consistently, since Origin and cookies are checked. No database credentials belong in browser configuration.

Optional seed: `npm run seed:demo -- your-existing-account@example.com`. It creates named purchase, repair, and missing-rejection examples only once. It does not create credentials or delete existing workflows. Production seeding requires `ALLOW_PRODUCTION_SEED=yes` explicitly.

Each workflow card offers **Archive/Restore** and **Delete permanently**, including in the Archived view. Permanent deletion asks for confirmation and removes the workflow with all snapshots, scenarios and run history. If cleanup is interrupted, the card offers **Retry deletion** to finish removing it.

The landing page explains visual design, validation, snapshots, scenario simulation, replay, comparison and exports. Its interactive equipment-purchase preview uses reviewed examples from the included domain fixtures. These public illustrations do not create workflows or saved runs; actual execution remains authenticated and server-authorized. Template counts come from the same fixtures used by the workspace.

## Generate from a description

Add your server-only `OPENROUTER_API_KEY` to `.env`, run `npm run db:indexes`, and restart the API. Select **My workflows → Generate from description**. Describe a process in English, Myanmar Unicode or both, answer clarification questions, and review the generated canvas and assumptions. Confirm review to create a normal private workflow, then edit, save, snapshot and simulate it as usual.

Generation uses explicit OpenRouter `:free` models with zero-price routing caps. The default is `nvidia/nemotron-3.5-super-vl:free`; `OPENROUTER_MODEL` and an optional free-only fallback are configurable. Free providers have quotas, variable availability and their own data policies; use sample descriptions without confidential/personal data. Provider errors preserve the description. Manual design and templates continue to work without an AI key. See [AI setup, limits and verification](docs/ai-generation.md).

## Checks

```sh
npm ci
npm run lint
npm run test:domain
npm run test:client
npm run build
```

For the integration and browser checks, start MongoDB and set **TEST_MONGODB_URI** to a disposable database whose name matches `flowlab*_test` (for example `mongodb://127.0.0.1:27017/flowlab_test`). Integration cleanup drops that database; it refuses an ordinary development or production database. Do not run integration tests and E2E against the same database concurrently.

```powershell
$env:TEST_MONGODB_URI='mongodb://127.0.0.1:27017/flowlab_test'
npm run test:server
npx playwright install chromium
npm run test:e2e
```

On POSIX shells use `export TEST_MONGODB_URI=...`. Browser tests start the API on 5000 and Vite on 5173, and refuse to reuse an existing process. CI provisions a real MongoDB and executes all required checks. No integration suite silently skips because the database is absent.

## Production

`npm run build` then `npm start` serves the SPA and `/api/v1` from Express on one origin. Configure the required MongoDB URI, real session secret, HTTPS `APP_ORIGIN`, and actual proxy hop count. Create indexes as an explicit release step. See [deployment](docs/deployment.md), [API](docs/api.md), [engine semantics](docs/engine-semantics.md), [toolchain](docs/toolchain.md), [demo](docs/demo-script.md), and [implementation status](docs/implementation-status.md).

This release simulates supplied business outcomes. Processing time is a sum of configured task minutes, including attempted visits; it does not model queues or predict turnaround time. AI draft generation was authorized separately on 2026-12-15; other optional roadmap features remain future work.
