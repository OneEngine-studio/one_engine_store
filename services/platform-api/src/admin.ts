// Built-in Web Admin & Game Publisher Portal served directly by Platform API (/ and /admin).
// Uses an HMAC-signed HttpOnly cookie and shares the same zip verification pipeline as /v1/publisher.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { Readable } from 'node:stream';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { Config } from './config.js';
import { googleConfigured } from './google.js';
import { nakamaConfigured } from './nakama.js';
import { ingestBuildStream } from './publisher.js';
import { RateLimiter } from './tickets.js';

interface Deps {
  cfg: Config;
  db: DatabaseSync;
  now: () => number;
  maxBytes?: number;
}

const COOKIE_NAME = 'oe_admin';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

const PRODUCT_ID = /^[a-z0-9][a-z0-9_-]{1,48}$/;
const SAFE_HTTPS = z
  .string()
  .trim()
  .max(512)
  .refine((v) => v === '' || (v.startsWith('https://') && !/\s/.test(v)), 'URL must start with https://')
  .optional()
  .default('');

const fail = (reply: FastifyReply, status: number, code: string, message: string) =>
  reply.code(status).send({ error: { code, message } });

const safeEqual = (a: string, b: string) => {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
};

function readCookie(header: string | undefined, name: string): string {
  if (!header) return '';
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return '';
}

