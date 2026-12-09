// Opt-in test of deployed services. Run from the repository root. Creates one QR test session, then deletes it and cascading attendance/code records.
if (process.env.RUN_LIVE_QR_TEST !== '1')
  throw Error('Set RUN_LIVE_QR_TEST=1 to authorize temporary live test data.');
const fs = require('fs'),
  assert = require('node:assert/strict'),
  { Client } = require('../node_modules/pg');
const puppeteer = require(process.env.PUPPETEER_MODULE || 'puppeteer');
const env = require('../node_modules/dotenv').parse(
  fs.readFileSync('.vercel/backend-production.env'),
);
const db = new Client({
  host: env.DB_HOST,
  port: 6543,
  user: env.DB_USERNAME,
  password: env.DB_PASSWORD,
  database: env.DB_DATABASE,
  ssl: { rejectUnauthorized: true, ca: env.DB_SSL_CA?.replace(/\\n/g, '\n') },
});
const api = 'https://playverified-api.vercel.app',
  title = 'Mobile QR journey ' + Date.now(),
  fixtureName = process.env.TEST_TEAM_NAME || 'QA Rugby U18 — November 2026';
let teamId, playerId;
const dateAt = (offset) =>
  new Date(Date.now() + offset * 86400000).toLocaleDateString('en-CA', {
    timeZone: 'Africa/Johannesburg',
  });
async function login(email) {
  const r = await fetch(api + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: '123456' }),
  });
  assert(r.ok);
  return r.json();
}
async function request(auth, path, body) {
  const r = await fetch(api + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: 'Bearer ' + auth.access_token,
      'Content-Type': 'application/json',
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: r.status, data: await r.json() };
}
async function click(p, label, scope = '') {
  await p.waitForFunction(
    ({ label, scope }) =>
      [...document.querySelectorAll(scope + ' button')].some(
        (b) => b.textContent.trim() === label && b.getClientRects().length,
      ),
    { timeout: 15000 },
    { label, scope },
  );
  for (const b of await p.$$(scope + ' button'))
    if (
      await b.evaluate(
        (e, t) => e.textContent.trim() === t && e.getClientRects().length,
        label,
      )
    ) {
      await b.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      await b.click();
      return;
    }
}
async function shot(p, label) {
  for (const width of [390, 320]) {
    await p.setViewport({ width, height: 844, isMobile: true, hasTouch: true });
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      label + ' overflow ' + width,
    );
    await p.screenshot({ path: `output/qr-live-${label}-${width}.png` });
  }
  await p.setViewport({
    width: 390,
    height: 844,
    isMobile: true,
    hasTouch: true,
  });
}
async function clickSession(p) {
  await p.waitForFunction(
    (t) =>
      [...document.querySelectorAll('button')].some((b) =>
        b.textContent.includes(t),
      ),
    {},
    title,
  );
  for (const b of await p.$$('button'))
    if (
      await b.evaluate(
        (e, t) => e.textContent.includes(t) && e.getClientRects().length,
        title,
      )
    ) {
      await b.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      await b.click();
      return;
    }
}
const { PNG } = require('../node_modules/pngjs'),
  jsQR = require('../node_modules/jsqr');
