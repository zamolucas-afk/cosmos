# Cosmos

Cosmos is an AI-powered voice note taker PWA for the South African market. Record a note in the browser, let Claude polish the transcript and extract a title, summary, action items, decisions and tags, then keep everything searchable in Neon Postgres.

Production: https://cosmosainotetaker.netlify.app

## Stack

- Next.js 16 (App Router, TypeScript, React 19)
- Tailwind CSS v4 (tokens live in `src/app/globals.css`, no `tailwind.config`)
- Neon Postgres with Drizzle ORM
- Auth.js v5 (JWT sessions, Credentials provider)
- Claude (`@anthropic-ai/sdk`) for polishing, insights and Ask Your Notes
- PayFast for ZAR subscriptions
- Resend for the weekly digest email
- Vitest + React Testing Library

## Requirements

- Node.js 22 (see `.nvmrc`)
- npm
- A Neon Postgres database
- An Anthropic API key
- PayFast sandbox or live credentials
- A Resend API key (only needed for the weekly digest)

## Setup

```bash
git clone https://github.com/zamolucas-afk/cosmos.git
cd cosmos
npm install
```

Create `.env.local` in the project root and fill in:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Neon pooled connection string |
| `AUTH_SECRET` | `openssl rand -base64 32` |
| `AUTH_TRUST_HOST` | `true` on Netlify only |
| `ANTHROPIC_API_KEY` | Claude API key |
| `PAYFAST_MERCHANT_ID` | PayFast merchant ID |
| `PAYFAST_MERCHANT_KEY` | PayFast merchant key |
| `PAYFAST_PASSPHRASE` | ITN signature passphrase |
| `PAYFAST_SANDBOX` | `true` locally, `false` in production |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` locally |
| `RESEND_API_KEY` | Weekly digest email |
| `EMAIL_FROM` | Verified digest sender address |
| `CRON_SECRET` | Bearer token for `POST /api/digest` |

Create the schema. `drizzle-kit push` can time out on Windows because the Neon serverless driver uses WebSockets, so prefer one of:

```bash
npm run db:push
```

or run `npm run db:generate` and apply the SQL through the Neon SQL Editor.

Start the app:

```bash
npm run dev
```

Open http://localhost:3000.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Production build |
| `npm start` | Serve the production build |
| `npm test` | Run the Vitest suite once |
| `npm run test:watch` | Run tests in watch mode |
| `npm run lint` | ESLint with the Next.js flat config |
| `npm run db:push` | Push the Drizzle schema to Neon |
| `npm run db:generate` | Generate migration SQL |
| `npm run db:migrate` | Apply generated migrations |

## Testing

```bash
npm test
npx tsc --noEmit
npm run lint
```

The suite covers auth actions, note actions, PayFast signatures and ITN handling, Claude response parsing, the security helpers, schema shape and the note card component.

## Deployment

The app deploys to Netlify from the `master` branch. `netlify.toml` sets Node 22 and the Next.js plugin.

Set every variable from the table above in the Netlify environment, with `PAYFAST_SANDBOX=false` and `AUTH_TRUST_HOST=true`.

Schedule the digest by POSTing to `/api/digest` with `Authorization: Bearer $CRON_SECRET` every Monday at 08:00 Africa/Johannesburg (for example with cron-job.org).

PayFast sends ITNs to `/api/payfast/notify`. For local end-to-end testing, expose the dev server with a tunnel such as ngrok and use the sandbox credentials.

## Behaviour notes

- The Web Speech API is Chrome and Edge only. The recording screen falls back to a text input when speech recognition is unavailable. Waveform visualisation is desktop only because Android Chrome gives exclusive microphone access to `SpeechRecognition`.
- Plan limits are enforced from the database in `saveNote`, never from the JWT.
- Password reset tokens are stored as SHA-256 hashes and expire after one hour.
- The service worker does not cache authenticated pages. Offline navigations fall back to `public/offline.html`.

## Project layout

```
src/app        Routes, layouts and API handlers
src/components UI components
src/hooks      useRecorder (Web Speech API + audio analyser)
src/lib        Auth, DB, Claude, PayFast, email, actions and utilities
public         Manifest, service worker, icons and offline page
```
