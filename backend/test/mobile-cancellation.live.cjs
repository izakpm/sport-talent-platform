// Opt-in test of deployed services. Run from the repository root. Creates one QR test session, then deletes it and cascading attendance/code records.
if (process.env.RUN_LIVE_CANCELLATION_TEST !== '1')
  throw Error(
    'Set RUN_LIVE_CANCELLATION_TEST=1 to authorize temporary live test data.',
  );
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
  title = 'Mobile cancellation journey ' + Date.now(),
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
    await p.screenshot({
      path: `output/cancellation-live-${label}-${width}.png`,
    });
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
(async () => {
  await db.connect();
  let browser, eventId, last;
  const failures = [];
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
    const reason =
      'Practice cancelled due to a waterlogged field. Do not travel to training.';
    assert.equal(
      (
        await request(coach, `/coach-planning/teams/${teamId}/events`, {
          team_id: teamId,
          title,
          kind: 'practice',
          date: dateAt(0),
          start_time: '00:00',
          end_time: '23:59',
          venue: 'Temporary cancellation test',
          notes: 'Temporary test session',
        })
      ).status,
      201,
    );
    eventId = (
      await db.query(
        'SELECT id FROM coach_schedule_events WHERE team_id=$1 AND title=$2',
        [teamId, title],
      )
    ).rows[0].id;
    const issued = await request(
      coach,
      `/team-hub/sessions/${eventId}/code`,
      {},
    );
    assert.equal(issued.status, 201);
    const code = new URLSearchParams(
      new URL(issued.data.url).hash.slice(1),
    ).get('code');
    browser = await puppeteer.launch({
      headless: true,
      executablePath: process.env.CHROME_PATH,
      args: [
        '--no-proxy-server',
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
      ],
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
      await p.evaluateOnNewDocument((a) => {
        localStorage.setItem('token', a.access_token);
        localStorage.setItem('user', JSON.stringify(a.user));
      }, auth);
      await p.goto(
        path.startsWith('https://')
          ? path
          : (process.env.TEST_FRONTEND_URL || 'https://playverified.app') +
              path,
        { waitUntil: 'networkidle0' },
      );
      return p;
    }
    const ac = await open(athlete, '/dashboard/athlete/calendar');
    await clickSession(ac);
    const pc = await open(
      parent,
      '/dashboard/parents/calendar?child=' + athlete.user.id,
    );
    await clickSession(pc);
    const scan = await open(athlete, issued.data.url);
    await scan.waitForFunction(() =>
      document.body.textContent.includes('I’m here — check in'),
    );
    const cp = await open(coach, '/dashboard/coaches/schedule?team=' + teamId);
    await clickSession(cp);
    await click(cp, 'Cancel this session and notify the team', 'dialog');
    await cp.type('dialog textarea', reason);
    await shot(cp, 'coach-confirm');
    await cp.setViewport({
      width: 320,
      height: 844,
      isMobile: true,
      hasTouch: true,
    });
    await click(cp, 'Cancel session & notify team', 'dialog');
    await cp.waitForFunction(() => !document.querySelector('dialog[open]'));
    assert.equal(
      (
        await db.query(
          'SELECT cancelled FROM coach_schedule_events WHERE id=$1',
          [eventId],
        )
      ).rows[0].cancelled,
      true,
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
      'PASS mobile coach cancellation; session cancelled and QR revoked',
    );
    await click(scan, 'I’m here — check in');
    await scan.waitForFunction(() =>
      document
        .querySelector('[role=alert]')
        ?.textContent.includes('expired or was closed'),
    );
    assert.equal(
      (await request(athlete, `/team-hub/sessions/${eventId}/request`, {}))
        .status,
      409,
    );
    assert.equal(
      (await request(coach, `/team-hub/sessions/${eventId}/code`, {})).status,
      409,
    );
    assert.equal(
      (
        await request(
          coach,
          `/team-hub/sessions/${eventId}/players/${playerId}`,
          { status: 'verified' },
        )
      ).status,
      409,
    );
    assert.equal(
      (
        await db.query(
          'SELECT count(*)::int n FROM coach_session_attendance WHERE event_id=$1',
          [eventId],
        )
      ).rows[0].n,
      0,
    );
    await shot(scan, 'blocked-checkin');
    console.log(
      'PASS stale check-in blocked, manual verification and code generation blocked; no attendance recorded',
    );
    await request(coach, `/team-hub/sessions/${eventId}/cancel`, { reason });
    const posts = (
      await db.query(
        'SELECT id,body FROM coach_team_posts WHERE team_id=$1 AND event_id=$2',
        [teamId, eventId],
      )
    ).rows;
    assert.equal(posts.length, 1);
    assert(posts[0].body.includes(reason));
    for (const [auth, path, label] of [
      [athlete, '/dashboard/athlete/feed', 'athlete-feed'],
      [
        parent,
        '/dashboard/parents/feed?child=' + athlete.user.id,
        'parent-feed',
      ],
    ]) {
      const p = await open(auth, path);
      await p.waitForFunction(
        ({ title, reason }) =>
          [...document.querySelectorAll('article')].some(
            (e) =>
              e.textContent.includes(title) && e.textContent.includes(reason),
          ),
        {},
        { title, reason },
      );
      await p.evaluate(
        (t) =>
          [...document.querySelectorAll('article')]
            .find((e) => e.textContent.includes(t))
            .scrollIntoView({ block: 'center', behavior: 'instant' }),
        title,
      );
      await shot(p, label);
    }
    console.log(
      'PASS both Team Feeds show one cancellation with the coach message',
    );
    for (const [p, label, phrase] of [
      [ac, 'athlete-calendar', 'Cancelled — this session is not taking place'],
      [pc, 'parent-calendar', 'This session has been cancelled.'],
    ]) {
      last = p;
      try {
        await p.waitForFunction(
          (text) =>
            document.querySelector('dialog[open]')?.textContent.includes(text),
          { timeout: 70000 },
          phrase,
        );
        await shot(p, label);
        console.log('PASS open ' + label + ' details refreshed automatically');
      } catch (e) {
        await shot(p, label + '-stale');
        failures.push(label + ' open details failed to reflect cancellation');
      }
    }
    assert.deepEqual(failures, []);
  } catch (e) {
    if (last)
      await last
        .screenshot({ path: 'output/cancellation-live-failure.png' })
        .catch(() => {});
    throw e;
  } finally {
    if (browser) await browser.close();
    try {
      await db.query(
        'DELETE FROM coach_team_posts WHERE team_id=$1 AND event_id=$2',
        [teamId, eventId],
      );
      const removed = await db.query(
        'DELETE FROM coach_schedule_events WHERE team_id=$1 AND title=$2 RETURNING id',
        [teamId, title],
      );
      console.log('Cleaned up cancellation test sessions:', removed.rowCount);
      if (eventId)
        for (const table of [
          'coach_session_attendance',
          'coach_session_codes',
          'coach_team_posts',
        ])
          assert.equal(
            (
              await db.query(
                `SELECT count(*)::int n FROM ${table} WHERE event_id=$1`,
                [eventId],
              )
            ).rows[0].n,
            0,
          );
    } finally {
      await db.end();
    }
  }
})().catch((e) => {
  console.error(e.stack);
  process.exitCode = 1;
});
