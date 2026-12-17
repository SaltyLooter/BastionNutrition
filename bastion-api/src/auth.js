/** Telegram Mini App initData validation (HMAC). BOT_TOKEN stays server-side. */

const encoder = new TextEncoder();

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
}

async function hmacHex(keyBytes, message) {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmacBytes(keyBytes, message) {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, typeof message === "string" ? encoder.encode(message) : message);
  return new Uint8Array(sig);
}

/**
 * Validate Telegram.WebApp.initData query string.
 * @returns {{ ok: true, user: object, authDate: number } | { ok: false, error: string }}
 */
export async function validateInitData(initData, botToken, maxAgeSec = 86400) {
  if (!initData || !botToken) {
    return { ok: false, error: "missing_init_data_or_token" };
  }

  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return { ok: false, error: "missing_hash" };
  params.delete("hash");

  const entries = [...params.entries()].sort(([a], [b]) => a.localeCompare(b));
  const dataCheckString = entries.map(([k, v]) => `${k}=${v}`).join("\n");

  const secretKey = await hmacBytes(encoder.encode("WebAppData"), botToken);
  const calculated = await hmacHex(secretKey, dataCheckString);
  if (!timingSafeEqual(calculated, hash)) {
    return { ok: false, error: "bad_hash" };
  }

  const authDate = Number(params.get("auth_date") || 0);
  if (!authDate) return { ok: false, error: "missing_auth_date" };
  const now = Math.floor(Date.now() / 1000);
  if (maxAgeSec > 0 && now - authDate > maxAgeSec) {
    return { ok: false, error: "expired" };
  }

  let user = null;
  const rawUser = params.get("user");
  if (rawUser) {
    try {
      user = JSON.parse(rawUser);
    } catch (_) {
      return { ok: false, error: "bad_user_json" };
    }
  }
  if (!user?.id) return { ok: false, error: "missing_user" };

  return {
    ok: true,
    user: {
      id: user.id,
      firstName: user.first_name || "",
      lastName: user.last_name || "",
      username: user.username || "",
    },
    authDate,
  };
}

/** Lightweight opaque session token (HMAC of tg_id + day). */
export async function mintSession(tgId, secret) {
  const day = new Date().toISOString().slice(0, 10);
  const payload = `${tgId}.${day}`;
  const sig = await hmacHex(encoder.encode(secret || "dev"), payload);
  return `${payload}.${sig}`;
}

export async function readSession(token, secret) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [tgId, day, sig] = parts;
  const payload = `${tgId}.${day}`;
  const expect = await hmacHex(encoder.encode(secret || "dev"), payload);
  if (!timingSafeEqual(expect, sig)) return null;
  const today = new Date().toISOString().slice(0, 10);
  // Allow yesterday token briefly across UTC midnight
  if (day !== today) {
    const y = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    if (day !== y) return null;
  }
  const id = Number(tgId);
  if (!Number.isFinite(id)) return null;
  return { tgId: id, day };
}
