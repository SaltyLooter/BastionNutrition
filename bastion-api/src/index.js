/**
 * BASTION Phase B API — fireteam presence (no macros).
 * Routes: POST /v1/session | /v1/fireteam/invite | /v1/fireteam/join
 *         GET /v1/fireteam | POST /v1/presence | GET /health
 */
import { validateInitData, mintSession, readSession } from "./auth.js";

const FIRETEAM_CAP = 5;
const INVITE_TTL_HOURS = 72;

function json(data, status = 200, origin = "*") {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "access-control-allow-origin": origin,
      "access-control-allow-headers": "content-type, authorization",
      "access-control-allow-methods": "GET,POST,OPTIONS",
    },
  });
}

function pickOrigin(req, env) {
  const allowed = String(env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const origin = req.headers.get("Origin") || "";
  if (!allowed.length) return "*";
  if (allowed.includes(origin)) return origin;
  // GitHub Pages path variants
  if (origin && allowed.some((a) => origin.startsWith(a.replace(/\/$/, "")))) return origin;
  return allowed[0] || "*";
}

function newId(prefix) {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${prefix}_${hex}`;
}

async function upsertUser(db, user) {
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || "Командир";
  await db
    .prepare(
      `INSERT INTO users (tg_id, display_name, username, updated_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(tg_id) DO UPDATE SET
         display_name = excluded.display_name,
         username = excluded.username,
         updated_at = datetime('now')`
    )
    .bind(user.id, name, user.username || "")
    .run();
}

async function getMembership(db, tgId) {
  return db
    .prepare(
      `SELECT m.fireteam_id, m.role, f.created_at
       FROM memberships m
       JOIN fireteams f ON f.id = m.fireteam_id
       WHERE m.tg_id = ?
       LIMIT 1`
    )
    .bind(tgId)
    .first();
}

async function listMembers(db, fireteamId) {
  const { results } = await db
    .prepare(
      `SELECT u.tg_id AS tgId, u.display_name AS displayName, u.username,
              u.last_seen_day AS lastSeenDay,
              u.logged_today AS loggedToday, u.day_closed AS dayClosed,
              m.role
       FROM memberships m
       JOIN users u ON u.tg_id = m.tg_id
       WHERE m.fireteam_id = ?
       ORDER BY m.joined_at ASC`
    )
    .bind(fireteamId)
    .all();
  return (results || []).map((r) => ({
    tgId: r.tgId,
    displayName: r.displayName,
    username: r.username,
    lastSeenDay: r.lastSeenDay,
    loggedToday: !!r.loggedToday,
    dayClosed: !!r.dayClosed,
    role: r.role,
  }));
}

async function requireAuth(req, env) {
  const header = req.headers.get("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const secret = env.SESSION_SECRET || env.BOT_TOKEN || "dev";
  const session = await readSession(token, secret);
  if (!session) return null;
  return session;
}

async function handleSession(req, env, origin) {
  const body = await req.json().catch(() => ({}));
  const botToken = env.BOT_TOKEN;
  if (!botToken) {
    return json({ error: "server_misconfigured", detail: "BOT_TOKEN missing" }, 503, origin);
  }
  const checked = await validateInitData(body.initData || "", botToken);
  if (!checked.ok) {
    return json({ error: "unauthorized", detail: checked.error }, 401, origin);
  }
  if (!env.DB) {
    return json({ error: "db_unavailable" }, 503, origin);
  }
  await upsertUser(env.DB, checked.user);
  const secret = env.SESSION_SECRET || env.BOT_TOKEN;
  const token = await mintSession(checked.user.id, secret);
  const membership = await getMembership(env.DB, checked.user.id);
  return json(
    {
      token,
      user: {
        tgId: checked.user.id,
        displayName: [checked.user.firstName, checked.user.lastName].filter(Boolean).join(" "),
        username: checked.user.username,
      },
      fireteamId: membership?.fireteam_id || null,
    },
    200,
    origin
  );
}

async function handleGetFireteam(req, env, origin) {
  const session = await requireAuth(req, env);
  if (!session) return json({ error: "unauthorized" }, 401, origin);
  if (!env.DB) return json({ error: "db_unavailable" }, 503, origin);

  const membership = await getMembership(env.DB, session.tgId);
  if (!membership) {
    return json({ fireteam: null, members: [] }, 200, origin);
  }
  const members = await listMembers(env.DB, membership.fireteam_id);
  return json(
    {
      fireteam: {
        id: membership.fireteam_id,
        createdAt: membership.created_at,
        role: membership.role,
      },
      members,
    },
    200,
    origin
  );
}

async function handleInvite(req, env, origin) {
  const session = await requireAuth(req, env);
  if (!session) return json({ error: "unauthorized" }, 401, origin);
  if (!env.DB) return json({ error: "db_unavailable" }, 503, origin);

  let membership = await getMembership(env.DB, session.tgId);
  if (!membership) {
    const teamId = newId("ft");
    await env.DB.prepare(`INSERT INTO fireteams (id, created_by) VALUES (?, ?)`)
      .bind(teamId, session.tgId)
      .run();
    await env.DB.prepare(
      `INSERT INTO memberships (fireteam_id, tg_id, role) VALUES (?, ?, 'owner')`
    )
      .bind(teamId, session.tgId)
      .run();
    membership = { fireteam_id: teamId, role: "owner" };
  }

  const count = await env.DB
    .prepare(`SELECT COUNT(*) AS n FROM memberships WHERE fireteam_id = ?`)
    .bind(membership.fireteam_id)
    .first();
  if ((count?.n || 0) >= FIRETEAM_CAP) {
    return json({ error: "fireteam_full", cap: FIRETEAM_CAP }, 409, origin);
  }

  const token = newId("inv");
  const expires = new Date(Date.now() + INVITE_TTL_HOURS * 3600 * 1000).toISOString();
  await env.DB.prepare(
    `INSERT INTO invites (token, fireteam_id, created_by, expires_at) VALUES (?, ?, ?, ?)`
  )
    .bind(token, membership.fireteam_id, session.tgId, expires)
    .run();

  return json(
    {
      token,
      startapp: `ft_${token}`,
      expiresAt: expires,
      fireteamId: membership.fireteam_id,
    },
    200,
    origin
  );
}

async function handleJoin(req, env, origin) {
  const session = await requireAuth(req, env);
  if (!session) return json({ error: "unauthorized" }, 401, origin);
  if (!env.DB) return json({ error: "db_unavailable" }, 503, origin);

  const body = await req.json().catch(() => ({}));
  let raw = String(body.token || body.startapp || "").trim();
  if (raw.startsWith("ft_")) raw = raw.slice(3);
  if (!raw) return json({ error: "missing_token" }, 400, origin);

  const existing = await getMembership(env.DB, session.tgId);
  if (existing) {
    return json({ error: "already_in_fireteam", fireteamId: existing.fireteam_id }, 409, origin);
  }

  const invite = await env.DB
    .prepare(`SELECT token, fireteam_id, expires_at FROM invites WHERE token = ?`)
    .bind(raw)
    .first();
  if (!invite) return json({ error: "invalid_invite" }, 404, origin);
  if (new Date(invite.expires_at).getTime() < Date.now()) {
    return json({ error: "invite_expired" }, 410, origin);
  }

  const count = await env.DB
    .prepare(`SELECT COUNT(*) AS n FROM memberships WHERE fireteam_id = ?`)
    .bind(invite.fireteam_id)
    .first();
  if ((count?.n || 0) >= FIRETEAM_CAP) {
    return json({ error: "fireteam_full", cap: FIRETEAM_CAP }, 409, origin);
  }

  await env.DB.prepare(
    `INSERT INTO memberships (fireteam_id, tg_id, role) VALUES (?, ?, 'member')`
  )
    .bind(invite.fireteam_id, session.tgId)
    .run();

  const members = await listMembers(env.DB, invite.fireteam_id);
  return json({ fireteamId: invite.fireteam_id, members }, 200, origin);
}

async function handlePresence(req, env, origin) {
  const session = await requireAuth(req, env);
  if (!session) return json({ error: "unauthorized" }, 401, origin);
  if (!env.DB) return json({ error: "db_unavailable" }, 503, origin);

  const body = await req.json().catch(() => ({}));
  // Client local calendar day only — never macros
  const day = String(body.calendarDay || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    return json({ error: "bad_calendar_day" }, 400, origin);
  }

  const logged = body.logged === true ? 1 : body.logged === false ? 0 : null;
  const closed = body.dayClosed === true ? 1 : body.dayClosed === false ? 0 : null;

  const row = await env.DB.prepare(`SELECT last_seen_day, logged_today, day_closed FROM users WHERE tg_id = ?`)
    .bind(session.tgId)
    .first();
  if (!row) return json({ error: "user_missing" }, 404, origin);

  let loggedToday = row.logged_today;
  let dayClosed = row.day_closed;
  if (row.last_seen_day !== day) {
    loggedToday = 0;
    dayClosed = 0;
  }
  if (logged !== null) loggedToday = logged;
  if (closed !== null) dayClosed = closed;

  await env.DB.prepare(
    `UPDATE users SET last_seen_day = ?, logged_today = ?, day_closed = ?, updated_at = datetime('now')
     WHERE tg_id = ?`
  )
    .bind(day, loggedToday, dayClosed, session.tgId)
    .run();

  return json(
    {
      calendarDay: day,
      loggedToday: !!loggedToday,
      dayClosed: !!dayClosed,
    },
    200,
    origin
  );
}

export default {
  async fetch(req, env) {
    const origin = pickOrigin(req, env);
    if (req.method === "OPTIONS") {
      return json({}, 204, origin);
    }

    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    try {
      if (path === "/health" && req.method === "GET") {
        return json({ ok: true, service: "bastion-api", phase: "B" }, 200, origin);
      }
      if (path === "/v1/session" && req.method === "POST") {
        return await handleSession(req, env, origin);
      }
      if (path === "/v1/fireteam" && req.method === "GET") {
        return await handleGetFireteam(req, env, origin);
      }
      if (path === "/v1/fireteam/invite" && req.method === "POST") {
        return await handleInvite(req, env, origin);
      }
      if (path === "/v1/fireteam/join" && req.method === "POST") {
        return await handleJoin(req, env, origin);
      }
      if (path === "/v1/presence" && req.method === "POST") {
        return await handlePresence(req, env, origin);
      }
      return json({ error: "not_found" }, 404, origin);
    } catch (err) {
      console.error(err);
      return json({ error: "internal", detail: String(err?.message || err) }, 500, origin);
    }
  },
};
