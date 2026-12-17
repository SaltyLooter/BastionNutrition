# ADR-001: Phase B fireteam backend (Telegram)

**Status:** Accepted direction (implement after Phase A playtest)  
**Date:** 2026-12-16  
**Context:** BASTION Mini App is solo/`localStorage` today. Real fireteam (3–5) needs verified Telegram identity and shared presence — not meal macros.

## Decision

Use a **Cloudflare Worker** + **D1** (or KV) as the thin API, plus the existing Telegram bot:

| Piece | Choice | Why |
| --- | --- | --- |
| Runtime | Cloudflare Worker | Free tier, HTTPS at edge, fits Pages-adjacent deploy |
| Auth | Validate `Telegram.WebApp.initData` HMAC with bot token (server-only) | Standard Mini App pattern; never put bot token in `bastion-tg/` |
| Store | D1 SQLite (or KV for prototypes) | Fireteam rows + invite tokens; small write volume |
| Bot | Same BotFather bot as Mini App | Invites, optional soft reminders; not a second product |

**Not chosen now:** heavy Node/Express on a VPS, Supabase-as-primary (ok later if we outgrow D1), Firebase.

## Data (minimum)

- `users(tg_id, display_name, last_seen_day)`
- `fireteams(id, created_at)`
- `memberships(fireteam_id, tg_id, role)` — cap **5**
- `invites(token, fireteam_id, expires_at)`
- Presence fields: `logged_today` / `day_closed` as **booleans** only — never kcal/БЖУ/weight

## API sketch

- `POST /v1/session` — body `initData` → session cookie/JWT
- `POST /v1/fireteam/invite` → token for `t.me/<bot>?startapp=ft_<token>`
- `POST /v1/fireteam/join`
- `GET /v1/fireteam` — members + presence flags
- `POST /v1/presence` — `{ logged: true }` / `{ dayClosed: true }` for local calendar day

## Non-goals (Phase B)

- Caravans, Integrity gates, clan 20–30, wonders, person leaderboards
- Syncing full meal logs to server (OQ-10: food stays client-first)

## Consequences

- Phase A (client share) ships without this Worker.
- Bot token stays in Worker secrets (`BOT_TOKEN`); frontend only has bot username for deep links.
- Scaffold lives in `bastion-api/` (Worker + `schema.sql` + routes). Mini App client: `bastion-tg/js/api.js` behind `FEATURE_FIRETEAM` (default off).
