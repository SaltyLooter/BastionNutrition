/** D1-backed store — same interface as memory.js */

export function createD1Store(db) {
  return {
    kind: "d1",

    async upsertUser(user) {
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
    },

    async getMembership(tgId) {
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
    },

    async listMembers(fireteamId) {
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
    },

    async createFireteam(teamId, ownerId) {
      await db.prepare(`INSERT INTO fireteams (id, created_by) VALUES (?, ?)`).bind(teamId, ownerId).run();
      await db
        .prepare(`INSERT INTO memberships (fireteam_id, tg_id, role) VALUES (?, ?, 'owner')`)
        .bind(teamId, ownerId)
        .run();
    },

    async countMembers(fireteamId) {
      const row = await db
        .prepare(`SELECT COUNT(*) AS n FROM memberships WHERE fireteam_id = ?`)
        .bind(fireteamId)
        .first();
      return row?.n || 0;
    },

    async createInvite(token, fireteamId, createdBy, expiresAt) {
      await db
        .prepare(
          `INSERT INTO invites (token, fireteam_id, created_by, expires_at) VALUES (?, ?, ?, ?)`
        )
        .bind(token, fireteamId, createdBy, expiresAt)
        .run();
    },

    async getInvite(token) {
      return db
        .prepare(`SELECT token, fireteam_id, expires_at FROM invites WHERE token = ?`)
        .bind(token)
        .first();
    },

    async addMember(fireteamId, tgId, role = "member") {
      await db
        .prepare(`INSERT INTO memberships (fireteam_id, tg_id, role) VALUES (?, ?, ?)`)
        .bind(fireteamId, tgId, role)
        .run();
    },

    async getUser(tgId) {
      return db
        .prepare(`SELECT last_seen_day, logged_today, day_closed FROM users WHERE tg_id = ?`)
        .bind(tgId)
        .first();
    },

    async updatePresence(tgId, { calendarDay, loggedToday, dayClosed }) {
      await db
        .prepare(
          `UPDATE users SET last_seen_day = ?, logged_today = ?, day_closed = ?, updated_at = datetime('now')
           WHERE tg_id = ?`
        )
        .bind(calendarDay, loggedToday ? 1 : 0, dayClosed ? 1 : 0, tgId)
        .run();
      return true;
    },
  };
}
