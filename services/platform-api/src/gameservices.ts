import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { Config } from './config.js';

/**
 * Game services that a game's own backend reports to the store, Steam style: achievements and play time.
 *
 * The store never takes these from a player or a game client. The game's backend (Railbound: its Nakama module, which
 * computes unlocks and play time from data the client cannot forge) calls the internal routes with the service key:
 *   PUT  /internal/products/:productId/achievements   registers the game's achievement definitions
 *   POST /internal/achievements/unlock                 one unlock of a store account (checked against the definitions)
 *   POST /internal/playtime                            counted play seconds of a store account (idempotent per report id)
 * The launcher reads them:
 *   GET  /v1/products/:productId/achievements          definitions with the share of owners who unlocked each (public)
 *   GET  /v1/me/achievements?productId=...             the signed-in player's achievements
 *   GET  /v1/me/playtime                               the signed-in player's play time per game (all PCs)
 */

const fail = (reply: FastifyReply, status: number, code: string, message: string) =>
  reply.code(status).send({ error: { code, message } });

const safeEqual = (a: string, b: string) =>
  timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

const ID = /^[a-z0-9][a-z0-9_.-]{0,63}$/;
const productId = z.string().regex(/^[A-Za-z0-9._-]{1,64}$/);

export function createGameServiceTables(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS achievement_defs (
      product_id TEXT NOT NULL REFERENCES products(product_id),
      achievement_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      hidden INTEGER NOT NULL DEFAULT 0,
      sort INTEGER NOT NULL DEFAULT 0,
      icon TEXT NOT NULL DEFAULT '',
      retired INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (product_id, achievement_id)
    );
    CREATE TABLE IF NOT EXISTS user_achievements (
      user_id TEXT NOT NULL REFERENCES accounts(user_id),
      product_id TEXT NOT NULL,
      achievement_id TEXT NOT NULL,
      unlocked_at INTEGER NOT NULL,
      reported_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, product_id, achievement_id)
    );
    CREATE INDEX IF NOT EXISTS user_achievements_def ON user_achievements (product_id, achievement_id);
    CREATE TABLE IF NOT EXISTS playtime (
      user_id TEXT NOT NULL REFERENCES accounts(user_id),
      product_id TEXT NOT NULL,
      total_seconds INTEGER NOT NULL DEFAULT 0,
      last_played_at INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, product_id)
    );
    CREATE TABLE IF NOT EXISTS playtime_reports (
      report_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      seconds INTEGER NOT NULL,
      at INTEGER NOT NULL
    );
  `);
}

interface Deps {
  cfg: Config;
  db: DatabaseSync;
  now: () => number;
  requireUser: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>;
}

type DefRow = { achievement_id: string; name: string; description: string; hidden: number; sort: number; icon: string };

export function registerGameServiceRoutes(app: FastifyInstance, { cfg, db, now, requireUser }: Deps) {
  createGameServiceTables(db);

  async function requireService(req: FastifyRequest, reply: FastifyReply) {
    const header = req.headers.authorization ?? '';
    const key = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!key || !safeEqual(key, cfg.serviceKey)) return fail(reply, 401, 'auth_invalid', 'Service key required.');
  }

  const productExists = (id: string) => !!db.prepare('SELECT 1 FROM products WHERE product_id = ?').get(id);
  const entitled = (userId: string, id: string) =>
    !!db
      .prepare('SELECT 1 FROM entitlements WHERE user_id = ? AND product_id = ? AND revoked_at IS NULL')
      .get(userId, id);
  const activeAccount = (userId: string) =>
    !!db.prepare("SELECT 1 FROM accounts WHERE user_id = ? AND status = 'active'").get(userId);

  const defs = (id: string) =>
    db
      .prepare(
        'SELECT achievement_id, name, description, hidden, sort, icon FROM achievement_defs WHERE product_id = ? AND retired = 0 ORDER BY sort, achievement_id'
      )
      .all(id) as DefRow[];

  // ---------- internal (the game's backend) ----------
  const defsBody = z.object({
    achievements: z
      .array(
        z.object({
          id: z.string().regex(ID),
          name: z.string().min(1).max(64),
          description: z.string().max(200),
          hidden: z.boolean().default(false),
          icon: z.string().max(32).default(''),
        })
      )
      .max(500),
  });

  app.put('/internal/products/:productId/achievements', { preHandler: requireService }, async (req, reply) => {
    const pid = productId.safeParse((req.params as { productId: string }).productId);
    if (!pid.success || !productExists(pid.data)) return fail(reply, 404, 'not_found', 'Product not found.');
    const parsed = defsBody.safeParse(req.body);
    if (!parsed.success) return fail(reply, 400, 'bad_request', parsed.error.issues[0]?.message ?? 'Invalid definitions.');
    const ids = new Set(parsed.data.achievements.map((a) => a.id));
    if (ids.size !== parsed.data.achievements.length) return fail(reply, 400, 'bad_request', 'Achievement ids must be unique.');

    const t = now();
    const upsert = db.prepare(
      `INSERT INTO achievement_defs (product_id, achievement_id, name, description, hidden, sort, icon, retired, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
       ON CONFLICT (product_id, achievement_id) DO UPDATE SET
         name = excluded.name, description = excluded.description, hidden = excluded.hidden, sort = excluded.sort,
         icon = excluded.icon, retired = 0, updated_at = excluded.updated_at`
    );
    db.exec('BEGIN');
    try {
      parsed.data.achievements.forEach((a, i) => upsert.run(pid.data, a.id, a.name, a.description, a.hidden ? 1 : 0, i, a.icon, t));
      // a definition the game no longer sends is retired, never deleted: players keep what they unlocked
      const existing = db.prepare('SELECT achievement_id FROM achievement_defs WHERE product_id = ? AND retired = 0').all(pid.data) as {
        achievement_id: string;
      }[];
      for (const row of existing) {
        if (!ids.has(row.achievement_id)) {
          db.prepare('UPDATE achievement_defs SET retired = 1, updated_at = ? WHERE product_id = ? AND achievement_id = ?').run(
            t,
            pid.data,
            row.achievement_id
          );
        }
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    return { ok: true, count: parsed.data.achievements.length };
  });

  const unlockBody = z.object({
    userId: z.string().min(1).max(64),
    productId,
    achievementId: z.string().regex(ID),
    unlockedAt: z.number().int().positive().optional(),
  });

  app.post('/internal/achievements/unlock', { preHandler: requireService }, async (req, reply) => {
    const parsed = unlockBody.safeParse(req.body);
    if (!parsed.success) return fail(reply, 400, 'bad_request', 'userId, productId and achievementId are required.');
    const { userId, productId: pid, achievementId } = parsed.data;
    const def = db
      .prepare('SELECT retired FROM achievement_defs WHERE product_id = ? AND achievement_id = ?')
      .get(pid, achievementId) as { retired: number } | undefined;
    if (!def || def.retired) return fail(reply, 404, 'unknown_achievement', 'This game has no such achievement.');
    if (!activeAccount(userId)) return fail(reply, 404, 'unknown_user', 'No active account with this id.');
    if (!entitled(userId, pid)) return fail(reply, 403, 'not_entitled', 'The player does not own this game.');

    const t = now();
    // an unlock time from the future (clock skew) is clamped to now
    const at = Math.min(parsed.data.unlockedAt ?? t, t);
    const res = db
      .prepare(
        'INSERT OR IGNORE INTO user_achievements (user_id, product_id, achievement_id, unlocked_at, reported_at) VALUES (?, ?, ?, ?, ?)'
      )
      .run(userId, pid, achievementId, at, t);
    return { ok: true, created: Number(res.changes) > 0 };
  });

  const playBody = z.object({
    userId: z.string().min(1).max(64),
    productId,
    seconds: z.number().int().min(1).max(6 * 3600),
    reportId: z.string().min(8).max(128),
    at: z.number().int().positive().optional(),
  });

  app.post('/internal/playtime', { preHandler: requireService }, async (req, reply) => {
    const parsed = playBody.safeParse(req.body);
    if (!parsed.success) return fail(reply, 400, 'bad_request', 'userId, productId, seconds (1-21600) and reportId are required.');
    const { userId, productId: pid, seconds, reportId } = parsed.data;
    if (!activeAccount(userId)) return fail(reply, 404, 'unknown_user', 'No active account with this id.');
    if (!entitled(userId, pid)) return fail(reply, 403, 'not_entitled', 'The player does not own this game.');
    const t = now();
    const at = Math.min(parsed.data.at ?? t, t);
    db.exec('BEGIN');
    try {
      const fresh = db
        .prepare('INSERT OR IGNORE INTO playtime_reports (report_id, user_id, product_id, seconds, at) VALUES (?, ?, ?, ?, ?)')
        .run(reportId, userId, pid, seconds, t);
      if (Number(fresh.changes) > 0) {
        db.prepare(
          `INSERT INTO playtime (user_id, product_id, total_seconds, last_played_at) VALUES (?, ?, ?, ?)
           ON CONFLICT (user_id, product_id) DO UPDATE SET total_seconds = total_seconds + excluded.total_seconds,
             last_played_at = MAX(last_played_at, excluded.last_played_at)`
        ).run(userId, pid, seconds, at);
      }
      db.exec('COMMIT');
      const row = db.prepare('SELECT total_seconds FROM playtime WHERE user_id = ? AND product_id = ?').get(userId, pid) as {
        total_seconds: number;
      };
      return { ok: true, duplicate: Number(fresh.changes) === 0, totalSeconds: row.total_seconds };
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  });

  // ---------- public / signed-in (the launcher) ----------
  const percentages = (pid: string) => {
    const owners =
      (db.prepare('SELECT COUNT(DISTINCT user_id) AS n FROM entitlements WHERE product_id = ? AND revoked_at IS NULL').get(pid) as {
        n: number;
      }).n || 0;
    const rows = db
      .prepare('SELECT achievement_id, COUNT(*) AS n FROM user_achievements WHERE product_id = ? GROUP BY achievement_id')
      .all(pid) as { achievement_id: string; n: number }[];
    const map = new Map<string, number>();
    for (const r of rows) map.set(r.achievement_id, owners > 0 ? Math.round((1000 * r.n) / owners) / 10 : 0);
    return map;
  };

  app.get('/v1/products/:productId/achievements', async (req, reply) => {
    const pid = productId.safeParse((req.params as { productId: string }).productId);
    if (!pid.success || !productExists(pid.data)) return fail(reply, 404, 'not_found', 'Product not found.');
    const pct = percentages(pid.data);
    return {
      productId: pid.data,
      items: defs(pid.data).map((d) => ({
        id: d.achievement_id,
        name: d.hidden ? 'Hidden achievement' : d.name,
        description: d.hidden ? 'Keep playing to find out.' : d.description,
        hidden: !!d.hidden,
        icon: d.hidden ? '' : d.icon,
        globalPercent: pct.get(d.achievement_id) ?? 0,
      })),
    };
  });

  app.get('/v1/me/achievements', { preHandler: requireUser }, async (req, reply) => {
    const pid = productId.safeParse((req.query as Record<string, string>).productId);
    if (!pid.success || !productExists(pid.data)) return fail(reply, 404, 'not_found', 'Product not found.');
    const mine = new Map(
      (
        db
          .prepare('SELECT achievement_id, unlocked_at FROM user_achievements WHERE user_id = ? AND product_id = ?')
          .all(req.user!.sub, pid.data) as { achievement_id: string; unlocked_at: number }[]
      ).map((r) => [r.achievement_id, r.unlocked_at])
    );
    const pct = percentages(pid.data);
    const items = defs(pid.data).map((d) => {
      const at = mine.get(d.achievement_id);
      const shown = !d.hidden || at !== undefined;
      return {
        id: d.achievement_id,
        name: shown ? d.name : 'Hidden achievement',
        description: shown ? d.description : 'Keep playing to find out.',
        hidden: !!d.hidden,
        icon: shown ? d.icon : '',
        unlocked: at !== undefined,
        unlockedAt: at ?? null,
        globalPercent: pct.get(d.achievement_id) ?? 0,
      };
    });
    return { productId: pid.data, unlocked: items.filter((i) => i.unlocked).length, total: items.length, items };
  });

  app.get('/v1/me/playtime', { preHandler: requireUser }, async (req) => {
    const rows = db
      .prepare('SELECT product_id, total_seconds, last_played_at FROM playtime WHERE user_id = ? ORDER BY last_played_at DESC')
      .all(req.user!.sub) as { product_id: string; total_seconds: number; last_played_at: number }[];
    return { items: rows.map((r) => ({ productId: r.product_id, totalSeconds: r.total_seconds, lastPlayedAt: r.last_played_at || null })) };
  });
}
