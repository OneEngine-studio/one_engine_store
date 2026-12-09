import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db.js';
import { buildServer } from '../src/server.js';
import { TicketStore } from '../src/tickets.js';

const env = { ALLOW_DEV_LOGIN: 'true', PLATFORM_SERVICE_KEY: 'test-service-key', LOG_LEVEL: 'silent' };
const service = { authorization: 'Bearer test-service-key' };
const auth = (token: string) => ({ authorization: `Bearer ${token}` });

function setup() {
  let clock = 1_800_000_000_000;
  const now = () => clock;
  const cfg = loadConfig(env);
  const db = openDb(':memory:');
  const app = buildServer({ cfg, db, tickets: new TicketStore(now), now });
  return { app, advance: (ms: number) => (clock += ms), now };
}

async function player(app: ReturnType<typeof setup>['app'], email: string, own = true) {
  const res = await app.inject({ method: 'POST', url: '/v1/dev/login', payload: { email, displayName: 'Player' } });
  const { accessToken, userId } = res.json();
  if (own) await app.inject({ method: 'POST', url: '/v1/library/railbound/claim', headers: auth(accessToken) });
  return { token: accessToken as string, userId: userId as string };
}

const DEFS = {
  achievements: [
    { id: 'first_blood', name: 'First Blood', description: 'Get a kill.', icon: 'crosshair' },
    { id: 'winner', name: 'Last One Standing', description: 'Win a match.' },
    { id: 'secret', name: 'Ghost', description: 'Win without a kill.', hidden: true },
  ],
};

async function register(app: ReturnType<typeof setup>['app']) {
  const res = await app.inject({ method: 'PUT', url: '/internal/products/railbound/achievements', headers: service, payload: DEFS });
  expect(res.statusCode).toBe(200);
}

describe('achievement definitions', () => {
  it('need the service key', async () => {
    const { app } = setup();
    const res = await app.inject({ method: 'PUT', url: '/internal/products/railbound/achievements', payload: DEFS });
    expect(res.statusCode).toBe(401);
    const bad = await app.inject({ method: 'PUT', url: '/internal/products/railbound/achievements', headers: { authorization: 'Bearer nope' }, payload: DEFS });
    expect(bad.statusCode).toBe(401);
  });

  it('are listed in order, hidden ones without their text', async () => {
    const { app } = setup();
    await register(app);
    const res = await app.inject({ method: 'GET', url: '/v1/products/railbound/achievements' });
    const items = res.json().items;
    expect(items.map((i: { id: string }) => i.id)).toEqual(['first_blood', 'winner', 'secret']);
    expect(items[2].name).toBe('Hidden achievement');
    expect(items[2].description).not.toContain('Win without');
  });

  it('retire (never delete) an achievement the game stops sending', async () => {
    const { app } = setup();
    await register(app);
    const p = await player(app, 'a@example.com');
    await app.inject({ method: 'POST', url: '/internal/achievements/unlock', headers: service, payload: { userId: p.userId, productId: 'railbound', achievementId: 'winner' } });
    await app.inject({ method: 'PUT', url: '/internal/products/railbound/achievements', headers: service, payload: { achievements: [DEFS.achievements[0]] } });
    const res = await app.inject({ method: 'GET', url: '/v1/products/railbound/achievements' });
    expect(res.json().items.map((i: { id: string }) => i.id)).toEqual(['first_blood']);
    const again = await app.inject({ method: 'PUT', url: '/internal/products/railbound/achievements', headers: service, payload: DEFS });
    expect(again.statusCode).toBe(200);
    const mine = await app.inject({ method: 'GET', url: '/v1/me/achievements?productId=railbound', headers: auth(p.token) });
    expect(mine.json().items.find((i: { id: string }) => i.id === 'winner').unlocked).toBe(true);
  });

  it('refuse duplicate or malformed ids and unknown products', async () => {
    const { app } = setup();
    const dup = await app.inject({ method: 'PUT', url: '/internal/products/railbound/achievements', headers: service, payload: { achievements: [DEFS.achievements[0], DEFS.achievements[0]] } });
    expect(dup.statusCode).toBe(400);
    const bad = await app.inject({ method: 'PUT', url: '/internal/products/railbound/achievements', headers: service, payload: { achievements: [{ id: 'Bad Id!', name: 'x', description: '' }] } });
    expect(bad.statusCode).toBe(400);
    const none = await app.inject({ method: 'PUT', url: '/internal/products/nope/achievements', headers: service, payload: DEFS });
    expect(none.statusCode).toBe(404);
  });
});

