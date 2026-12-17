/** BASTION Phase B API client — off until FEATURE_FIRETEAM + API_BASE set.
 *  Preview UI without Worker: `?ft_preview=1` or localStorage bastion_ft_preview=1
 */
(function (global) {
  // Phase B API on Cloudflare Pages+D1 (free). workers.dev SSL was flaky on new account.
  const FEATURE_FIRETEAM = true;
  const API_BASE = "https://bastion-fireteam-api.pages.dev";

  let sessionToken = null;
  let previewState = null;

  function previewOn() {
    try {
      if (global.localStorage?.getItem("bastion_ft_preview") === "1") return true;
    } catch (_) { /* ignore */ }
    try {
      return /(?:\?|&)ft_preview=1(?:&|$)/.test(global.location?.search || "");
    } catch (_) {
      return false;
    }
  }

  function enabled() {
    if (FEATURE_FIRETEAM && API_BASE) return true;
    return previewOn();
  }

  function isPreview() {
    return previewOn() && !(FEATURE_FIRETEAM && API_BASE);
  }

  function todayKey() {
    const d = new Date();
    const m = `${d.getMonth() + 1}`.padStart(2, "0");
    const day = `${d.getDate()}`.padStart(2, "0");
    return `${d.getFullYear()}-${m}-${day}`;
  }

  function ensurePreview() {
    if (previewState) return previewState;
    const me = global.BastionSocial?.readTgUser?.() || { id: 900001, firstName: "Ты" };
    const myId = me.id || 900001;
    previewState = {
      fireteam: { id: "ft_preview", createdAt: new Date().toISOString(), role: "owner" },
      members: [
        {
          tgId: myId,
          displayName: me.firstName || "Ты",
          username: me.username || "",
          lastSeenDay: todayKey(),
          loggedToday: true,
          dayClosed: false,
          role: "owner",
        },
        {
          tgId: 900002,
          displayName: "Искра",
          username: "iskra",
          lastSeenDay: todayKey(),
          loggedToday: true,
          dayClosed: true,
          role: "member",
        },
        {
          tgId: 900003,
          displayName: "Мох",
          username: "moss",
          lastSeenDay: todayKey(),
          loggedToday: false,
          dayClosed: false,
          role: "member",
        },
      ],
    };
    return previewState;
  }

  function headers(jsonBody) {
    const h = {};
    if (jsonBody) h["content-type"] = "application/json";
    if (sessionToken) h.authorization = `Bearer ${sessionToken}`;
    return h;
  }

  async function req(path, opts) {
    if (!FEATURE_FIRETEAM || !API_BASE) return { ok: false, skipped: true };
    const res = await fetch(`${API_BASE}${path}`, opts);
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  }

  async function session(initData) {
    if (isPreview()) {
      sessionToken = "preview";
      return {
        ok: true,
        data: {
          token: "preview",
          user: { tgId: ensurePreview().members[0].tgId, displayName: "Preview" },
          fireteamId: ensurePreview().fireteam.id,
          preview: true,
        },
      };
    }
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
    if (isPreview()) {
      return { ok: true, data: ensurePreview() };
    }
    return req("/v1/fireteam", { method: "GET", headers: headers() });
  }

  async function createInvite() {
    if (isPreview()) {
      return {
        ok: true,
        data: {
          token: "preview_invite",
          startapp: "ft_preview_invite",
          fireteamId: ensurePreview().fireteam.id,
          preview: true,
        },
      };
    }
    return req("/v1/fireteam/invite", { method: "POST", headers: headers(true), body: "{}" });
  }

  async function join(tokenOrStartapp) {
    if (isPreview()) {
      return { ok: true, data: { fireteamId: ensurePreview().fireteam.id, members: ensurePreview().members } };
    }
    return req("/v1/fireteam/join", {
      method: "POST",
      headers: headers(true),
      body: JSON.stringify({ token: tokenOrStartapp }),
    });
  }

  /** Presence only — never send macros. */
  async function presence({ calendarDay, logged, dayClosed }) {
    if (isPreview()) {
      const st = ensurePreview();
      const me = st.members[0];
      if (me) {
        if (calendarDay) me.lastSeenDay = calendarDay;
        if (typeof logged === "boolean") me.loggedToday = logged;
        if (typeof dayClosed === "boolean") me.dayClosed = dayClosed;
      }
      return {
        ok: true,
        data: {
          calendarDay,
          loggedToday: !!me?.loggedToday,
          dayClosed: !!me?.dayClosed,
          preview: true,
        },
      };
    }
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
    isPreview,
    session,
    getFireteam,
    createInvite,
    join,
    presence,
  };
})(window);
