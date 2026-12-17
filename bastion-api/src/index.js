/**
 * BASTION Phase B API — fireteam presence (no macros).
 * Routes: POST /v1/session | /v1/fireteam/invite | /v1/fireteam/join
 *         GET /v1/fireteam | POST /v1/presence | GET /health
 */
import { validateInitData, mintSession, readSession } from "./auth.js";
import { createD1Store } from "./d1.js";
import { createMemoryStore } from "./memory.js";

const FIRETEAM_CAP = 5;
const INVITE_TTL_HOURS = 72;

// Persist memory across requests in one isolate (wrangler dev / single Worker)
let memorySingleton = null;

function getStore(env) {
  if (env.DB) return createD1Store(env.DB);
  if (env.MOCK_DB === "1" || env.MOCK_DB === true) {
    if (!memorySingleton) memorySingleton = createMemoryStore();
    return memorySingleton;
  }
  return null;
}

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
  if (origin && allowed.some((a) => origin.startsWith(a.replace(/\/$/, "")))) return origin;
  return allowed[0] || "*";
}

function newId(prefix) {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${prefix}_${hex}`;
}

async function requireAuth(req, env) {
  const header = req.headers.get("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const secret = env.SESSION_SECRET || env.BOT_TOKEN || "dev";
  return readSession(token, secret);
}

async function handleSession(req, env, origin, store) {
  const body = await req.json().catch(() => ({}));
  const botToken = env.BOT_TOKEN;
  let user;

  if (env.DEV_FAKE_AUTH === "1" && body.devUser?.id) {
    // Local only — never set DEV_FAKE_AUTH in production
    user = {
      id: Number(body.devUser.id),
      firstName: body.devUser.firstName || "Dev",
      lastName: body.devUser.lastName || "",
      username: body.devUser.username || "dev",
    };
  } else {
    if (!botToken) {
      return json({ error: "server_misconfigured", detail: "BOT_TOKEN missing" }, 503, origin);
    }
    const checked = await validateInitData(body.initData || "", botToken);
    if (!checked.ok) {
      return json({ error: "unauthorized", detail: checked.error }, 401, origin);
    }
    user = checked.user;
  }

  await store.upsertUser(user);
  const secret = env.SESSION_SECRET || env.BOT_TOKEN || "dev";
  const token = await mintSession(user.id, secret);
  const membership = await store.getMembership(user.id);
  return json(
    {
      token,
      user: {
        tgId: user.id,
        displayName: [user.firstName, user.lastName].filter(Boolean).join(" "),
        username: user.username,
      },
      fireteamId: membership?.fireteam_id || null,
      store: store.kind,
    },
    200,
    origin
  );
}

async function handleGetFireteam(req, env, origin, store) {
  const session = await requireAuth(req, env);
  if (!session) return json({ error: "unauthorized" }, 401, origin);

  const membership = await store.getMembership(session.tgId);
  if (!membership) {
    return json({ fireteam: null, members: [] }, 200, origin);
  }
  const members = await store.listMembers(membership.fireteam_id);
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

async function handleInvite(req, env, origin, store) {
  const session = await requireAuth(req, env);
  if (!session) return json({ error: "unauthorized" }, 401, origin);

  let membership = await store.getMembership(session.tgId);
  if (!membership) {
    const teamId = newId("ft");
    await store.createFireteam(teamId, session.tgId);
    membership = { fireteam_id: teamId, role: "owner" };
  }

  const n = await store.countMembers(membership.fireteam_id);
  if (n >= FIRETEAM_CAP) {
    return json({ error: "fireteam_full", cap: FIRETEAM_CAP }, 409, origin);
  }

  const token = newId("inv");
  const expires = new Date(Date.now() + INVITE_TTL_HOURS * 3600 * 1000).toISOString();
  await store.createInvite(token, membership.fireteam_id, session.tgId, expires);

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

async function handleJoin(req, env, origin, store) {
  const session = await requireAuth(req, env);
  if (!session) return json({ error: "unauthorized" }, 401, origin);

  const body = await req.json().catch(() => ({}));
  let raw = String(body.token || body.startapp || "").trim();
  if (raw.startsWith("ft_")) raw = raw.slice(3);
  if (!raw) return json({ error: "missing_token" }, 400, origin);

  const existing = await store.getMembership(session.tgId);
  if (existing) {
    return json({ error: "already_in_fireteam", fireteamId: existing.fireteam_id }, 409, origin);
  }

  const invite = await store.getInvite(raw);
  if (!invite) return json({ error: "invalid_invite" }, 404, origin);
  if (new Date(invite.expires_at).getTime() < Date.now()) {
    return json({ error: "invite_expired" }, 410, origin);
  }

  const n = await store.countMembers(invite.fireteam_id);
  if (n >= FIRETEAM_CAP) {
    return json({ error: "fireteam_full", cap: FIRETEAM_CAP }, 409, origin);
  }

  await store.addMember(invite.fireteam_id, session.tgId, "member");
  const members = await store.listMembers(invite.fireteam_id);
  return json({ fireteamId: invite.fireteam_id, members }, 200, origin);
}

async function handlePresence(req, env, origin, store) {
  const session = await requireAuth(req, env);
  if (!session) return json({ error: "unauthorized" }, 401, origin);

  const body = await req.json().catch(() => ({}));
  const day = String(body.calendarDay || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    return json({ error: "bad_calendar_day" }, 400, origin);
  }

  const row = await store.getUser(session.tgId);
  if (!row) return json({ error: "user_missing" }, 404, origin);

  let loggedToday = !!row.logged_today;
  let dayClosed = !!row.day_closed;
  if (row.last_seen_day !== day) {
    loggedToday = false;
    dayClosed = false;
  }
  if (body.logged === true) loggedToday = true;
  if (body.logged === false) loggedToday = false;
  if (body.dayClosed === true) dayClosed = true;
  if (body.dayClosed === false) dayClosed = false;

  await store.updatePresence(session.tgId, { calendarDay: day, loggedToday, dayClosed });

  return json({ calendarDay: day, loggedToday, dayClosed }, 200, origin);
}

export default {
  async fetch(req, env) {
    const origin = pickOrigin(req, env);
    if (req.method === "OPTIONS") {
      return json({}, 204, origin);
    }

    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const store = getStore(env);

    try {
      if (path === "/health" && req.method === "GET") {
        return json(
          {
            ok: true,
            service: "bastion-api",
            phase: "B",
            store: store?.kind || "none",
          },
          200,
          origin
        );
      }

      if (!store) {
        return json({ error: "db_unavailable", hint: "Bind D1 or set MOCK_DB=1" }, 503, origin);
      }

      if (path === "/v1/session" && req.method === "POST") {
        return await handleSession(req, env, origin, store);
      }
      if (path === "/v1/fireteam" && req.method === "GET") {
        return await handleGetFireteam(req, env, origin, store);
      }
      if (path === "/v1/fireteam/invite" && req.method === "POST") {
        return await handleInvite(req, env, origin, store);
      }
      if (path === "/v1/fireteam/join" && req.method === "POST") {
        return await handleJoin(req, env, origin, store);
      }
      if (path === "/v1/presence" && req.method === "POST") {
        return await handlePresence(req, env, origin, store);
      }
      return json({ error: "not_found" }, 404, origin);
    } catch (err) {
      console.error(err);
      return json({ error: "internal", detail: String(err?.message || err) }, 500, origin);
    }
  },
};