describe('unlocks', () => {
  it('are taken only from the service, only for defined achievements and owners, once', async () => {
    const { app } = setup();
    await register(app);
    const p = await player(app, 'a@example.com');
    const body = { userId: p.userId, productId: 'railbound', achievementId: 'first_blood' };

    expect((await app.inject({ method: 'POST', url: '/internal/achievements/unlock', headers: auth(p.token), payload: body })).statusCode).toBe(401);
    const first = await app.inject({ method: 'POST', url: '/internal/achievements/unlock', headers: service, payload: body });
    expect(first.json()).toEqual({ ok: true, created: true });
    const second = await app.inject({ method: 'POST', url: '/internal/achievements/unlock', headers: service, payload: body });
    expect(second.json()).toEqual({ ok: true, created: false });

    const unknown = await app.inject({ method: 'POST', url: '/internal/achievements/unlock', headers: service, payload: { ...body, achievementId: 'made_up' } });
    expect(unknown.statusCode).toBe(404);
    const stranger = await player(app, 'b@example.com', false);
    const notOwner = await app.inject({ method: 'POST', url: '/internal/achievements/unlock', headers: service, payload: { ...body, userId: stranger.userId } });
    expect(notOwner.statusCode).toBe(403);
    const ghost = await app.inject({ method: 'POST', url: '/internal/achievements/unlock', headers: service, payload: { ...body, userId: 'no-such-user' } });
    expect(ghost.statusCode).toBe(404);
  });

  it('show in the player list with dates, reveal hidden ones once unlocked, and count toward the global share', async () => {
    const { app, now } = setup();
    await register(app);
    const a = await player(app, 'a@example.com');
    const b = await player(app, 'b@example.com');
    await app.inject({ method: 'POST', url: '/internal/achievements/unlock', headers: service, payload: { userId: a.userId, productId: 'railbound', achievementId: 'secret', unlockedAt: now() + 99_999_999 } });
    const mine = (await app.inject({ method: 'GET', url: '/v1/me/achievements?productId=railbound', headers: auth(a.token) })).json();
    expect(mine.unlocked).toBe(1);
    expect(mine.total).toBe(3);
    const secret = mine.items.find((i: { id: string }) => i.id === 'secret');
    expect(secret.name).toBe('Ghost');
    expect(secret.unlockedAt).toBe(now()); // a future time is clamped
    const theirs = (await app.inject({ method: 'GET', url: '/v1/me/achievements?productId=railbound', headers: auth(b.token) })).json();
    expect(theirs.items.find((i: { id: string }) => i.id === 'secret').name).toBe('Hidden achievement');
    const pub = (await app.inject({ method: 'GET', url: '/v1/products/railbound/achievements' })).json();
    expect(pub.items.find((i: { id: string }) => i.id === 'secret').globalPercent).toBe(50);
  });
});

describe('play time', () => {
  it('adds each report once and lists the total for the player', async () => {
    const { app } = setup();
    const p = await player(app, 'a@example.com');
    const send = (reportId: string, seconds: number) =>
      app.inject({ method: 'POST', url: '/internal/playtime', headers: service, payload: { userId: p.userId, productId: 'railbound', seconds, reportId } });
    expect((await send('report-0001', 300)).json().totalSeconds).toBe(300);
    expect((await send('report-0002', 120)).json().totalSeconds).toBe(420);
    const dup = (await send('report-0002', 120)).json();
    expect(dup).toMatchObject({ duplicate: true, totalSeconds: 420 });
    expect((await send('report-0003', 99_999)).statusCode).toBe(400);
    const mine = (await app.inject({ method: 'GET', url: '/v1/me/playtime', headers: auth(p.token) })).json();
    expect(mine.items).toEqual([{ productId: 'railbound', totalSeconds: 420, lastPlayedAt: expect.any(Number) }]);
  });

  it('needs the service key and an owner', async () => {
    const { app } = setup();
    const p = await player(app, 'a@example.com', false);
    const payload = { userId: p.userId, productId: 'railbound', seconds: 60, reportId: 'report-0001' };
    expect((await app.inject({ method: 'POST', url: '/internal/playtime', payload })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/internal/playtime', headers: service, payload })).statusCode).toBe(403);
  });
});
