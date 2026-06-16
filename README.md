# Academic Research Assistant — Live Web App

A small frontend + serverless proxy that puts a public web page in front of
your live Dify workflow ("Multi-Agent Academic Research Assistant"). It
shows a live diagram of all 7 nodes — Topic Intake → Project Manager →
Research Analyst → Methodologist → (Stats Reviewer / Data Scientist in
parallel) → Academic Editor → Final Proposal — and lights each one up in
real time as Dify's API streams progress events, then displays the
compiled proposal.

## Why there's a backend at all

Dify's docs are explicit: **the API key must stay server-side.** If it were
embedded in the page's JavaScript, anyone who opens the public site could
read it out of the browser's network tab and run workflows on your account
(and your bill) indefinitely. So this project has exactly one small server
piece — `api/run.js` — whose only job is to hold the key and relay requests.
The browser never sees it.

```
research-assistant-app/
├── index.html       the page
├── styles.css
├── app.js            talks to /api/run, animates the diagram
├── api/
│   └── run.js         serverless proxy — holds DIFY_API_KEY, calls Dify
├── package.json
└── .env.example
```

## 1. Get your Dify API key

In Dify, open this workflow app → **Publish** (or **API Access**) → copy the
**API key** shown there. This key is already scoped to this specific
workflow, so you don't need a workflow ID anywhere in this project.

- Dify Cloud: base URL is `https://api.dify.ai/v1` (already the default).
- Self-hosted Dify: base URL is `https://<your-domain>/v1`.

## 2. Deploy (Vercel, free tier works)

You don't need to know Vercel already — these are all the steps.

1. Put this folder in a new GitHub repo (or skip GitHub and use the Vercel
   CLI directly — see the alternative below).
2. Go to [vercel.com](https://vercel.com) → **Add New Project** → import
   that repo. Framework preset: leave as "Other" — no build command needed.
3. Before the first deploy finishes, open **Settings → Environment
   Variables** on the project and add:
   - `DIFY_API_KEY` = the key you copied in step 1
   - `DIFY_BASE_URL` = `https://api.dify.ai/v1` (or your self-hosted URL)
4. Deploy. Vercel gives you a public URL like
   `https://your-project.vercel.app` — that's the live link to share.

**Alternative, no GitHub needed:**

```bash
npm install -g vercel
cd research-assistant-app
vercel            # follow the prompts, creates a preview deployment
vercel env add DIFY_API_KEY production
vercel env add DIFY_BASE_URL production
vercel --prod     # deploys the public version
```

Other hosts work too (Netlify, Cloudflare Pages, Render) as long as they
support a serverless/edge function alongside static files and let you set
environment variables — the proxy in `api/run.js` only uses the standard
`fetch`/`Response` Web APIs, no Vercel-specific code.

## 3. Try it

Open the deployed URL, type a research topic, click **Run pipeline**. Each
node card turns blue while its agent is working and green when it
finishes; click **View output** on any agent to read what it produced.
When Agent 5 (Academic Editor) finishes, the full compiled proposal appears
below the diagram with copy/download buttons.

## Troubleshooting

- **"Server is missing DIFY_API_KEY"** — the env var isn't set on the
  deployment (or you need to redeploy after adding it; Vercel doesn't
  retroactively inject env vars into an already-built deployment).
- **`provider_quota_exceeded` / `provider_not_initialize`** — your Dify
  workspace's model provider credits/credentials need attention in Dify's
  own Settings → Model Provider, not in this app.
- **Nothing happens after clicking Run** — open the browser console; if you
  see a CORS or 404 on `/api/run`, your host isn't picking up the `api/`
  folder as a function (on Vercel this is automatic for "Other" projects;
  on other hosts check their serverless-function docs).
- **A node never lights up** — Dify's event payload uses the node's
  internal ID (e.g. `1781008457763`), which is hardcoded in `app.js` to
  match your current workflow. If you rename/rebuild nodes in the Dify
  canvas, their IDs can change and `app.js` will need updating to match.
