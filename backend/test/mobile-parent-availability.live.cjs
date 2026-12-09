// Opt-in test of deployed services. Run from the repository root. Creates one availability test session, then deletes its announcement and session records.
if (process.env.RUN_LIVE_PARENT_AVAILABILITY_TEST !== '1')
  throw Error(
    'Set RUN_LIVE_PARENT_AVAILABILITY_TEST=1 to authorize temporary live test data.',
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
  title = 'Mobile parent availability journey ' + Date.now(),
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
      ...(auth.childId ? { 'X-Athlete-Id': auth.childId } : {}),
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
      path: `output/parent-availability-live-${label}-${width}.png`,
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
  try {
    const coach = await login('coach@test.com'),
      parent = await login('parent@test.com');
    const children = (
      await db.query(
        "SELECT DISTINCT u.id FROM guardian_links l JOIN users u ON u.id=l.child_id JOIN coach_player_accounts a ON a.user_id=u.id JOIN coach_teams t ON t.id=a.team_id WHERE l.guardian_id=$1 AND l.mode='managed' AND l.status='accepted' AND t.name=$2 AND t.coach_id=$3 AND t.archived_at IS NULL",
        [parent.user.id, fixtureName, coach.user.id],
      )
    ).rows;
    assert.equal(children.length, 1, 'Exactly one existing managed test child');
    const childId = children[0].id;
    const managed = { ...parent, childId };
    const fixtures = (
      await db.query(
        "SELECT t.id,a.player_id FROM coach_teams t JOIN coach_player_accounts a ON a.team_id=t.id JOIN coach_team_players p ON p.id=a.player_id WHERE t.name=$1 AND t.coach_id=$2 AND a.user_id=$3 AND t.archived_at IS NULL AND p.status='active'",
        [fixtureName, coach.user.id, childId],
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
      venue: 'Temporary availability test',
      notes: 'Removed after testing',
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
    await request(managed, `/team-hub/sessions/${eventId}/availability`, {
      status: 'going',
      note: 'Original time works',
    });
    const updated = { ...initial, start_time: '17:00', end_time: '18:00' };
    assert(
      (
        await fetch(api + `/coach-planning/teams/${teamId}/events/${eventId}`, {
          method: 'PATCH',
          headers: {
            Authorization: 'Bearer ' + coach.access_token,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(updated),
        })
      ).ok,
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
      await p.waitForSelector('input[type=month]');
      await set(p, 'input[type=month]', initial.date.slice(0, 7));
      await clickSession(p);
      await p.waitForSelector('dialog[open]');
      return p;
    }
    const ap = await open(
      parent,
      '/dashboard/parents/calendar?child=' + childId,
    );
    await ap.waitForFunction(() =>
      document
        .querySelector('dialog')
        ?.textContent.includes('Confirm new time'),
    );
    const pp = await open(
      parent,
      '/dashboard/parents/calendar?child=' + childId,
    );
    await pp.waitForFunction(() =>
      document
        .querySelector('dialog')
        ?.textContent.includes('Confirm new time'),
    );
    const cp = await open(coach, '/dashboard/coaches/schedule?team=' + teamId);
    await click(cp, 'Availability', 'dialog');
    await cp.waitForSelector('dialog [data-status="needs_confirmation"]');
    console.log('PASS managing parent and coach show reconfirmation required');
    for (const status of ['going', 'maybe', 'unavailable']) {
      last = ap;
      const note = 'Parent mobile response: ' + status;
      await ap.setViewport({
        width: 320,
        height: 844,
        isMobile: true,
        hasTouch: true,
      });
      await ap.select('dialog select', status);
      await ap.$eval(
        'dialog textarea',
        (e, value) => {
          Object.getOwnPropertyDescriptor(
            HTMLTextAreaElement.prototype,
            'value',
          ).set.call(e, value);
          e.dispatchEvent(new Event('input', { bubbles: true }));
        },
        note,
      );
      await click(ap, 'Save availability', 'dialog');
      await ap.waitForFunction(() =>
        document
          .querySelector('dialog')
          ?.textContent.includes('Availability saved.'),
      );
      const response = (
        await request(managed, `/team-hub/sessions/${eventId}/availability`)
      ).data.response;
      assert.equal(response.status, status);
      assert.equal(response.note, note);
      const [stored] = (
        await db.query(
          'SELECT actor_id,status,session_date::text,start_time::text FROM session_availability WHERE event_id=$1 AND user_id=$2',
          [eventId, childId],
        )
      ).rows;
      assert.equal(stored.actor_id, parent.user.id);
      assert.equal(response.by_parent, true);
      assert.equal(stored.session_date, updated.date);
      assert.equal(stored.start_time, '17:00:00');
      await cp.waitForFunction(
        ({ status, note }) =>
          [...document.querySelectorAll('dialog li')].some(
            (e) =>
              e.textContent.includes(note) &&
              e.textContent.includes('Responded by parent') &&
              e.querySelector(`[data-status="${status}"]`),
          ),
        { timeout: 25000 },
        { status, note },
      );
      await pp.waitForFunction(
        (note) => document.querySelector('dialog')?.textContent.includes(note),
        { timeout: 25000 },
        note,
      );
      const current = (
        await request(coach, `/team-hub/sessions/${eventId}/availability`)
      ).data;
      assert.equal(
        current.players.find((p) => p.id === playerId).status,
        status,
      );
      assert.equal(current.counts[status], 1);
      assert.equal(current.counts.needs_confirmation || 0, 0);
      await shot(ap, 'managed-child-' + status);
      await shot(cp, 'coach-' + status);
      await shot(pp, 'parent-' + status);
      console.log(
        'PASS ' +
          status +
          ': mobile save, coach counts and open parent details agree',
      );
    }
    assert.equal(
      (
        await db.query(
          'SELECT count(*)::int n FROM session_availability WHERE event_id=$1 AND user_id=$2',
          [eventId, childId],
        )
      ).rows[0].n,
      1,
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
    console.log(
      'PASS responses remain one availability record, not attendance; parent attribution preserved',
    );
  } catch (e) {
    if (last)
      await last
        .screenshot({ path: 'output/parent-availability-live-failure.png' })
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
      console.log('Cleaned up availability test sessions:', removed.rowCount);
      if (eventId) {
        for (const table of ['session_availability', 'coach_team_posts']) {
          const remaining = await db.query(
            `SELECT count(*)::int n FROM ${table} WHERE event_id=$1`,
            [eventId],
          );
          assert.equal(remaining.rows[0].n, 0, `${table} test data cleaned up`);
        }
      }
    } finally {
      await db.end();
    }
  }
})().catch((e) => {
  console.error(e.stack);
  process.exitCode = 1;
});
