// Opt-in test of deployed services. Run from the repository root. Creates one availability test session, then deletes its announcement and session records.
if (process.env.RUN_LIVE_SIBLING_AVAILABILITY_TEST !== '1')
  throw Error(
    'Set RUN_LIVE_SIBLING_AVAILABILITY_TEST=1 to authorize temporary live test data.',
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
  title = 'Mobile sibling availability journey ' + Date.now(),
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
      await b.evaluate((e) =>
        e.scrollIntoView({ block: 'center', behavior: 'instant' }),
      );
      await b.click();
      return;
    }
}
async function shot(p, label) {
  for (const width of [390, 320]) {
    await p.setViewport({ width, height: 844, isMobile: true, hasTouch: true });
    assert(
      await p.evaluate(
        () =>
          document.documentElement.scrollWidth <=
            document.documentElement.clientWidth + 1 &&
          innerWidth <= document.documentElement.clientWidth + 1,
      ),
      label + ' overflow ' + width,
    );
    await p.screenshot({
      path: `output/sibling-availability-live-${label}-${width}.png`,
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
        (e, t) =>
          e.textContent.includes(t) &&
          e.getBoundingClientRect().width > 1 &&
          e.getBoundingClientRect().height > 1 &&
          getComputedStyle(e).visibility !== 'hidden',
        title,
      )
    ) {
      await b.evaluate((e) =>
        e.scrollIntoView({ block: 'center', behavior: 'instant' }),
      );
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
  let browser, eventId, last, temporaryChildId, temporaryPlayerId;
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
    const fixtures = (
      await db.query(
        "SELECT t.id,a.player_id FROM coach_teams t JOIN coach_player_accounts a ON a.team_id=t.id JOIN coach_team_players p ON p.id=a.player_id WHERE t.name=$1 AND t.coach_id=$2 AND a.user_id=$3 AND t.archived_at IS NULL AND p.status='active'",
        [fixtureName, coach.user.id, childId],
      )
    ).rows;
    assert.equal(fixtures.length, 1);
    teamId = fixtures[0].id;
    playerId = fixtures[0].player_id;
    await db.query('BEGIN');
    try {
      temporaryChildId = (
        await db.query(
          "INSERT INTO users(email,password_hash,role,status,first_name,last_name,date_of_birth) VALUES(NULL,'!managed:temporary-availability-test','ATHLETE','ACTIVE','QA Sibling',$1,'2015-07-29') RETURNING id",
          [title],
        )
      ).rows[0].id;
      await db.query(
        "INSERT INTO athlete_profiles(user_id,profile_visibility) VALUES($1,'PRIVATE')",
        [temporaryChildId],
      );
      await db.query(
        "INSERT INTO guardian_links(guardian_id,child_id,mode,status) VALUES($1,$2,'managed','accepted')",
        [parent.user.id, temporaryChildId],
      );
      temporaryPlayerId = (
        await db.query(
          "INSERT INTO coach_team_players(team_id,first_name,last_name,status) VALUES($1,'QA Sibling',$2,'active') RETURNING id",
          [teamId, title],
        )
      ).rows[0].id;
      await db.query(
        'INSERT INTO coach_player_accounts(player_id,team_id,user_id) VALUES($1,$2,$3)',
        [temporaryPlayerId, teamId, temporaryChildId],
      );
      await db.query('COMMIT');
    } catch (e) {
      await db.query('ROLLBACK');
      throw e;
    }
    const childName = (
      await db.query('SELECT first_name,last_name FROM users WHERE id=$1', [
        childId,
      ])
    ).rows[0];
    const subjects = [
      {
        id: childId,
        playerId,
        name: childName.first_name + ' ' + childName.last_name,
      },
      {
        id: temporaryChildId,
        playerId: temporaryPlayerId,
        name: 'QA Sibling ' + title,
      },
    ];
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
    for (const child of subjects) {
      const original = await request(
        { ...parent, childId: child.id },
        `/team-hub/sessions/${eventId}/availability`,
        { status: 'going', note: 'Original time works' },
      );
      assert.equal(original.status, 201);
    }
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
      assert(
        await p.evaluate(
          () =>
            document.documentElement.scrollWidth <=
              document.documentElement.clientWidth + 1 &&
            innerWidth <= document.documentElement.clientWidth + 1,
        ),
        'Calendar fits mobile viewport with long child names',
      );
      await clickSession(p);
      await p.waitForSelector('dialog[open]');
      return p;
    }
    const ap = await open(parent, '/dashboard/parents/calendar');
    const cp = await open(coach, '/dashboard/coaches/schedule?team=' + teamId);
    await click(cp, 'Availability', 'dialog');
    await ap.waitForFunction(
      () =>
        [...document.querySelectorAll('dialog section[aria-label]')].filter(
          (e) => e.textContent.includes('Confirm new time'),
        ).length === 2,
    );
    console.log(
      'PASS All children view shows separate reconfirmation forms for both children',
    );
    const scope = (child) =>
      'dialog section[aria-label=' +
      JSON.stringify(child.name + ' availability') +
      ']';
    const expected = new Map(
      subjects.map((c) => [
        c.id,
        { status: 'needs_confirmation', note: 'Original time works' },
      ]),
    );
    async function edit(child, status, note) {
      await ap.select(scope(child) + ' select', status);
      await ap.$eval(
        scope(child) + ' textarea',
        (e, value) => {
          Object.getOwnPropertyDescriptor(
            HTMLTextAreaElement.prototype,
            'value',
          ).set.call(e, value);
          e.dispatchEvent(new Event('input', { bubbles: true }));
        },
        note,
      );
    }
    async function verify() {
      const rows = (
        await db.query(
          'SELECT user_id,actor_id,status,note,session_date::text,start_time::text FROM session_availability WHERE event_id=$1',
          [eventId],
        )
      ).rows;
      assert.equal(rows.length, 2);
      const current = (
        await request(coach, `/team-hub/sessions/${eventId}/availability`)
      ).data;
      for (const child of subjects) {
        const e = expected.get(child.id),
          row = rows.find((r) => r.user_id === child.id),
          player = current.players.find((p) => p.id === child.playerId);
        assert.equal(row.actor_id, parent.user.id);
        assert.equal(row.note, e.note);
        assert.equal(player.status, e.status);
        assert.equal(player.note, e.note);
        assert.equal(player.by_parent, true);
        if (e.status !== 'needs_confirmation') {
          assert.equal(row.status, e.status);
          assert.equal(row.start_time, '17:00:00');
          assert.equal(row.session_date, updated.date);
        }
        await cp.waitForFunction(
          ({ name, status, note }) =>
            [...document.querySelectorAll('dialog li')].some(
              (e) =>
                e.querySelector('strong')?.textContent.trim() === name &&
                e.textContent.includes(note) &&
                e.textContent.includes('Responded by parent') &&
                e.querySelector('[data-status="' + status + '"]'),
            ),
          { timeout: 25000 },
          { name: child.name, ...e },
        );
      }
      for (const status of [
        'going',
        'maybe',
        'unavailable',
        'needs_confirmation',
      ]) {
        assert.equal(
          current.counts[status] || 0,
          [...expected.values()].filter((e) => e.status === status).length,
        );
      }
    }
    async function save(child, status, note) {
      await edit(child, status, note);
      await click(ap, 'Save availability', scope(child));
      await ap.waitForFunction(
        (selector) =>
          document
            .querySelector(selector)
            ?.textContent.includes('Availability saved.'),
        {},
        scope(child),
      );
      expected.set(child.id, { status, note });
      await verify();
    }
    await ap.setViewport({
      width: 320,
      height: 844,
      isMobile: true,
      hasTouch: true,
    });
    await edit(subjects[1], 'unavailable', 'Sibling has another commitment');
    await save(subjects[0], 'going', 'First child has transport');
    assert.equal(
      await ap.$eval(scope(subjects[1]) + ' select', (e) => e.value),
      'unavailable',
    );
    assert.equal(
      await ap.$eval(scope(subjects[1]) + ' textarea', (e) => e.value),
      'Sibling has another commitment',
    );
    console.log(
      'PASS saving first child preserves sibling draft and original stored response',
    );
    await save(subjects[1], 'unavailable', 'Sibling has another commitment');
    await shot(ap, 'different-responses');
    await shot(cp, 'coach-different-responses');
    console.log(
      'PASS coach sees Going and Cannot attend separately with correct notes and parent attribution',
    );
    await ap.setViewport({
      width: 320,
      height: 844,
      isMobile: true,
      hasTouch: true,
    });
    await save(subjects[0], 'maybe', 'First child waiting for transport');
    await save(subjects[1], 'going', 'Sibling can now attend');
    console.log('PASS changing each child leaves the other response unchanged');
    // Reopen filtered calendars to ensure each child gets only their own saved form.
    for (const child of subjects) {
      await ap.goto(
        'https://playverified.app/dashboard/parents/calendar?child=' + child.id,
        { waitUntil: 'networkidle0' },
      );
      await ap.waitForSelector('input[type=month]');
      await set(ap, 'input[type=month]', initial.date.slice(0, 7));
      await clickSession(ap);
      await ap.waitForSelector('dialog[open]');
      await ap.waitForSelector(scope(child) + ' select');
      assert.equal(
        await ap.$$eval('dialog section[aria-label] select', (es) => es.length),
        1,
      );
      assert.equal(
        await ap.$eval(scope(child) + ' select', (e) => e.value),
        expected.get(child.id).status,
      );
      assert.equal(
        await ap.$eval(scope(child) + ' textarea', (e) => e.value),
        expected.get(child.id).note,
      );
      await shot(
        ap,
        child.id === childId ? 'first-child-filter' : 'sibling-filter',
      );
    }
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
      'PASS child filters and reload preserve separate responses; no attendance created',
    );
  } catch (e) {
    if (last)
      await last
        .screenshot({ path: 'output/sibling-availability-live-failure.png' })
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
      if (temporaryPlayerId) {
        await db.query('DELETE FROM coach_player_accounts WHERE player_id=$1', [
          temporaryPlayerId,
        ]);
        await db.query(
          'DELETE FROM coach_team_players WHERE id=$1 AND team_id=$2',
          [temporaryPlayerId, teamId],
        );
      }
      if (temporaryChildId) {
        await db.query('DELETE FROM guardian_links WHERE child_id=$1', [
          temporaryChildId,
        ]);
        await db.query('DELETE FROM athlete_profiles WHERE user_id=$1', [
          temporaryChildId,
        ]);
        await db.query(
          "DELETE FROM users WHERE id=$1 AND first_name='QA Sibling' AND last_name=$2 AND email IS NULL",
          [temporaryChildId, title],
        );
        assert.equal(
          (
            await db.query('SELECT count(*)::int n FROM users WHERE id=$1', [
              temporaryChildId,
            ])
          ).rows[0].n,
          0,
        );
        console.log('PASS temporary sibling and roster records removed');
      }
    } finally {
      await db.end();
    }
  }
})().catch((e) => {
  console.error(e.stack);
  process.exitCode = 1;
});
