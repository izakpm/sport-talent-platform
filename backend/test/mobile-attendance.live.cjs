// Opt-in test of deployed services. Run from the repository root. Creates one session, then deletes it and cascading attendance records.
if (process.env.RUN_LIVE_ATTENDANCE_TEST !== '1')
  throw Error(
    'Set RUN_LIVE_ATTENDANCE_TEST=1 to authorize temporary live test data.',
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
  title = 'Mobile attendance journey ' + Date.now(),
  fixtureName = process.env.TEST_TEAM_NAME || 'QA Rugby U18 — November 2026';
let teamId, playerId;
const dateAt = (offset) =>
  new Date(Date.now() + offset * 86400000).toLocaleDateString('en-CA', {
    timeZone: 'Africa/Johannesburg',
  });
const future = dateAt(1),
  past = dateAt(-1);
async function month(p, date) {
  await p.waitForSelector('input[type=month]');
  await set(p, 'input[type=month]', date.slice(0, 7));
}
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
async function set(p, selector, value) {
  await p.$eval(
    selector,
    (e, v) => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      ).set.call(e, v);
      e.dispatchEvent(new Event('input', { bubbles: true }));
      e.dispatchEvent(new Event('change', { bubbles: true }));
    },
    value,
  );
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
    await p.screenshot({ path: `output/session-live-${label}-${width}.png` });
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
async function rowButton(p, label) {
  for (const row of await p.$$('article'))
    if (await row.evaluate((e, t) => e.textContent.includes(t), title)) {
      for (const b of await row.$$('button'))
        if (await b.evaluate((e, t) => e.textContent.trim() === t, label)) {
          await b.evaluate((e) => e.scrollIntoView({ block: 'center' }));
          await b.click();
          return;
        }
    }
  throw Error('Missing row action ' + label);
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
    assert.equal(
      fixtures.length,
      1,
      'Select exactly one existing linked test team',
    );
    teamId = fixtures[0].id;
    playerId = fixtures[0].player_id;
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int n FROM guardian_links WHERE guardian_id=$1 AND child_id=$2 AND status='accepted' AND mode='view'",
          [parent.user.id, athlete.user.id],
        )
      ).rows[0].n,
      1,
      'Expected existing view-only test parent',
    );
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
      await p.evaluateOnNewDocument((a) => {
        localStorage.setItem('token', a.access_token);
        localStorage.setItem('user', JSON.stringify(a.user));
      }, auth);
      await p.goto('https://playverified.app' + path, {
        waitUntil: 'networkidle0',
      });
      return p;
    }
    const cp = await open(coach, '/dashboard/coaches/schedule?team=' + teamId);
    await month(cp, future);
    await click(cp, '+ Add session');
    await cp.waitForSelector('dialog[open] form');
    await set(cp, 'dialog input:not([type])', title);
    await cp.select('dialog select', teamId);
    await set(cp, 'dialog input[type=date]', future);
    const times = await cp.$$('dialog input[type=time]');
    for (let i = 0; i < times.length; i++)
      await times[i].evaluate(
        (e, v) => {
          Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            'value',
          ).set.call(e, v);
          e.dispatchEvent(new Event('input', { bubbles: true }));
          e.dispatchEvent(new Event('change', { bubbles: true }));
        },
        i ? '17:00' : '16:00',
      );
    await shot(cp, 'create');
    await click(cp, 'Add session', 'dialog');
    await cp.waitForFunction(() => !document.querySelector('dialog[open]'));
    const events = (
      await db.query(
        'SELECT id FROM coach_schedule_events WHERE team_id=$1 AND title=$2',
        [teamId, title],
      )
    ).rows;
    assert.equal(events.length, 1);
    eventId = events[0].id;
    console.log('PASS coach mobile creation persisted one session');
    for (const [auth, path, name] of [
      [athlete, '/dashboard/athlete/calendar', 'athlete-calendar'],
      [
        parent,
        '/dashboard/parents/calendar?child=' + athlete.user.id,
        'parent-calendar',
      ],
    ]) {
      const p = await open(auth, path);
      await month(p, future);
      await p.waitForFunction(
        (t) => document.body.textContent.includes(t),
        {},
        title,
      );
      await shot(p, name);
    }
    assert.equal(
      (
        await request(athlete, `/team-hub/sessions/${eventId}/request`, {
          note: 'Future guard test',
        })
      ).status,
      409,
    );
    console.log('PASS both live calendars and future attendance guard');
    last = cp;
    await clickSession(cp);
    await click(cp, 'Session details', 'dialog');
    await set(cp, 'dialog input[type=date]', past);
    await click(cp, 'Save changes', 'dialog');
    await cp.waitForFunction(() => !document.querySelector('dialog[open]'));
    console.log('PASS coach mobile session reschedule');
    const ap = await open(athlete, '/dashboard/athlete/activities#attendance');
    await month(ap, past);
    await ap.setViewport({
      width: 320,
      height: 844,
      isMobile: true,
      hasTouch: true,
    });
    await ap.waitForFunction(
      (t) => document.body.textContent.includes(t),
      {},
      title,
    );
    await rowButton(ap, 'Request verification');
    await ap.type(
      'dialog textarea',
      'Attended the full practice. Mobile integration test.',
    );
    await shot(ap, 'request');
    await ap.setViewport({
      width: 320,
      height: 844,
      isMobile: true,
      hasTouch: true,
    });
    await click(ap, 'Send request', 'dialog');
    await ap.waitForFunction(() => !document.querySelector('dialog[open]'));
    assert.equal(
      (
        await db.query(
          'SELECT status FROM coach_session_attendance WHERE event_id=$1',
          [eventId],
        )
      ).rows[0].status,
      'pending',
    );
    console.log('PASS athlete request persisted as pending');
    const denied = await request(
      athlete,
      `/team-hub/sessions/${eventId}/players/${playerId}`,
      { status: 'verified' },
    );
    assert.equal(denied.status, 403);
    const vp = await open(coach, '/dashboard/coaches/verification');
    await vp.waitForFunction(
      (t) => document.body.textContent.includes(t),
      {},
      title,
    );
    await shot(vp, 'coach-review');
    await vp.setViewport({
      width: 320,
      height: 844,
      isMobile: true,
      hasTouch: true,
    });
    await rowButton(vp, 'Verify attendance');
    await vp.waitForFunction(() =>
      document.body.textContent.includes('attendance verified'),
    );
    const rows = (
      await db.query(
        'SELECT status,reviewed_by FROM coach_session_attendance WHERE event_id=$1',
        [eventId],
      )
    ).rows;
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, 'verified');
    assert.equal(rows[0].reviewed_by, coach.user.id);
    console.log(
      'PASS coach approval persisted once; athlete cannot self-verify',
    );
    for (const [auth, path, name] of [
      [athlete, '/dashboard/athlete/activities#attendance', 'athlete-verified'],
    ]) {
      const p = await open(auth, path);
      await month(p, past);
      await p.waitForFunction(
        (t) =>
          [...document.querySelectorAll('article,section')].some(
            (e) =>
              e.textContent.includes(t) &&
              /Verified|verified/.test(e.textContent),
          ),
        {},
        title,
      );
      await shot(p, name);
    }
    const pp = await open(
      parent,
      '/dashboard/parents/activities?child=' + athlete.user.id,
    );
    await click(pp, 'Team attendance');
    await pp.waitForFunction(() =>
      document.body.textContent.includes('Their private training log'),
    );
    assert(
      !(await pp.$eval('body', (e, t) => e.textContent.includes(t), title)),
      'View-only parent must not receive private activities',
    );
    console.log(
      'PASS complete live mobile session, calendars, request and approval journey; existing parent privacy boundary preserved',
    );
  } catch (e) {
    if (last) {
      await last
        .screenshot({ path: 'output/session-live-failure.png' })
        .catch(() => {});
    }
    throw e;
  } finally {
    if (browser) await browser.close();
    const removed = await db.query(
      'DELETE FROM coach_schedule_events WHERE team_id=$1 AND title=$2 RETURNING id',
      [teamId, title],
    );
    console.log('Cleaned up test sessions:', removed.rowCount);
    if (eventId)
      assert.equal(
        (
          await db.query(
            'SELECT count(*)::int n FROM coach_session_attendance WHERE event_id=$1',
            [eventId],
          )
        ).rows[0].n,
        0,
        'Attendance cleanup',
      );
    await db.end();
  }
})().catch((e) => {
  console.error(e.stack);
  process.exitCode = 1;
});
