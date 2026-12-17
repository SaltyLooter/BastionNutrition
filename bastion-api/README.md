# bastion-api — Phase B fireteam backend

Cloudflare Worker + D1. Presence only (logged / day closed). **Never** stores КБЖУ / weight.

Spec: [`docs/adr-001-tg-fireteam-backend.md`](../docs/adr-001-tg-fireteam-backend.md)

## Setup

```bash
cd bastion-api
npm install
npm run db:create          # copy database_id into wrangler.toml [[d1_databases]]
npm run db:migrate:local
wrangler secret put BOT_TOKEN
# optional: wrangler secret put SESSION_SECRET
npm run dev
```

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
