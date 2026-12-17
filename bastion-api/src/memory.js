/** In-memory store for local `MOCK_DB=1` — same ops as D1 helpers, no SQL. */

export function createMemoryStore() {
  const users = new Map(); // tgId -> row
  const fireteams = new Map();
  const memberships = []; // { fireteam_id, tg_id, role, joined_at, created_at }
  const invites = new Map();

  return {
    kind: "memory",

    async upsertUser(user) {
      const name = [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || "Командир";
      const prev = users.get(user.id) || {
        tg_id: user.id,
        logged_today: 0,
        day_closed: 0,
        last_seen_day: null,
      };
      users.set(user.id, {
        ...prev,
        display_name: name,
        username: user.username || "",
      });
    },

    async getMembership(tgId) {
      const m = memberships.find((x) => x.tg_id === tgId);
      if (!m) return null;
      const f = fireteams.get(m.fireteam_id);
      return {
        fireteam_id: m.fireteam_id,
        role: m.role,
        created_at: f?.created_at || m.joined_at,
      };
    },

    async listMembers(fireteamId) {
      return memberships
        .filter((m) => m.fireteam_id === fireteamId)
        .sort((a, b) => String(a.joined_at).localeCompare(String(b.joined_at)))
        .map((m) => {
          const u = users.get(m.tg_id) || {};
          return {
            tgId: m.tg_id,
            displayName: u.display_name || "Командир",
            username: u.username || "",
            lastSeenDay: u.last_seen_day,
            loggedToday: !!u.logged_today,
            dayClosed: !!u.day_closed,
            role: m.role,
          };
        });
    },

    async createFireteam(teamId, ownerId) {
      const created_at = new Date().toISOString();
      fireteams.set(teamId, { id: teamId, created_at, created_by: ownerId });
      memberships.push({
        fireteam_id: teamId,
        tg_id: ownerId,
        role: "owner",
        joined_at: created_at,
      });
    },

    async countMembers(fireteamId) {
      return memberships.filter((m) => m.fireteam_id === fireteamId).length;
    },

    async createInvite(token, fireteamId, createdBy, expiresAt) {
      invites.set(token, {
        token,
        fireteam_id: fireteamId,
        created_by: createdBy,
        expires_at: expiresAt,
      });
    },

    async getInvite(token) {
      return invites.get(token) || null;
    },

    async addMember(fireteamId, tgId, role = "member") {
      memberships.push({
        fireteam_id: fireteamId,
        tg_id: tgId,
        role,
        joined_at: new Date().toISOString(),
      });
    },

    async getUser(tgId) {
      return users.get(tgId) || null;
    },

    async updatePresence(tgId, { calendarDay, loggedToday, dayClosed }) {
      const u = users.get(tgId);
      if (!u) return false;
      u.last_seen_day = calendarDay;
      u.logged_today = loggedToday ? 1 : 0;
      u.day_closed = dayClosed ? 1 : 0;
      return true;
    },
  };
}
