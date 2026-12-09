import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db.js';
import { buildServer } from '../src/server.js';
import { TicketStore } from '../src/tickets.js';

const env = { ALLOW_DEV_LOGIN: 'true', LOG_LEVEL: 'silent' };

function setup(extra: Record<string, string> = {}) {
  const depotDir = mkdtempSync(join(tmpdir(), 'oe-admin-'));
  const cfg = loadConfig({ ...env, DEPOT_DIR: depotDir, ...extra });
  const db = openDb(':memory:');
  const app = buildServer({ cfg, db, tickets: new TicketStore() });
  return { app, db, depotDir };
}

/** Minimal stored zip helper for testing build uploads. */
function zip(files: Record<string, string>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name);
    const d = Buffer.from(text);
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0);
    l.writeUInt32LE(d.length, 18);
    l.writeUInt32LE(d.length, 22);
    l.writeUInt16LE(n.length, 26);
    locals.push(l, n, d);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt32LE(d.length, 20);
    c.writeUInt32LE(d.length, 24);
    c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(offset, 42);
    centrals.push(c, n);
    offset += 30 + n.length + d.length;
  }
  const dir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

function cookieHeader(res: { headers: Record<string, unknown> }): string {
  const raw = res.headers['set-cookie'];
  const first = Array.isArray(raw) ? String(raw[0] ?? '') : String(raw ?? '');
  return first.split(';')[0] ?? '';
}

describe('web admin & game publish portal', () => {
  it('serves the admin login and publisher web page at / and /admin', async () => {
    const { app } = setup();
    for (const url of ['/', '/admin']) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toContain('text/html');
      expect(res.body).toContain('OneEngine Publisher');
    }
  });

  it('requires admin credentials (admin / admin123 default) and issues an HttpOnly cookie', async () => {
    const { app } = setup();
    expect((await app.inject({ method: 'GET', url: '/admin/api/overview' })).statusCode).toBe(401);

    const bad = await app.inject({
      method: 'POST',
      url: '/admin/api/login',
      payload: { username: 'admin', password: 'wrong' },
    });
    expect(bad.statusCode).toBe(401);

    const ok = await app.inject({
      method: 'POST',
      url: '/admin/api/login',
      payload: { username: 'admin', password: 'admin123' },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual({ ok: true, username: 'admin' });
    const cookie = cookieHeader(ok);
    expect(cookie).toContain('oe_admin=');

    const me = await app.inject({ method: 'GET', url: '/admin/api/me', headers: { cookie } });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toEqual({ authenticated: true, username: 'admin' });
  });

  it('lets admin create a game, upload a zip build, toggle build block, and manage users', async () => {
    const { app } = setup();
    const loginRes = await app.inject({
      method: 'POST',
      url: '/admin/api/login',
      payload: { username: 'admin', password: 'admin123' },
    });
    const cookie = cookieHeader(loginRes);

    // Create a new public game
    const createGame = await app.inject({
      method: 'POST',
      url: '/admin/api/products',
      headers: { cookie },
      payload: {
        productId: 'star-drift',
        title: 'Star Drift',
        developer: 'OneEngine Studio',
        kind: 'game',
        visibility: 'public',
        priceUsd: 0,
        discountPercent: 0,
        tags: ['Racing', 'Sci-Fi'],
        summary: 'Zero-gravity orbital racing.',
      },
    });
    expect(createGame.statusCode).toBe(201);

    // Public catalog now returns both railbound and star-drift
    const cat = (await app.inject({ method: 'GET', url: '/v1/catalog' })).json();
    expect(cat.items.map((i: { productId: string }) => i.productId)).toEqual(['railbound', 'star-drift']);

    // Upload a build zip for the new game
    const archive = zip({ 'StarDrift/StarDrift.exe': 'MZ', 'StarDrift/data.pak': 'ok' });
    const upload = await app.inject({
      method: 'POST',
      url: '/admin/api/products/star-drift/builds?version=1.0.0&platform=win64&executable=StarDrift.exe',
      headers: { cookie, 'content-type': 'application/zip' },
      payload: archive,
    });
    expect(upload.statusCode).toBe(201);
    const buildId = upload.json().buildId as string;
    expect(upload.json().version).toBe('1.0.0');

    // Create a player account and manage it from admin
    const player = await app.inject({
      method: 'POST',
      url: '/v1/dev/login',
      payload: { email: 'pilot@example.com', displayName: 'Pilot' },
    });
    const userId = player.json().userId as string;

    const grant = await app.inject({
      method: 'POST',
      url: `/admin/api/users/${userId}/entitlements`,
      headers: { cookie },
      payload: { productId: 'star-drift', grant: true },
    });
    expect(grant.statusCode).toBe(200);

    const makePub = await app.inject({
      method: 'POST',
      url: `/admin/api/users/${userId}/publisher`,
      headers: { cookie },
      payload: { productId: '*', grant: true },
    });
    expect(makePub.statusCode).toBe(200);

    const blockBuild = await app.inject({
      method: 'POST',
      url: `/admin/api/builds/star-drift/win64/${encodeURIComponent(buildId)}/block`,
      headers: { cookie },
      payload: { blocked: true },
    });
    expect(blockBuild.statusCode).toBe(200);
    expect(blockBuild.json()).toEqual({ ok: true, blocked: true });

    const overview = (await app.inject({ method: 'GET', url: '/admin/api/overview', headers: { cookie } })).json();
    expect(overview.counts.products).toBe(2);
    expect(overview.builds[0].blocked).toBe(true);
    expect(overview.audits[0].user_id).toBe('admin:admin');
  });
});