async function regenerate(p) {
  const before = await p.$eval(
    'img[alt="Session check-in QR code"]',
    (e) => e.src,
  );
  await click(p, 'Generate new QR code', 'dialog');
  await p.waitForFunction(
    (src) => {
      const img = document.querySelector('img[alt="Session check-in QR code"]');
      return img && img.src !== src && img.complete;
    },
    {},
    before,
  );
}
async function decode(p, label) {
  const img = await p.waitForSelector('img[alt="Session check-in QR code"]');
  await img.evaluate((e) =>
    e.scrollIntoView({ block: 'center', behavior: 'instant' }),
  );
  await p.waitForFunction(() => {
    const e = document.querySelector('img[alt="Session check-in QR code"]');
    const r = e?.getBoundingClientRect();
    return e?.complete && r?.top >= 0 && r?.bottom <= innerHeight;
  });
  const png = PNG.sync.read(
    Buffer.from(await p.screenshot({ path: `output/qr-live-${label}.png` })),
  );
  const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  assert(decoded, 'Displayed QR must decode at phone width');
  const url = new URL(decoded.data);
  assert.equal(url.origin, 'https://playverified.app');
  assert.equal(url.pathname, '/check-in');
  assert.equal(url.search, '');
  return {
    url: decoded.data,
    code: new URLSearchParams(url.hash.slice(1)).get('code'),
  };
}
(async () => {
  await db.connect();
  let browser, eventId, last;
  try {
    const coach = await login('coach@test.com'),
      athlete = await login('athlete@test.com'),
      parent = await login('parent@test.com');
    const fixtures = (
      await db.query(
        "SELECT t.id,a.player_id FROM coach_teams t JOIN coach_player_accounts a ON a.team_id=t.id JOIN coach_team_players p ON p.id=a.player_id WHERE t.name=$1 AND t.coach_id=$2 AND a.user_id=$3 AND t.archived_at IS NULL AND p.status='active'",
        [fixtureName, coach.user.id, athlete.user.id],
      )
    ).rows;
    assert.equal(fixtures.length, 1);
    teamId = fixtures[0].id;
    playerId = fixtures[0].player_id;
    const today = dateAt(0);
    const created = await request(
      coach,
      `/coach-planning/teams/${teamId}/events`,
      {
        team_id: teamId,
        title,
        kind: 'practice',
        date: today,
        start_time: '00:00',
        end_time: '23:59',
        venue: 'Temporary QR integration test',
        notes:
          'Test-only session; removed automatically after checking QR attendance.',
      },
    );
    assert.equal(created.status, 201);
    const events = (
      await db.query(
        'SELECT id FROM coach_schedule_events WHERE team_id=$1 AND title=$2',
        [teamId, title],
      )
    ).rows;
    assert.equal(events.length, 1);
    eventId = events[0].id;
    browser = await puppeteer.launch({
      headless: true,
      executablePath: process.env.CHROME_PATH,
      args: ['--no-proxy-server'],
    });
    async function open(auth, path) {
      const context = await browser.createBrowserContext();
      const p = await context.newPage();
      last = p;
      await p.setViewport({
        width: 390,
        height: 844,
        isMobile: true,
        hasTouch: true,
      });
      if (auth)
        await p.evaluateOnNewDocument((a) => {
          localStorage.setItem('token', a.access_token);
          localStorage.setItem('user', JSON.stringify(a.user));
        }, auth);
      await p.goto(
        path.startsWith('https://') ? path : 'https://playverified.app' + path,
        { waitUntil: 'networkidle0' },
      );
      return p;
    }
    const cp = await open(coach, '/dashboard/coaches/schedule?team=' + teamId);
    await clickSession(cp);
    await click(cp, 'Show check-in QR code', 'dialog');
    const first = await decode(cp, 'code-390');
    await cp.setViewport({
      width: 320,
      height: 844,
      isMobile: true,
      hasTouch: true,
    });
    const small = await decode(cp, 'code-320');
    assert.equal(small.url, first.url);
    await shot(cp, 'coach-code');
    console.log(
      'PASS coach opens QR; displayed images decode at 390px and 320px',
    );
    const signedOut = await open(null, first.url);
    await signedOut.waitForFunction(() =>
      document.body.textContent.includes('Sign in to check in'),
    );
    assert.equal(new URL(signedOut.url()).hash, '');
    await shot(signedOut, 'signed-out');
    await signedOut.close();
    const ap = await open(athlete, first.url);
    await ap.waitForFunction(
      (t) => document.body.textContent.includes(t),
      {},
      title,
    );
    assert.equal(new URL(ap.url()).hash, '');
    assert.equal(
      (
        await db.query(
          'SELECT count(*)::int n FROM coach_session_attendance WHERE event_id=$1',
          [eventId],
        )
      ).rows[0].n,
      0,
      'Preview must not check in',
    );
    await shot(ap, 'athlete-preview');
    await ap.setViewport({
      width: 320,
      height: 844,
      isMobile: true,
      hasTouch: true,
    });
    await click(ap, 'I’m here — check in');
    await ap.waitForFunction(() =>
      document.body.textContent.includes('Your check-in has been recorded.'),
    );
    await shot(ap, 'athlete-confirmed');
    let rows = (
      await db.query(
        'SELECT status,method,user_id FROM coach_session_attendance WHERE event_id=$1',
        [eventId],
      )
    ).rows;
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, 'verified');
    assert.equal(rows[0].method, 'qr');
    assert.equal(rows[0].user_id, athlete.user.id);
    await cp.waitForFunction(
      () =>
        document
          .querySelector('dialog')
          ?.textContent.includes('Checked in by QR'),
      { timeout: 25000 },
    );
    await cp.waitForFunction(() =>
      document.querySelector('dialog')?.textContent.includes('1 attended /'),
    );
    await shot(cp, 'coach-register');
    console.log(
      'PASS athlete confirmed; live coach register refreshed and database records verified/qr',
    );
    await ap.click('a[href="/dashboard/athlete/activities#attendance"]');
    await ap.waitForFunction(
      (t) =>
        [...document.querySelectorAll('article')].some(
          (e) =>
            e.textContent.includes(t) &&
            e.textContent.includes('Checked in by QR'),
        ),
      {},
      title,
    );
    await shot(ap, 'athlete-attendance');
    assert.equal(
      (await request(athlete, '/team-hub/check-in', { code: first.code })).data
        .method,
      'qr',
    );
    assert.equal(
      (
        await db.query(
          'SELECT count(*)::int n FROM coach_session_attendance WHERE event_id=$1',
          [eventId],
        )
      ).rows[0].n,
      1,
    );
    assert.equal(
      (await request(parent, '/team-hub/check-in', { code: first.code }))
        .status,
      403,
    );
    last = cp;
    await regenerate(cp);
    const second = await decode(cp, 'replacement');
    assert(
      second.code !== first.code,
      'Regeneration must replace the check-in code',
    );
    assert.equal(
      (await request(athlete, '/team-hub/check-in', { code: first.code }))
        .status,
      400,
    );
    assert.equal(
      (
        await request(athlete, '/team-hub/check-in/preview', {
          code: second.code,
        })
      ).status,
      201,
    );
    console.log(
      'PASS repeated scan stays one record; parent cannot impersonate athlete; replacement invalidates old code',
    );
    await db.query(
      "UPDATE coach_session_codes SET expires_at=now()-interval '1 second' WHERE event_id=$1",
      [eventId],
    );
    const expired = await open(athlete, second.url);
    await expired.waitForFunction(() =>
      document.querySelector('[role=alert]')?.textContent.includes('expired'),
    );
    assert.equal(await expired.$('button[class*="primary"]'), null);
    assert.equal(
      (await request(athlete, '/team-hub/check-in', { code: second.code }))
        .status,
      400,
    );
    await shot(expired, 'expired');
    last = cp;
    await regenerate(cp);
    const third = await decode(cp, 'to-close');
    await click(cp, 'Close QR check-in', 'dialog');
    await cp.waitForFunction(
      () => !document.querySelector('img[alt="Session check-in QR code"]'),
    );
    assert.equal(
      (await request(athlete, '/team-hub/check-in', { code: third.code }))
        .status,
      400,
    );
    assert.equal(
      (
        await db.query(
          'SELECT count(*)::int n FROM coach_session_codes WHERE event_id=$1',
          [eventId],
        )
      ).rows[0].n,
      0,
    );
    console.log(
      'PASS expired and closed QR codes rejected; valid attendance preserved',
    );
  } catch (e) {
    if (last)
      await last
        .screenshot({ path: 'output/qr-live-failure.png' })
        .catch(() => {});
    throw e;
  } finally {
    if (browser) await browser.close();
    try {
      const removed = await db.query(
        'DELETE FROM coach_schedule_events WHERE team_id=$1 AND title=$2 RETURNING id',
        [teamId, title],
      );
      console.log('Cleaned up QR test sessions:', removed.rowCount);
      if (eventId) {
        for (const table of ['coach_session_attendance', 'coach_session_codes'])
          assert.equal(
            (
              await db.query(
                `SELECT count(*)::int n FROM ${table} WHERE event_id=$1`,
                [eventId],
              )
            ).rows[0].n,
            0,
          );
      }
    } finally {
      await db.end();
    }
  }
})().catch((e) => {
  console.error(e.stack);
  process.exitCode = 1;
});
