# bastion-api — Phase B fireteam backend

Cloudflare Worker + D1. Presence only (logged / day closed). **Never** stores КБЖУ / weight.

Spec: [`docs/adr-001-tg-fireteam-backend.md`](../docs/adr-001-tg-fireteam-backend.md)

## Setup

```bash
cd bastion-api
npm install
cp .dev.vars.example .dev.vars   # MOCK_DB=1 + DEV_FAKE_AUTH for local
npx wrangler login
npm run db:create                # then paste database_id into wrangler.toml
npm run db:migrate:local
# for remote: wrangler secret put BOT_TOKEN
npm run dev
```

Without Cloudflare login you can still run with **MOCK_DB=1** (in-memory) after `wrangler login` is optional for pure local — if `wrangler dev` needs auth, use preview in Mini App instead (`?ft_preview=1`).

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
