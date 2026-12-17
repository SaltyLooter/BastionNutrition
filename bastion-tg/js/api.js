/** BASTION Phase B API client — off until FEATURE_FIRETEAM + API_BASE set. */
(function (global) {
  // Flip when Worker is live. Keep false for Phase A playtest.
  const FEATURE_FIRETEAM = false;
  const API_BASE = ""; // e.g. "https://bastion-api.<subdomain>.workers.dev"

  let sessionToken = null;

  function enabled() {
    return !!(FEATURE_FIRETEAM && API_BASE);
  }

  function headers(jsonBody) {
    const h = {};
    if (jsonBody) h["content-type"] = "application/json";
    if (sessionToken) h.authorization = `Bearer ${sessionToken}`;
    return h;
  }

  async function req(path, opts) {
    if (!enabled()) return { ok: false, skipped: true };
    const res = await fetch(`${API_BASE}${path}`, opts);
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  }

  async function session(initData) {
    const out = await req("/v1/session", {
      method: "POST",
      headers: headers(true),
      body: JSON.stringify({ initData: initData || "" }),
    });
    if (out.ok && out.data?.token) {
      sessionToken = out.data.token;
      try {
        sessionStorage.setItem("bastion_api_token", sessionToken);
      } catch (_) { /* optional */ }
    }
    return out;
  }

  function restoreToken() {
    try {
      sessionToken = sessionStorage.getItem("bastion_api_token") || null;
    } catch (_) {
      sessionToken = null;
    }
  }

  async function getFireteam() {
    return req("/v1/fireteam", { method: "GET", headers: headers() });
  }

  async function createInvite() {
    return req("/v1/fireteam/invite", { method: "POST", headers: headers(true), body: "{}" });
  }

  async function join(tokenOrStartapp) {
    return req("/v1/fireteam/join", {
      method: "POST",
      headers: headers(true),
      body: JSON.stringify({ token: tokenOrStartapp }),
    });
  }

  /** Presence only — never send macros. */
  async function presence({ calendarDay, logged, dayClosed }) {
    const body = { calendarDay };
    if (typeof logged === "boolean") body.logged = logged;
    if (typeof dayClosed === "boolean") body.dayClosed = dayClosed;
    return req("/v1/presence", {
      method: "POST",
      headers: headers(true),
      body: JSON.stringify(body),
    });
  }

  restoreToken();

  global.BastionApi = {
    FEATURE_FIRETEAM,
    enabled,
    session,
    getFireteam,
    createInvite,
    join,
    presence,
  };
})(window);
