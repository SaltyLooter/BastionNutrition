# bastion-api — Phase B fireteam backend

Cloudflare Worker + D1. Presence only (logged / day closed). **Never** stores КБЖУ / weight.

Spec: [`docs/adr-001-tg-fireteam-backend.md`](../docs/adr-001-tg-fireteam-backend.md)

## Setup

**Live (free):** `https://bastion-fireteam-api.pages.dev` — Pages Advanced Worker + D1 `bastion-fireteam`.

```bash
cd bastion-api
npm install
npx wrangler login
# one-time: create D1 + migrate (already done for production)
# npm run db:create && npm run db:migrate:remote

# Bot token (required for real TG sessions):
npx wrangler pages secret put BOT_TOKEN --project-name=bastion-fireteam-api

# Redeploy API after code changes:
npx esbuild src/index.js --bundle --format=esm --outfile=pages-dist/_worker.js --platform=browser
# use wrangler.pages.toml as config, or set bindings in dashboard
npx wrangler pages deploy pages-dist --project-name=bastion-fireteam-api --commit-dirty=true
```

Local without deploy: Mini App `?ft_preview=1` or `MOCK_DB=1` + `wrangler.pages.toml` / Worker `wrangler.toml`.

## Routes

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | — | liveness |
| POST | `/v1/session` | body `initData` | validate TG → Bearer token |
| GET | `/v1/fireteam` | Bearer | members + presence flags |
| POST | `/v1/fireteam/invite` | Bearer | create team if needed + invite token |
| POST | `/v1/fireteam/join` | Bearer | `{ token }` or `{ startapp: "ft_…" }` |
| POST | `/v1/presence` | Bearer | `{ calendarDay, logged?, dayClosed? }` |

Invite deep link: `t.me/<bot>?startapp=ft_<token>`

## Client

Mini App: `bastion-tg/js/api.js` behind `FEATURE_FIRETEAM` (off until Worker is deployed).
