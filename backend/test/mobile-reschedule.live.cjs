// Opt-in test of deployed services. Run from the repository root. Creates one QR test session, then deletes it and cascading attendance/code records.
if (process.env.RUN_LIVE_RESCHEDULE_TEST !== '1')
  throw Error(
    'Set RUN_LIVE_RESCHEDULE_TEST=1 to authorize temporary live test data.',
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
  title = 'Mobile reschedule journey ' + Date.now(),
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
      path: `output/reschedule-live-${label}-${width}.png`,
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
  for (const b of await p.$$('button'))
    if (
      await b.evaluate(
        (e, t) =>
          e.textContent.trim() === 'View details' &&
          e.closest('section')?.textContent.includes(t),
        title,
      )
    ) {
      await b.evaluate((e) =>
        e.scrollIntoView({ block: 'center', behavior: 'instant' }),
      );
      await b.click();
      return;
    }
  throw Error('No visible session details action');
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
    const initial = {
      team_id: teamId,
      title,
      kind: 'practice',
      date: dateAt(1),
      start_time: '16:00',
      end_time: '17:00',
      venue: 'Test field A',
      notes: 'Temporary rescheduling test',
    };
    const updated = {
      ...initial,
      date: dateAt(2),
      start_time: '17:15',
      end_time: '18:15',
      venue: 'Test indoor court B',
    };
    assert.equal(
      (await request(coach, `/coach-planning/teams/${teamId}/events`, initial))
        .status,
      201,
    );
    eventId = (
      await db.query(
        'SELECT id FROM coach_schedule_events WHERE team_id=$1 AND title=$2',
        [teamId, title],
      )
    ).rows[0].id;
    assert.equal(
      (
        await request(athlete, `/team-hub/sessions/${eventId}/availability`, {
          status: 'going',
          note: 'Available at the original time',
        })
      ).status,
      201,
    );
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
      await p.goto('https://playverified.app' + path, {
        waitUntil: 'networkidle0',
      });
      return p;
    }
    async function month(p, date) {
      await p.waitForSelector('input[type=month]');
      await set(p, 'input[type=month]', date.slice(0, 7));
    }
    const ac = await open(athlete, '/dashboard/athlete/calendar');
    await month(ac, initial.date);
    await clickSession(ac);
    await ac.waitForSelector('dialog[open]');
    const pc = await open(
      parent,
      '/dashboard/parents/calendar?child=' + athlete.user.id,
    );
    await month(pc, initial.date);
    await clickSession(pc);
    await pc.waitForSelector('dialog[open]');
    const cp = await open(coach, '/dashboard/coaches/schedule?team=' + teamId);
    await month(cp, initial.date);
    await clickSession(cp);
    await click(cp, 'Session details', 'dialog');
    await set(cp, 'dialog input[type=date]', updated.date);
    const times = await cp.$$('dialog input[type=time]');
    for (const [i, el] of times.entries())
      await el.evaluate(
        (e, v) => {
          Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            'value',
          ).set.call(e, v);
          e.dispatchEvent(new Event('input', { bubbles: true }));
          e.dispatchEvent(new Event('change', { bubbles: true }));
        },
        i ? updated.end_time : updated.start_time,
      );
    await set(
      cp,
      'dialog input[placeholder="Where is the team meeting?"]',
      updated.venue,
    );
    await shot(cp, 'coach-edit');
    await cp.setViewport({
      width: 320,
      height: 844,
      isMobile: true,
      hasTouch: true,
    });
    await click(cp, 'Save changes', 'dialog');
    await cp.waitForFunction(() => !document.querySelector('dialog[open]'));
    const [saved] = (
      await db.query(
        "SELECT to_char(date,'YYYY-MM-DD') date,to_char(start_time,'HH24:MI') start_time,to_char(end_time,'HH24:MI') end_time,venue FROM coach_schedule_events WHERE id=$1",
        [eventId],
      )
    ).rows;
    for (const key of ['date', 'start_time', 'end_time', 'venue'])
      assert.equal(saved[key], updated[key]);
    console.log('PASS coach mobile edit persists date, time and venue');
    assert.equal(
      (await request(athlete, `/team-hub/sessions/${eventId}/availability`))
        .data.response.status,
      'needs_confirmation',
    );
    const posts = (
      await db.query(
        'SELECT id,body,category FROM coach_team_posts WHERE event_id=$1',
        [eventId],
      )
    ).rows;
    if (posts.length !== 1)
      failures.push(
        'Reschedule must publish one Team Feed update; found ' + posts.length,
      );
    else {
      assert.equal(posts[0].category, 'session_update');
      for (const value of [
        initial.date,
        updated.date,
        initial.start_time,
        updated.start_time,
        initial.venue,
        updated.venue,
      ])
        assert(
          posts[0].body.includes(value),
          'Feed update must include ' + value,
        );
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
          ({ title, venue }) =>
            [...document.querySelectorAll('article')].some(
              (e) =>
                e.textContent.includes(title) && e.textContent.includes(venue),
            ),
          {},
          { title, venue: updated.venue },
        );
        await shot(p, label);
      }
      console.log('PASS both feeds display the rescheduling announcement');
    }
    for (const [p, label] of [
      [ac, 'athlete-calendar'],
      [pc, 'parent-calendar'],
    ]) {
      last = p;
      if (initial.date.slice(0, 7) !== updated.date.slice(0, 7)) {
        await p.reload({ waitUntil: 'networkidle0' });
        await month(p, updated.date);
        await clickSession(p);
      }
      await p.waitForFunction(
        (v) => {
          const d = document.querySelector('dialog[open]');
          return (
            d?.textContent.includes(v.venue) &&
            d.textContent.includes(v.start_time) &&
            d.textContent.includes(v.end_time) &&
            d.textContent.includes(
              new Date(v.date + 'T12:00:00Z').toLocaleDateString('en-ZA', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
                timeZone: 'UTC',
              }),
            )
          );
        },
        { timeout: 70000 },
        updated,
      );
      await p.waitForFunction(
        () =>
          document
            .querySelector('dialog[open]')
            ?.textContent.includes('Confirm new time'),
        { timeout: 15000 },
      );
      await shot(p, label);
      console.log(
        'PASS ' +
          label +
          ' reflects the new date, time, venue and reconfirmation status',
      );
    }
    if (
      !(await ac.$eval('dialog', (e) =>
        e.textContent.includes('Confirm new time'),
      ))
    )
      failures.push(
        'Open athlete dialog retains old availability instead of requesting reconfirmation',
      );
    const res = await fetch(
      api + `/coach-planning/teams/${teamId}/events/${eventId}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: 'Bearer ' + coach.access_token,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(updated),
      },
    );
    assert(res.ok);
    const finalCount = (
      await db.query(
        'SELECT count(*)::int n FROM coach_team_posts WHERE event_id=$1',
        [eventId],
      )
    ).rows[0].n;
    assert.equal(
      finalCount,
      posts.length,
      'Saving unchanged details must not duplicate announcements',
    );
    assert.deepEqual(failures, []);
  } catch (e) {
    if (last)
      await last
        .screenshot({ path: 'output/reschedule-live-failure.png' })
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
      console.log('Cleaned up rescheduling test sessions:', removed.rowCount);
      if (eventId)
        for (const table of ['coach_team_posts', 'session_availability'])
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