export function registerAdminRoutes(app: FastifyInstance, { cfg, db, now, maxBytes = 8 * 1024 ** 3 }: Deps) {
  const loginLimiter = new RateLimiter(15, 15 * 60_000, now);

  const signCookie = (username: string): string => {
    const payload = Buffer.from(JSON.stringify({ u: username, exp: now() + SESSION_TTL_MS })).toString('base64url');
    const sig = createHmac('sha256', cfg.jwtSecret).update(`admin:${payload}`).digest('base64url');
    return `${payload}.${sig}`;
  };

  const verifyCookie = (token: string): string | null => {
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return null;
    const expected = createHmac('sha256', cfg.jwtSecret).update(`admin:${payload}`).digest('base64url');
    if (!safeEqual(sig, expected)) return null;
    try {
      const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { u?: string; exp?: number };
      if (!data.u || !data.exp || data.exp < now()) return null;
      return data.u;
    } catch {
      return null;
    }
  };

  const getAdmin = (req: FastifyRequest): string | null => verifyCookie(readCookie(req.headers.cookie, COOKIE_NAME));

  const requireAdmin = async (req: FastifyRequest, reply: FastifyReply) => {
    const user = getAdmin(req);
    if (!user) return fail(reply, 401, 'admin_auth_required', 'Sign in as admin to continue.');
    return user;
  };

  const setSessionCookie = (req: FastifyRequest, reply: FastifyReply, value: string, maxAgeSec: number) => {
    const isHttps = req.protocol === 'https' || cfg.publicBaseUrl.startsWith('https://');
    const parts = [
      `${COOKIE_NAME}=${encodeURIComponent(value)}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Lax',
      `Max-Age=${maxAgeSec}`,
      ...(isHttps ? ['Secure'] : []),
    ];
    reply.header('set-cookie', parts.join('; '));
  };

  app.addHook('onSend', async (req, reply) => {
    if (req.url === '/' || req.url.startsWith('/admin')) {
      reply.header('cache-control', 'no-store');
    }
  });

  // ---------- Web Portal HTML ----------
  const servePortal = async (_req: FastifyRequest, reply: FastifyReply) => {
    reply
      .header(
        'content-security-policy',
        "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' https: data:; connect-src 'self'; frame-ancestors 'none'"
      )
      .type('text/html; charset=utf-8')
      .send(ADMIN_PORTAL_HTML);
  };

  app.get('/', servePortal);
  app.get('/admin', servePortal);

  // ---------- Auth ----------
  app.post('/admin/api/login', async (req, reply) => {
    if (!loginLimiter.allow(req.ip)) {
      return fail(reply, 429, 'rate_limited', 'Too many admin sign-in attempts. Wait a few minutes.');
    }
    const parsed = z
      .object({
        username: z.string().trim().min(1).max(64),
        password: z.string().min(1).max(128),
      })
      .safeParse(req.body);
    if (!parsed.success) return fail(reply, 400, 'bad_request', 'Enter your username and password.');

    const userOk = safeEqual(parsed.data.username, cfg.adminUsername);
    const passOk = safeEqual(parsed.data.password, cfg.adminPassword);
    if (!userOk || !passOk) {
      return fail(reply, 401, 'invalid_credentials', 'Invalid admin username or password.');
    }

    setSessionCookie(req, reply, signCookie(cfg.adminUsername), Math.floor(SESSION_TTL_MS / 1000));
    return { ok: true, username: cfg.adminUsername };
  });

  app.post('/admin/api/logout', async (req, reply) => {
    setSessionCookie(req, reply, '', 0);
    return { ok: true };
  });

  app.get('/admin/api/me', async (req, reply) => {
    const username = await requireAdmin(req, reply);
    if (typeof username !== 'string') return;
    return { authenticated: true, username };
  });

  // ---------- Overview / Catalog / Builds ----------
  app.get('/admin/api/overview', async (req, reply) => {
    const username = await requireAdmin(req, reply);
    if (typeof username !== 'string') return;

    const products = db
      .prepare(
        `SELECT p.product_id, p.kind, p.title, p.summary, p.developer, p.tags, p.visibility,
                p.cover_url, p.hero_url, p.release_date,
                pr.amount_minor, pr.discount_percent, pr.currency
         FROM products p
         LEFT JOIN prices pr ON pr.product_id = p.product_id AND pr.currency = 'USD'
         ORDER BY p.title`
      )
      .all() as {
      product_id: string;
      kind: string;
      title: string;
      summary: string | null;
      developer: string | null;
      tags: string;
      visibility: string;
      cover_url: string | null;
      hero_url: string | null;
      release_date: string | null;
      amount_minor: number | null;
      discount_percent: number | null;
      currency: string | null;
    }[];

    const builds = db
      .prepare(
        `SELECT product_id, platform, build_id, version, executable, total_size, sha256, blocked, created_at
         FROM builds ORDER BY rowid DESC`
      )
      .all() as {
      product_id: string;
      platform: string;
      build_id: string;
      version: string;
      executable: string;
      total_size: number;
      sha256: string;
      blocked: number;
      created_at: string;
    }[];

    const audits = db
      .prepare(
        `SELECT id, user_id, product_id, platform, build_id, version, size, sha256, action, at
         FROM build_audit ORDER BY id DESC LIMIT 40`
      )
      .all() as Record<string, unknown>[];

    const counts = {
      products: products.length,
      publicProducts: products.filter((p) => p.visibility === 'public').length,
      builds: builds.filter((b) => !b.blocked).length,
      users: (db.prepare('SELECT COUNT(*) AS n FROM accounts').get() as { n: number }).n,
      entitlements: (db.prepare('SELECT COUNT(*) AS n FROM entitlements WHERE revoked_at IS NULL').get() as { n: number }).n,
    };

    return {
      counts,
      integrations: {
        googleOAuth: googleConfigured(cfg),
        nakamaBridge: nakamaConfigured(cfg),
        nakamaUrl: cfg.nakamaUrl || null,
        emailVerification: cfg.requireVerifiedEmail,
        publicBaseUrl: cfg.publicBaseUrl || null,
      },
      products: products.map((p) => ({
        productId: p.product_id,
        kind: p.kind,
        title: p.title,
        summary: p.summary ?? '',
        developer: p.developer ?? '',
        tags: JSON.parse(p.tags || '[]') as string[],
        visibility: p.visibility,
        coverUrl: p.cover_url ?? '',
        heroUrl: p.hero_url ?? '',
        releaseDate: p.release_date ?? '',
        priceUsd: p.amount_minor ? +(p.amount_minor / 100).toFixed(2) : 0,
        discountPercent: p.discount_percent ?? 0,
      })),
      builds: builds.map((b) => ({
        productId: b.product_id,
        platform: b.platform,
        buildId: b.build_id,
        version: b.version,
        executable: b.executable || `${b.product_id}.exe`,
        sizeBytes: b.total_size,
        sha256: b.sha256,
        blocked: !!b.blocked,
        createdAt: b.created_at,
      })),
      audits,
    };
  });

  const productSchema = z.object({
    productId: z.string().trim().toLowerCase().regex(PRODUCT_ID, 'Use 2-49 lowercase letters, digits, hyphens, or underscores.'),
    kind: z.enum(['game', 'dlc', 'tool']).default('game'),
    title: z.string().trim().min(2).max(80),
    summary: z.string().trim().max(500).optional().default(''),
    developer: z.string().trim().max(80).optional().default('OneEngine Studio'),
    tags: z.array(z.string().trim().min(1).max(24)).max(8).optional().default([]),
    visibility: z.enum(['public', 'hidden']).default('public'),
    priceUsd: z.number().min(0).max(999).default(0),
    discountPercent: z.number().int().min(0).max(95).default(0),
    coverUrl: SAFE_HTTPS,
    heroUrl: SAFE_HTTPS,
    releaseDate: z.string().trim().max(32).optional().default(''),
  });

  app.post('/admin/api/products', async (req, reply) => {
    const username = await requireAdmin(req, reply);
    if (typeof username !== 'string') return;
    const parsed = productSchema.safeParse(req.body);
    if (!parsed.success) {
      return fail(reply, 400, 'bad_request', parsed.error.issues[0]?.message || 'Check product details.');
    }
    const p = parsed.data;
    const existed = !!db.prepare('SELECT 1 FROM products WHERE product_id = ?').get(p.productId);
    db.prepare(
      `INSERT INTO products (product_id, kind, title, summary, developer, tags, visibility, cover_url, hero_url, release_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(product_id) DO UPDATE SET
         kind = excluded.kind,
         title = excluded.title,
         summary = excluded.summary,
         developer = excluded.developer,
         tags = excluded.tags,
         visibility = excluded.visibility,
         cover_url = excluded.cover_url,
         hero_url = excluded.hero_url,
         release_date = excluded.release_date`
    ).run(
      p.productId,
      p.kind,
      p.title,
      p.summary || null,
      p.developer || null,
      JSON.stringify(p.tags),
      p.visibility,
      p.coverUrl || null,
      p.heroUrl || null,
      p.releaseDate || null
    );

    const amountMinor = Math.round(p.priceUsd * 100);
    db.prepare(
      `INSERT INTO prices (product_id, currency, amount_minor, discount_percent)
       VALUES (?, 'USD', ?, ?)
       ON CONFLICT(product_id, currency) DO UPDATE SET
         amount_minor = excluded.amount_minor,
         discount_percent = excluded.discount_percent`
    ).run(p.productId, amountMinor, p.discountPercent);

    return reply.code(existed ? 200 : 201).send({ ok: true, productId: p.productId });
  });

  // Streaming .zip upload for game builds, reusing exact same zip security + SHA-256 verification.
  app.register(async (scope) => {
    scope.addContentTypeParser(['application/zip', 'application/octet-stream'], (_req, payload, done) => done(null, payload));

    scope.post(
      '/admin/api/products/:productId/builds',
      {
        onRequest: async (req, reply) => {
          await requireAdmin(req, reply);
        },
      },
      async (req, reply) => {
        const username = getAdmin(req) ?? 'admin';
        const { productId } = req.params as { productId: string };
        const q = req.query as Record<string, string | undefined>;
        const out = await ingestBuildStream({
          cfg,
          db,
          actorId: `admin:${username}`,
          productId,
          version: q.version ?? '',
          platform: q.platform ?? 'win64',
          executable: q.executable ?? '',
          contentLength: Number(req.headers['content-length'] ?? 0),
          body: req.body as Readable,
          maxBytes,
        });
        if (!out.ok) return fail(reply, out.status, out.code, out.message);
        req.log.info(
          { productId, platform: out.build.platform, buildId: out.build.buildId, size: out.build.sizeBytes, actor: username },
          'admin build published'
        );
        return reply.code(201).send(out.build);
      }
    );
  });

  app.post('/admin/api/builds/:productId/:platform/:buildId/block', async (req, reply) => {
    const username = await requireAdmin(req, reply);
    if (typeof username !== 'string') return;
    const { productId, platform, buildId } = req.params as { productId: string; platform: string; buildId: string };
    const parsed = z.object({ blocked: z.boolean() }).safeParse(req.body);
    if (!parsed.success) return fail(reply, 400, 'bad_request', 'blocked boolean required.');
    const info = db
      .prepare('UPDATE builds SET blocked = ? WHERE product_id = ? AND platform = ? AND build_id = ?')
      .run(parsed.data.blocked ? 1 : 0, productId, platform, buildId);
    if (!info.changes) return fail(reply, 404, 'not_found', 'Build not found.');
    return { ok: true, blocked: parsed.data.blocked };
  });

  // ---------- Users / Entitlements / Publishers ----------
  app.get('/admin/api/users', async (req, reply) => {
    const username = await requireAdmin(req, reply);
    if (typeof username !== 'string') return;

    const users = db
      .prepare(
        `SELECT user_id, email, display_name, email_verified, status, nakama_user_id, created_at
         FROM accounts ORDER BY created_at DESC LIMIT 200`
      )
      .all() as {
      user_id: string;
      email: string;
      display_name: string;
      email_verified: number;
      status: string;
      nakama_user_id: string | null;
      created_at: string;
    }[];

    const entStmt = db.prepare('SELECT product_id FROM entitlements WHERE user_id = ? AND revoked_at IS NULL');
    const pubStmt = db.prepare('SELECT product_id FROM publishers WHERE user_id = ?');

    return {
      items: users.map((u) => ({
        userId: u.user_id,
        email: u.email,
        displayName: u.display_name,
        emailVerified: !!u.email_verified,
        status: u.status,
        nakamaUserId: u.nakama_user_id || null,
        createdAt: u.created_at,
        ownedGameIds: (entStmt.all(u.user_id) as { product_id: string }[]).map((r) => r.product_id),
        publisherScopes: (pubStmt.all(u.user_id) as { product_id: string }[]).map((r) => r.product_id),
      })),
    };
  });

  app.post('/admin/api/users/:userId/entitlements', async (req, reply) => {
    const username = await requireAdmin(req, reply);
    if (typeof username !== 'string') return;
    const { userId } = req.params as { userId: string };
    const parsed = z.object({ productId: z.string().min(1), grant: z.boolean() }).safeParse(req.body);
    if (!parsed.success) return fail(reply, 400, 'bad_request', 'productId and grant required.');

    if (!db.prepare('SELECT 1 FROM accounts WHERE user_id = ?').get(userId)) return fail(reply, 404, 'not_found', 'User not found.');
    if (!db.prepare('SELECT 1 FROM products WHERE product_id = ?').get(parsed.data.productId)) {
      return fail(reply, 404, 'not_found', 'Product not found.');
    }

    if (parsed.data.grant) {
      db.prepare(
        `INSERT OR IGNORE INTO entitlements (user_id, product_id, source) VALUES (?, ?, 'admin')`
      ).run(userId, parsed.data.productId);
    } else {
      db.prepare("UPDATE entitlements SET revoked_at = datetime('now') WHERE user_id = ? AND product_id = ? AND revoked_at IS NULL").run(
        userId,
        parsed.data.productId
      );
    }
    return { ok: true };
  });

  app.post('/admin/api/users/:userId/publisher', async (req, reply) => {
    const username = await requireAdmin(req, reply);
    if (typeof username !== 'string') return;
    const { userId } = req.params as { userId: string };
    const parsed = z.object({ productId: z.string().min(1).default('*'), grant: z.boolean() }).safeParse(req.body);
    if (!parsed.success) return fail(reply, 400, 'bad_request', 'grant required.');
    if (!db.prepare('SELECT 1 FROM accounts WHERE user_id = ?').get(userId)) return fail(reply, 404, 'not_found', 'User not found.');

    if (parsed.data.grant) {
      db.prepare('INSERT OR IGNORE INTO publishers (user_id, product_id) VALUES (?, ?)').run(userId, parsed.data.productId);
    } else {
      db.prepare('DELETE FROM publishers WHERE user_id = ? AND product_id = ?').run(userId, parsed.data.productId);
    }
    return { ok: true };
  });

  app.post('/admin/api/users/:userId/status', async (req, reply) => {
    const username = await requireAdmin(req, reply);
    if (typeof username !== 'string') return;
    const { userId } = req.params as { userId: string };
    const parsed = z.object({ status: z.enum(['active', 'suspended']) }).safeParse(req.body);
    if (!parsed.success) return fail(reply, 400, 'bad_request', 'status must be active or suspended.');
    const info = db.prepare('UPDATE accounts SET status = ? WHERE user_id = ?').run(parsed.data.status, userId);
    if (!info.changes) return fail(reply, 404, 'not_found', 'User not found.');
    if (parsed.data.status === 'suspended') {
      db.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(now(), userId);
    }
    return { ok: true, status: parsed.data.status };
  });
}

const ADMIN_PORTAL_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>OneEngine Store — Publisher &amp; Admin Portal</title>
<style>
  :root{--bg:#0E0E12;--panel:#141418;--card:#1C1C22;--card2:#23232B;--border:rgba(255,255,255,.08);--text:#F5F2EC;--muted:#9CA3AF;--accent:#FF6A13;--accent2:#FF8A3D;--ok:#22C55E;--warn:#F59E0B;--bad:#EF4444}
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;background:radial-gradient(120% 70% at 50% -10%,rgba(255,106,19,.12),transparent 55%),var(--bg);color:var(--text);font:14px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
  button,input,select,textarea{font:inherit;color:inherit}
  .hidden{display:none!important}
  .wrap{max-width:1240px;margin:0 auto;padding:24px}
  .brand{display:flex;align-items:center;gap:12px}
  .logo{width:38px;height:38px;border-radius:10px;background:linear-gradient(135deg,var(--accent2),var(--accent));color:#120E0A;font-weight:900;display:grid;place-items:center;letter-spacing:-.04em}
  .card{background:var(--panel);border:1px solid var(--border);border-radius:16px;padding:20px}
  .subcard{background:var(--card);border:1px solid var(--border);border-radius:12px;padding:16px}
  .login-shell{min-height:100vh;display:grid;place-items:center;padding:24px}
  .login-box{width:100%;max-width:410px;padding:28px;border-radius:20px;background:var(--panel);border:1px solid var(--border);box-shadow:0 24px 60px rgba(0,0,0,.55)}
  h1,h2,h3{margin:0;letter-spacing:-.02em}
  label{display:block;font-size:12px;font-weight:600;color:var(--muted);margin-bottom:6px}
  input,select,textarea{width:100%;padding:10px 12px;border-radius:10px;border:1px solid var(--border);background:var(--card);outline:none;transition:border-color .15s}
  input:focus,select:focus,textarea:focus{border-color:var(--accent)}
  .btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:10px 16px;border-radius:10px;border:1px solid var(--border);background:var(--card2);cursor:pointer;font-weight:600;transition:filter .15s,transform .1s}
  .btn:hover{filter:brightness(1.1)}
  .btn:active{transform:scale(.98)}
  .btn-primary{background:linear-gradient(180deg,var(--accent2),var(--accent));border:none;color:#120E0A;font-weight:700}
  .btn-sm{padding:6px 10px;font-size:12px;border-radius:8px}
  .btn-danger{background:rgba(239,68,68,.12);border-color:rgba(239,68,68,.3);color:#FCA5A5}
  .btn:disabled{opacity:.55;cursor:not-allowed}
  .row{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
  .grid{display:grid;gap:16px}
  .cols-2{grid-template-columns:repeat(auto-fit,minmax(320px,1fr))}
  .cols-4{grid-template-columns:repeat(auto-fit,minmax(190px,1fr))}
  .stat-val{font-size:28px;font-weight:800;margin-top:4px}
  .tabs{display:flex;gap:8px;flex-wrap:wrap;border-bottom:1px solid var(--border);padding-bottom:12px;margin:20px 0}
  .tab{padding:8px 14px;border-radius:10px;background:transparent;border:1px solid transparent;color:var(--muted);cursor:pointer;font-weight:600}
  .tab.active{background:var(--card);border-color:var(--border);color:var(--text)}
  .pill{display:inline-flex;align-items:center;gap:6px;padding:3px 9px;border-radius:999px;font-size:11px;font-weight:700;background:rgba(255,255,255,.07)}
  .pill-ok{background:rgba(34,197,94,.14);color:#86EFAC}
  .pill-warn{background:rgba(245,158,11,.14);color:#FCD34D}
  .pill-bad{background:rgba(239,68,68,.14);color:#FCA5A5}
  .pill-orange{background:rgba(255,106,19,.16);color:#FDBA74}
  .alert{padding:11px 14px;border-radius:10px;font-size:13px;margin-bottom:14px;border:1px solid var(--border)}
  .alert-bad{background:rgba(239,68,68,.12);border-color:rgba(239,68,68,.35);color:#FECACA}
  .alert-ok{background:rgba(34,197,94,.12);border-color:rgba(34,197,94,.35);color:#BBF7D0}
  table{width:100%;border-collapse:collapse;font-size:13px}
  th,td{text-align:left;padding:10px 12px;border-bottom:1px solid var(--border);vertical-align:middle}
  th{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
  .dropzone{border:2px dashed rgba(255,106,19,.4);background:rgba(255,106,19,.05);border-radius:14px;padding:24px;text-align:center;cursor:pointer}
  .dropzone.drag{border-color:var(--accent);background:rgba(255,106,19,.12)}
  .bar-bg{height:10px;border-radius:999px;background:var(--card2);overflow:hidden}
  .bar-fill{height:100%;width:0;background:linear-gradient(90deg,var(--accent),var(--accent2));transition:width .12s}
  .mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px}
  .muted{color:var(--muted)}
  .thumb{width:44px;height:56px;border-radius:8px;object-fit:cover;background:var(--card2);flex-shrink:0}
</style>
</head>
<body>

<div id="loginView" class="login-shell">
  <form id="loginForm" class="login-box">
    <div class="brand" style="margin-bottom:20px">
      <div class="logo">1E</div>
      <div>
        <h1 style="font-size:20px">OneEngine Publisher</h1>
        <div class="muted" style="font-size:12px">Backend Store &amp; Build Portal</div>
      </div>
    </div>
    <div id="loginErr" class="alert alert-bad hidden"></div>
    <div style="margin-bottom:14px">
      <label for="u">Username</label>
      <input id="u" autocomplete="username" placeholder="admin" required autofocus />
    </div>
    <div style="margin-bottom:18px">
      <label for="p">Password</label>
      <input id="p" type="password" autocomplete="current-password" placeholder="Enter password" required />
    </div>
    <button id="loginBtn" type="submit" class="btn btn-primary" style="width:100%">Sign in to Admin Portal</button>
    <p class="muted" style="font-size:12px;margin:14px 0 0;text-align:center">OneEngine Platform API • Game &amp; Build Publisher</p>
  </form>
</div>

<div id="appView" class="wrap hidden">
  <header class="row" style="margin-bottom:18px">
    <div class="brand">
      <div class="logo">1E</div>
      <div>
        <h1 style="font-size:22px">OneEngine Store Admin &amp; Publisher</h1>
        <div class="muted" style="font-size:12px">Manage catalog games, upload builds, and manage accounts</div>
      </div>
    </div>
    <div class="row">
      <span id="whoami" class="pill pill-orange">admin</span>
      <button id="refreshBtn" type="button" class="btn btn-sm">Refresh</button>
      <button id="logoutBtn" type="button" class="btn btn-sm">Sign out</button>
    </div>
  </header>

  <section class="grid cols-4" id="statsRow"></section>

  <nav class="tabs" id="tabs">
    <button class="tab active" data-tab="publish">Publish Build (.zip)</button>
    <button class="tab" data-tab="catalog">Games &amp; Catalog</button>
    <button class="tab" data-tab="users">Users &amp; Access</button>
    <button class="tab" data-tab="system">Audit &amp; System</button>
  </nav>

  <div id="globalNotice" class="alert hidden"></div>

  <!-- TAB 1: PUBLISH BUILD -->
  <section id="tab-publish" class="grid cols-2">
    <form id="buildForm" class="card">
      <h2 style="font-size:18px;margin-bottom:6px">Upload &amp; Publish Game Build</h2>
      <p class="muted" style="font-size:13px;margin:0 0 16px">Streams the zip straight to the depot, verifies your .exe and SHA-256, and makes it live in the launcher.</p>

      <div class="grid cols-2" style="margin-bottom:12px">
        <div>
          <label for="bProduct">Game</label>
          <select id="bProduct" required></select>
        </div>
        <div>
          <label for="bPlatform">Platform</label>
          <input id="bPlatform" value="win64" required />
        </div>
      </div>

      <div class="grid cols-2" style="margin-bottom:14px">
        <div>
          <label for="bVersion">Build Version</label>
          <input id="bVersion" placeholder="1.0.0" required />
        </div>
        <div>
          <label for="bExe">Game Executable (.exe inside zip)</label>
          <input id="bExe" placeholder="Railbound.exe" required />
        </div>
      </div>

      <div id="dropzone" class="dropzone" style="margin-bottom:14px">
        <div style="font-weight:700">Drop your Windows build .zip here, or click to select</div>
        <div id="fileLabel" class="muted" style="font-size:12px;margin-top:4px">No file chosen • Max 8 GB • No DoNotShip debug folders</div>
        <input id="bFile" type="file" accept=".zip,application/zip" class="hidden" />
      </div>

      <div id="uploadProgressWrap" class="hidden" style="margin-bottom:14px">
        <div class="row" style="font-size:12px;margin-bottom:6px">
          <span id="uploadPct">Uploading 0%</span>
          <span id="uploadSpeed" class="muted">0 MB/s</span>
        </div>
        <div class="bar-bg"><div id="uploadBar" class="bar-fill"></div></div>
      </div>

      <button id="publishBtn" type="submit" class="btn btn-primary" style="width:100%">Publish Build to Store</button>
    </form>

    <div class="card">
      <div class="row" style="margin-bottom:12px">
        <h2 style="font-size:18px">Live Builds</h2>
        <span class="muted" style="font-size:12px">Latest active builds served to OneEngine Store</span>
      </div>
      <div style="overflow:auto">
        <table>
          <thead><tr><th>Game</th><th>Version</th><th>Executable</th><th>Size</th><th>Status</th><th></th></tr></thead>
          <tbody id="buildsBody"></tbody>
        </table>
      </div>
    </div>
  </section>

  <!-- TAB 2: CATALOG & GAMES -->
  <section id="tab-catalog" class="grid cols-2 hidden">
    <form id="productForm" class="card">
      <div class="row" style="margin-bottom:12px">
        <h2 style="font-size:18px">Create / Edit Store Game</h2>
        <button id="newGameBtn" type="button" class="btn btn-sm">New Blank Game</button>
      </div>
      <div class="grid cols-2" style="margin-bottom:12px">
        <div>
          <label for="pId">Product ID (slug)</label>
          <input id="pId" placeholder="railbound" required />
        </div>
        <div>
          <label for="pTitle">Title</label>
          <input id="pTitle" placeholder="Railbound: Tactical Protocol" required />
        </div>
      </div>
      <div class="grid cols-2" style="margin-bottom:12px">
        <div>
          <label for="pDev">Developer</label>
          <input id="pDev" placeholder="OneEngine Studio" />
        </div>
        <div>
          <label for="pKind">Kind &amp; Visibility</label>
          <div style="display:flex;gap:8px">
            <select id="pKind"><option value="game">Game</option><option value="dlc">DLC</option><option value="tool">Tool</option></select>
            <select id="pVis"><option value="public">Public</option><option value="hidden">Hidden</option></select>
          </div>
        </div>
      </div>
      <div class="grid cols-2" style="margin-bottom:12px">
        <div>
          <label for="pPrice">Price (USD, 0 = FREE)</label>
          <input id="pPrice" type="number" min="0" step="0.01" value="0" />
        </div>
        <div>
          <label for="pDiscount">Discount %</label>
          <input id="pDiscount" type="number" min="0" max="95" value="0" />
        </div>
      </div>
      <div class="grid cols-2" style="margin-bottom:12px">
        <div>
          <label for="pTags">Tags (comma separated)</label>
          <input id="pTags" placeholder="Tactical, Automation, Co-op" />
        </div>
        <div>
          <label for="pDate">Release Date</label>
          <input id="pDate" placeholder="2026-12-09" />
        </div>
      </div>
      <div class="grid cols-2" style="margin-bottom:12px">
        <div>
          <label for="pCover">Cover Artwork URL (https://)</label>
          <input id="pCover" placeholder="https://..." />
        </div>
        <div>
          <label for="pHero">Hero Banner URL (https://)</label>
          <input id="pHero" placeholder="https://..." />
        </div>
      </div>
      <div style="margin-bottom:14px">
        <label for="pSummary">Summary</label>
        <textarea id="pSummary" rows="3" placeholder="Short description shown on the store page"></textarea>
      </div>
      <button type="submit" class="btn btn-primary" style="width:100%">Save Game to Catalog</button>
    </form>

    <div class="card">
      <h2 style="font-size:18px;margin-bottom:12px">Catalog Games</h2>
      <div id="catalogList" class="grid" style="gap:10px"></div>
    </div>
  </section>

  <!-- TAB 3: USERS & ACCESS -->
  <section id="tab-users" class="card hidden">
    <div class="row" style="margin-bottom:14px">
      <div>
        <h2 style="font-size:18px">Players &amp; Publishers</h2>
        <div class="muted" style="font-size:12px">Grant game ownership, toggle store-wide publisher access, or suspend accounts.</div>
      </div>
      <div style="display:flex;gap:8px;align-items:center">
        <input id="userSearch" placeholder="Search email or name…" style="width:220px" />
        <select id="grantProduct" style="width:180px"></select>
      </div>
    </div>
    <div style="overflow:auto">
      <table>
        <thead><tr><th>Account</th><th>Auth / Nakama</th><th>Owned Games</th><th>Publisher</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody id="usersBody"></tbody>
      </table>
    </div>
  </section>

  <!-- TAB 4: SYSTEM & AUDIT -->
  <section id="tab-system" class="grid cols-2 hidden">
    <div class="card">
      <h2 style="font-size:18px;margin-bottom:12px">Integrations &amp; Health</h2>
      <div id="sysList" class="grid" style="gap:10px"></div>
    </div>
    <div class="card">
      <h2 style="font-size:18px;margin-bottom:12px">Recent Publish Audit</h2>
      <div style="overflow:auto">
        <table>
          <thead><tr><th>Action</th><th>Game</th><th>Version</th><th>By</th><th>Time</th></tr></thead>
          <tbody id="auditBody"></tbody>
        </table>
      </div>
    </div>
  </section>
</div>

<script>
(() => {
  const $ = (id) => document.getElementById(id);
  let state = { overview: null, users: [] };

  const el = (tag, attrs = {}, children = []) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'className') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
      else node.setAttribute(k, v);
    }
    for (const c of children) if (c != null) node.append(typeof c === 'string' ? document.createTextNode(c) : c);
    return node;
  };

  const fmtBytes = (n) => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1073741824).toFixed(2) + ' GB';

  const notify = (msg, ok = true) => {
    const box = $('globalNotice');
    box.textContent = msg;
    box.className = 'alert ' + (ok ? 'alert-ok' : 'alert-bad');
  };

  async function api(url, opts = {}) {
    const res = await fetch(url, {
      credentials: 'same-origin',
      headers: opts.body ? { 'content-type': 'application/json' } : {},
      ...opts,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || 'Request failed (' + res.status + ')');
    return data;
  }

  function showAuth(authed, username = 'admin') {
    $('loginView').classList.toggle('hidden', authed);
    $('appView').classList.toggle('hidden', !authed);
    if (authed) $('whoami').textContent = username;
  }

  async function loadAll() {
    const [overview, usersRes] = await Promise.all([api('/admin/api/overview'), api('/admin/api/users')]);
    state.overview = overview;
    state.users = usersRes.items || [];
    renderStats();
    renderPublishTab();
    renderCatalogTab();
    renderUsersTab();
    renderSystemTab();
  }

  function renderStats() {
    const c = state.overview.counts;
    const items = [
      ['Catalog Games', c.products + ' (' + c.publicProducts + ' public)'],
      ['Active Builds', String(c.builds)],
      ['Accounts', String(c.users)],
      ['Owned Licenses', String(c.entitlements)],
    ];
    $('statsRow').replaceChildren(...items.map(([k, v]) => el('div', { className: 'card' }, [
      el('div', { className: 'muted', style: 'font-size:12px', text: k }),
      el('div', { className: 'stat-val', text: v }),
    ])));
  }

  function renderPublishTab() {
    const { products, builds } = state.overview;
    const prev = $('bProduct').value;
    $('bProduct').replaceChildren(...products.map((p) => el('option', { value: p.productId, text: p.title + ' (' + p.productId + ')' })));
    if (prev && products.some((p) => p.productId === prev)) $('bProduct').value = prev;

    $('buildsBody').replaceChildren(...builds.map((b) => el('tr', {}, [
      el('td', {}, [el('strong', { text: b.productId }), el('div', { className: 'muted mono', text: b.platform })]),
      el('td', {}, [el('div', { className: 'mono', text: 'v' + b.version }), el('div', { className: 'muted mono', text: b.sha256.slice(0, 12) + '…' })]),
      el('td', { className: 'mono', text: b.executable }),
      el('td', { text: fmtBytes(b.sizeBytes) }),
      el('td', {}, [el('span', { className: 'pill ' + (b.blocked ? 'pill-bad' : 'pill-ok'), text: b.blocked ? 'Blocked' : 'Live' })]),
      el('td', {}, [el('button', {
        type: 'button',
        className: 'btn btn-sm ' + (b.blocked ? '' : 'btn-danger'),
        text: b.blocked ? 'Unblock' : 'Block',
        onClick: async () => {
          await api('/admin/api/builds/' + encodeURIComponent(b.productId) + '/' + encodeURIComponent(b.platform) + '/' + encodeURIComponent(b.buildId) + '/block', {
            method: 'POST',
            body: { blocked: !b.blocked },
          });
          notify('Build ' + b.buildId + (b.blocked ? ' unblocked.' : ' blocked.'));
          await loadAll();
        },
      })]),
    ])));
    if (!builds.length) {
      $('buildsBody').replaceChildren(el('tr', {}, [el('td', { colspan: '6', className: 'muted', text: 'No builds published yet. Upload a zip on the left.' })]));
    }
  }

  function fillProductForm(p) {
    $('pId').value = p.productId;
    $('pTitle').value = p.title;
    $('pDev').value = p.developer;
    $('pKind').value = p.kind;
    $('pVis').value = p.visibility;
    $('pPrice').value = String(p.priceUsd ?? 0);
    $('pDiscount').value = String(p.discountPercent ?? 0);
    $('pTags').value = (p.tags || []).join(', ');
    $('pDate').value = p.releaseDate || '';
    $('pCover').value = p.coverUrl || '';
    $('pHero').value = p.heroUrl || '';
    $('pSummary').value = p.summary || '';
  }

  function renderCatalogTab() {
    const { products } = state.overview;
    $('catalogList').replaceChildren(...products.map((p) => {
      const thumb = p.coverUrl ? el('img', { src: p.coverUrl, className: 'thumb', alt: '' }) : el('div', { className: 'thumb' });
      return el('div', { className: 'subcard row' }, [
        el('div', { style: 'display:flex;gap:12px;align-items:center;min-width:0;flex:1' }, [
          thumb,
          el('div', { style: 'min-width:0' }, [
            el('div', { style: 'font-weight:700', text: p.title }),
            el('div', { className: 'muted mono', text: p.productId + ' • ' + (p.priceUsd > 0 ? '$' + p.priceUsd.toFixed(2) : 'FREE') + ' • ' + p.visibility }),
          ]),
        ]),
        el('div', { style: 'display:flex;gap:8px' }, [
          el('button', { type: 'button', className: 'btn btn-sm', text: 'Edit', onClick: () => fillProductForm(p) }),
          el('button', {
            type: 'button',
            className: 'btn btn-sm btn-primary',
            text: 'Publish Build',
            onClick: () => {
              $('bProduct').value = p.productId;
              document.querySelector('[data-tab="publish"]').click();
            },
          }),
        ]),
      ]);
    }));
  }

  function renderUsersTab() {
    const { products } = state.overview;
    const prevGrant = $('grantProduct').value;
    $('grantProduct').replaceChildren(...products.map((p) => el('option', { value: p.productId, text: 'Game: ' + p.title })));
    if (prevGrant && products.some((p) => p.productId === prevGrant)) $('grantProduct').value = prevGrant;

    const q = $('userSearch').value.trim().toLowerCase();
    const list = state.users.filter((u) => !q || u.email.toLowerCase().includes(q) || u.displayName.toLowerCase().includes(q));
    $('usersBody').replaceChildren(...list.map((u) => {
      const targetGame = $('grantProduct').value;
      const ownsTarget = u.ownedGameIds.includes(targetGame);
      const isPub = u.publisherScopes.includes('*');
      return el('tr', {}, [
        el('td', {}, [el('strong', { text: u.displayName }), el('div', { className: 'muted mono', text: u.email })]),
        el('td', {}, [
          el('span', { className: 'pill ' + (u.emailVerified ? 'pill-ok' : 'pill-warn'), text: u.emailVerified ? 'Verified' : 'Unverified' }),
          u.nakamaUserId ? el('div', { className: 'muted mono', style: 'margin-top:4px', text: 'Nakama: ' + u.nakamaUserId.slice(0, 10) + '…' }) : null,
        ]),
        el('td', { className: 'mono', text: u.ownedGameIds.join(', ') || 'none' }),
        el('td', {}, [el('span', { className: 'pill ' + (isPub ? 'pill-orange' : ''), text: u.publisherScopes.join(', ') || 'Player' })]),
        el('td', {}, [el('span', { className: 'pill ' + (u.status === 'active' ? 'pill-ok' : 'pill-bad'), text: u.status })]),
        el('td', {}, [el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' }, [
          el('button', {
            type: 'button',
            className: 'btn btn-sm',
            text: ownsTarget ? 'Revoke ' + targetGame : 'Grant ' + targetGame,
            onClick: async () => {
              await api('/admin/api/users/' + encodeURIComponent(u.userId) + '/entitlements', {
                method: 'POST',
                body: { productId: targetGame, grant: !ownsTarget },
              });
              notify((ownsTarget ? 'Revoked ' : 'Granted ') + targetGame + ' for ' + u.email);
              await loadAll();
            },
          }),
          el('button', {
            type: 'button',
            className: 'btn btn-sm',
            text: isPub ? 'Remove Publisher' : 'Make Publisher',
            onClick: async () => {
              await api('/admin/api/users/' + encodeURIComponent(u.userId) + '/publisher', {
                method: 'POST',
                body: { productId: '*', grant: !isPub },
              });
              notify((isPub ? 'Removed' : 'Granted') + ' publisher rights for ' + u.email);
              await loadAll();
            },
          }),
          el('button', {
            type: 'button',
            className: 'btn btn-sm ' + (u.status === 'active' ? 'btn-danger' : ''),
            text: u.status === 'active' ? 'Suspend' : 'Activate',
            onClick: async () => {
              const next = u.status === 'active' ? 'suspended' : 'active';
              await api('/admin/api/users/' + encodeURIComponent(u.userId) + '/status', {
                method: 'POST',
                body: { status: next },
              });
              notify('Account ' + u.email + ' is now ' + next + '.');
              await loadAll();
            },
          }),
        ])]),
      ]);
    }));
    if (!list.length) {
      $('usersBody').replaceChildren(el('tr', {}, [el('td', { colspan: '6', className: 'muted', text: 'No matching users.' })]));
    }
  }

  function renderSystemTab() {
    const it = state.overview.integrations;
    const rows = [
      ['Google Desktop OAuth', it.googleOAuth ? 'Configured' : 'Missing GOOGLE_CLIENT_ID/SECRET', it.googleOAuth],
      ['Nakama Google Bridge', it.nakamaBridge ? 'Connected (' + it.nakamaUrl + ')' : 'Not configured', it.nakamaBridge],
      ['Email Verification', it.emailVerification ? 'Required' : 'Disabled (instant play)', true],
      ['Public Base URL', it.publicBaseUrl || 'Relative host', true],
    ];
    $('sysList').replaceChildren(...rows.map(([k, v, ok]) => el('div', { className: 'subcard row' }, [
      el('strong', { text: k }),
      el('span', { className: 'pill ' + (ok ? 'pill-ok' : 'pill-warn'), text: v }),
    ])));

    $('auditBody').replaceChildren(...(state.overview.audits || []).map((a) => el('tr', {}, [
      el('td', {}, [el('span', { className: 'pill ' + (a.action === 'published' ? 'pill-ok' : 'pill-warn'), text: a.action })]),
      el('td', { className: 'mono', text: a.product_id }),
      el('td', { className: 'mono', text: 'v' + a.version }),
      el('td', { className: 'mono', text: String(a.user_id).slice(0, 18) }),
      el('td', { className: 'muted', text: a.at }),
    ])));
  }

  // ---------- Events ----------
  $('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('loginErr').classList.add('hidden');
    $('loginBtn').disabled = true;
    try {
      const res = await api('/admin/api/login', {
        method: 'POST',
        body: { username: $('u').value, password: $('p').value },
      });
      showAuth(true, res.username);
      await loadAll();
    } catch (err) {
      $('loginErr').textContent = err.message;
      $('loginErr').classList.remove('hidden');
    } finally {
      $('loginBtn').disabled = false;
    }
  });

  $('logoutBtn').addEventListener('click', async () => {
    await api('/admin/api/logout', { method: 'POST', body: {} });
    showAuth(false);
    $('p').value = '';
  });

  $('refreshBtn').addEventListener('click', () => loadAll().then(() => notify('Refreshed from server.')).catch((e) => notify(e.message, false)));

  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b === btn));
      const target = btn.getAttribute('data-tab');
      ['publish', 'catalog', 'users', 'system'].forEach((id) => $('tab-' + id).classList.toggle('hidden', id !== target));
    });
  });

  const dz = $('dropzone');
  dz.addEventListener('click', () => $('bFile').click());
  dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('drag'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('drag'));
  dz.addEventListener('drop', (e) => {
    e.preventDefault();
    dz.classList.remove('drag');
    if (e.dataTransfer?.files?.length) {
      $('bFile').files = e.dataTransfer.files;
      $('fileLabel').textContent = e.dataTransfer.files[0].name + ' (' + fmtBytes(e.dataTransfer.files[0].size) + ')';
    }
  });
  $('bFile').addEventListener('change', () => {
    const f = $('bFile').files?.[0];
    $('fileLabel').textContent = f ? f.name + ' (' + fmtBytes(f.size) + ')' : 'No file chosen';
  });

  $('buildForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const file = $('bFile').files?.[0];
    if (!file) return notify('Select a .zip build file first.', false);
    const qs = new URLSearchParams({
      version: $('bVersion').value.trim(),
      platform: $('bPlatform').value.trim() || 'win64',
      executable: $('bExe').value.trim(),
    });
    const url = '/admin/api/products/' + encodeURIComponent($('bProduct').value) + '/builds?' + qs.toString();

    const xhr = new XMLHttpRequest();
    const started = Date.now();
    $('uploadProgressWrap').classList.remove('hidden');
    $('publishBtn').disabled = true;
    xhr.open('POST', url, true);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Content-Type', 'application/zip');

    xhr.upload.onprogress = (ev) => {
      if (!ev.lengthComputable) return;
      const pct = Math.round((ev.loaded / ev.total) * 100);
      const sec = Math.max(0.2, (Date.now() - started) / 1000);
      const mbps = (ev.loaded / 1048576 / sec).toFixed(1);
      $('uploadPct').textContent = 'Uploading ' + pct + '% (' + fmtBytes(ev.loaded) + ' / ' + fmtBytes(ev.total) + ')';
      $('uploadSpeed').textContent = mbps + ' MB/s';
      $('uploadBar').style.width = pct + '%';
    };

    xhr.onload = async () => {
      $('publishBtn').disabled = false;
      const data = JSON.parse(xhr.responseText || '{}');
      if (xhr.status >= 200 && xhr.status < 300) {
        $('uploadPct').textContent = 'Published v' + data.version + '!';
        $('uploadBar').style.width = '100%';
        $('bFile').value = '';
        $('fileLabel').textContent = 'Upload complete';
        notify('Published ' + data.productId + ' v' + data.version + ' (' + fmtBytes(data.sizeBytes) + ')!');
        await loadAll();
      } else {
        notify(data?.error?.message || 'Upload failed (' + xhr.status + ')', false);
      }
    };
    xhr.onerror = () => {
      $('publishBtn').disabled = false;
      notify('Network error during build upload.', false);
    };
    xhr.send(file);
  });

  $('newGameBtn').addEventListener('click', () => {
    $('productForm').reset();
    $('pKind').value = 'game';
    $('pVis').value = 'public';
    $('pPrice').value = '0';
    $('pDiscount').value = '0';
  });

  $('productForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/admin/api/products', {
        method: 'POST',
        body: {
          productId: $('pId').value.trim().toLowerCase(),
          title: $('pTitle').value.trim(),
          developer: $('pDev').value.trim() || 'OneEngine Studio',
          kind: $('pKind').value,
          visibility: $('pVis').value,
          priceUsd: Number($('pPrice').value || 0),
          discountPercent: Number($('pDiscount').value || 0),
          tags: $('pTags').value.split(',').map((s) => s.trim()).filter(Boolean),
          releaseDate: $('pDate').value.trim(),
          coverUrl: $('pCover').value.trim(),
          heroUrl: $('pHero').value.trim(),
          summary: $('pSummary').value.trim(),
        },
      });
      notify('Saved game "' + $('pTitle').value.trim() + '" to catalog.');
      await loadAll();
    } catch (err) {
      notify(err.message, false);
    }
  });

  $('userSearch').addEventListener('input', renderUsersTab);
  $('grantProduct').addEventListener('change', renderUsersTab);

  api('/admin/api/me')
    .then(async (me) => {
      showAuth(true, me.username);
      await loadAll();
    })
    .catch(() => showAuth(false));
})();
</script>
</body>
</html>
`;
