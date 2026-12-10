// Opt-in deployed-services test. Creates isolated children, teams, sessions and a second coach; removes all temporary records afterwards.
if (process.env.RUN_LIVE_TEAM_RESTORE_TEST !== '1')
  throw Error(
    'Set RUN_LIVE_TEAM_RESTORE_TEST=1 to authorize temporary live test data.',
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
  title = 'Mobile team restore ' + Date.now(),
  fixtureName = process.env.TEST_TEAM_NAME || 'QA Rugby U18 — November 2026';
let teamId, playerId;
const dateAt = (offset) =>
  new Date(Date.now() + offset * 86400000).toLocaleDateString('en-CA', {
    timeZone: 'Africa/Johannesburg',
  });
async function login(email, password = '123456') {
  const r = await fetch(api + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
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
      path: `output/team-restore-live-${label}-${width}.png`,
    });
  }
  await p.setViewport({
    width: 390,
    height: 844,
    isMobile: true,
    hasTouch: true,
  });
}
async function clickSession(p, title) {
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
  let browser, last, tempCoachId;
  const fixtures = [];
  const marker = Date.now().toString();
  try {
    const parent = await login('parent@test.com'),
      coachA = await login('coach@test.com');
    const password = require('crypto').randomBytes(24).toString('hex');
    const hash = await require('../node_modules/bcrypt').hash(password, 10);
    await db.query('BEGIN');
    try {
      tempCoachId = (
        await db.query(
          "INSERT INTO users(email,password_hash,password_login_enabled,role,status,first_name,last_name) VALUES($1,$2,true,'COACH','ACTIVE','QA Coach','Second Team') RETURNING id",
          ['qa-cross-team-' + marker + '@example.com', hash],
        )
      ).rows[0].id;
      for (let i = 0; i < 2; i++) {
        const f = {
          name: i === 0 ? 'QA Alex Sibling' : 'QA Jamie Sibling',
          title: title + ' ' + (i === 0 ? 'A' : 'B'),
          coachId: i === 0 ? coachA.user.id : tempCoachId,
        };
        fixtures.push(f);
        f.childId = (
          await db.query(
            "INSERT INTO users(email,password_hash,role,status,first_name,last_name,date_of_birth) VALUES(NULL,'!managed:cross-team-test','ATHLETE','ACTIVE',$1,'Sibling','2015-07-29') RETURNING id",
            [i === 0 ? 'QA Alex' : 'QA Jamie'],
          )
        ).rows[0].id;
        await db.query(
          "INSERT INTO athlete_profiles(user_id,profile_visibility) VALUES($1,'PRIVATE')",
          [f.childId],
        );
        await db.query(
          "INSERT INTO guardian_links(guardian_id,child_id,mode,status) VALUES($1,$2,'managed','accepted')",
          [parent.user.id, f.childId],
        );
        f.teamId = (
          await db.query(
            "INSERT INTO coach_teams(coach_id,name,age_group) VALUES($1,$2,'U12') RETURNING id",
            [f.coachId, 'QA isolated team ' + i + ' ' + marker],
          )
        ).rows[0].id;
        f.playerId = (
          await db.query(
            "INSERT INTO coach_team_players(team_id,first_name,last_name,status) VALUES($1,$2,'Sibling','active') RETURNING id",
            [f.teamId, i === 0 ? 'QA Alex' : 'QA Jamie'],
          )
        ).rows[0].id;
        await db.query(
          'INSERT INTO coach_player_accounts(player_id,team_id,user_id) VALUES($1,$2,$3)',
          [f.playerId, f.teamId, f.childId],
        );
      }
      await db.query('COMMIT');
    } catch (e) {
      await db.query('ROLLBACK');
      throw e;
    }
    const coachB = await login(
      'qa-cross-team-' + marker + '@example.com',
      password,
    );
    fixtures[0].auth = coachA;
    fixtures[1].auth = coachB;
    const date = dateAt(1),
      month = date.slice(0, 7);
    for (const f of fixtures) {
      const initial = {
        title: f.title,
        team_id: f.teamId,
        kind: 'practice',
        date,
        start_time: '16:00',
        end_time: '17:00',
        venue: 'Temporary cross-team test',
        notes: 'Removed after testing',
      };
      assert.equal(
        (
          await request(
            f.auth,
            `/coach-planning/teams/${f.teamId}/events`,
            initial,
          )
        ).status,
        201,
      );
      f.eventId = (
        await db.query(
          'SELECT id FROM coach_schedule_events WHERE team_id=$1 AND title=$2',
          [f.teamId, f.title],
        )
      ).rows[0].id;
      assert.equal(
        (
          await request(
            { ...parent, childId: f.childId },
            `/team-hub/sessions/${f.eventId}/availability`,
            { status: 'going', note: 'Original time' },
          )
        ).status,
        201,
      );
      assert(
        (
          await fetch(
            api + `/coach-planning/teams/${f.teamId}/events/${f.eventId}`,
            {
              method: 'PATCH',
              headers: {
                Authorization: 'Bearer ' + f.auth.access_token,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                ...initial,
                start_time: '17:00',
                end_time: '18:00',
              }),
            },
          )
        ).ok,
      );
    }

    const athlete = await login('athlete@test.com');
    for (const f of fixtures) {
      const player = (
        await db.query(
          "INSERT INTO coach_team_players(team_id,first_name,last_name,status) VALUES($1,'Test','Athlete','active') RETURNING id",
          [f.teamId],
        )
      ).rows[0];
      await db.query(
        'INSERT INTO coach_player_accounts(player_id,team_id,user_id) VALUES($1,$2,$3)',
        [player.id, f.teamId, athlete.user.id],
      );
      assert.equal(
        (
          await request(
            athlete,
            `/team-hub/sessions/${f.eventId}/availability`,
            { status: 'going', note: 'Athlete response' },
          )
        ).status,
        201,
      );
      assert.equal(
        (
          await request(
            { ...parent, childId: f.childId },
            `/team-hub/sessions/${f.eventId}/availability`,
            { status: 'going', note: 'Parent response' },
          )
        ).status,
        201,
      );
    }
    const target = fixtures[0],
      other = fixtures[1];
    const otherTeam = (
      await db.query('SELECT * FROM coach_teams WHERE id=$1', [other.teamId])
    ).rows[0];
    const otherEvent = (
      await db.query('SELECT * FROM coach_schedule_events WHERE id=$1', [
        other.eventId,
      ])
    ).rows[0];
    const otherResponses = (
      await db.query(
        'SELECT * FROM session_availability WHERE event_id=$1 ORDER BY user_id',
        [other.eventId],
      )
    ).rows;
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
      const ctx = await browser.createBrowserContext(),
        p = await ctx.newPage();
      last = p;
      await p.setViewport({
        width: 320,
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
    const pp = await open(
        parent,
        '/dashboard/parents/calendar?child=' + target.childId,
      ),
      ap = await open(athlete, '/dashboard/athlete/calendar');
    for (const p of [pp, ap]) {
      await p.waitForSelector('input[type=month]');
      await set(p, 'input[type=month]', month);
      if (p === ap) {
        const label = new Date(date + 'T12:00:00Z').toLocaleDateString(
          'en-ZA',
          {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            timeZone: 'UTC',
          },
        );
        const button = await p.$(
          'button[aria-label^=' + JSON.stringify(label + ',') + ']',
        );
        assert(button, 'Athlete day selector');
        await button.evaluate((e) =>
          e.scrollIntoView({ block: 'center', behavior: 'instant' }),
        );
        await button.click();
      }
      await clickSession(p, target.title);
      await p.waitForSelector('dialog[open]');
    }
    const cp = await open(target.auth, '/dashboard/coaches/teams');
    const targetName = (
      await db.query('SELECT name FROM coach_teams WHERE id=$1', [
        target.teamId,
      ])
    ).rows[0].name;
    async function archive() {
      await cp.waitForFunction(
        (n) =>
          [...document.querySelectorAll('article')].some((e) =>
            e.textContent.includes(n),
          ),
        {},
        targetName,
      );
      const buttons = await cp.$$('article button');
      for (const b of buttons)
        if (
          await b.evaluate(
            (e, n) =>
              e.textContent.trim() === 'Archive team' &&
              e.closest('article').textContent.includes(n),
            targetName,
          )
        ) {
          await b.evaluate((e) =>
            e.scrollIntoView({ block: 'center', behavior: 'instant' }),
          );
          await b.click();
          break;
        }
      await cp.waitForSelector('dialog[open]');
      await click(cp, 'Archive team', 'dialog');
    }
    await archive();
    await cp.waitForFunction(() =>
      document
        .querySelector('dialog')
        ?.textContent.includes('upcoming sessions'),
    );
    assert.equal(
      (
        await db.query('SELECT archived_at FROM coach_teams WHERE id=$1', [
          target.teamId,
        ])
      ).rows[0].archived_at,
      null,
    );
    await cp.click('dialog button[aria-label="Close dialog"]');
    console.log(
      'PASS mobile archive refuses to hide a team with upcoming active sessions',
    );
    assert.equal(
      (
        await request(
          target.auth,
          `/team-hub/sessions/${target.eventId}/cancel`,
          { reason: 'Temporary archive test: season complete' },
        )
      ).status,
      201,
    );
    await archive();
    await cp.waitForFunction(() => !document.querySelector('dialog[open]'));
    assert(
      (
        await db.query('SELECT archived_at FROM coach_teams WHERE id=$1', [
          target.teamId,
        ])
      ).rows[0].archived_at,
    );
    await cp.waitForSelector('select');
    await cp.select('select', 'archived');
    await cp.waitForFunction(
      (n) => document.body.textContent.includes(n),
      {},
      targetName,
    );
    await shot(cp, 'coach-archived');
    for (const auth of [athlete, { ...parent, childId: target.childId }]) {
      const state = await request(
        auth,
        `/team-hub/sessions/${target.eventId}/availability`,
      );
      assert.equal(state.data.can_respond, false);
      assert.equal(
        (
          await request(
            auth,
            `/team-hub/sessions/${target.eventId}/availability`,
            { status: 'maybe', note: 'Must reject' },
          )
        ).status,
        409,
      );
      const teams = await request(auth, '/team-hub/teams');
      assert(teams.data.find((t) => t.id === target.teamId).archived_at);
    }
    console.log(
      'PASS archived status persisted and both parent/athlete availability writes rejected',
    );
    for (const [p, label] of [
      [pp, 'parent'],
      [ap, 'athlete'],
    ]) {
      last = p;
      await p.waitForFunction(
        () =>
          document
            .querySelector('dialog[open]')
            ?.textContent.includes('Team archived'),
        { timeout: 70000 },
      );
      assert.equal(await p.$('dialog select'), null);
      await shot(p, label + '-archived');
    }
    assert.deepEqual(
      (await db.query('SELECT * FROM coach_teams WHERE id=$1', [other.teamId]))
        .rows[0],
      otherTeam,
    );
    assert.deepEqual(
      (
        await db.query('SELECT * FROM coach_schedule_events WHERE id=$1', [
          other.eventId,
        ])
      ).rows[0],
      otherEvent,
    );
    assert.deepEqual(
      (
        await db.query(
          'SELECT * FROM session_availability WHERE event_id=$1 ORDER BY user_id',
          [other.eventId],
        )
      ).rows,
      otherResponses,
    );
    for (const auth of [athlete, { ...parent, childId: other.childId }])
      assert.equal(
        (
          await request(
            auth,
            `/team-hub/sessions/${other.eventId}/availability`,
          )
        ).data.can_respond,
        true,
      );
    console.log(
      'PASS parent and athlete display archive status; other team, session and availability unchanged',
    );

    const cancelledBefore = (
      await db.query('SELECT * FROM coach_schedule_events WHERE id=$1', [
        target.eventId,
      ])
    ).rows[0];
    const oldResponses = (
      await db.query(
        'SELECT * FROM session_availability WHERE event_id=$1 ORDER BY user_id',
        [target.eventId],
      )
    ).rows;
    for (const button of await cp.$$('article button')) {
      if (
        await button.evaluate(
          (e, n) =>
            e.textContent.trim() === 'Restore team' &&
            e.closest('article').textContent.includes(n),
          targetName,
        )
      ) {
        await button.evaluate((e) =>
          e.scrollIntoView({ block: 'center', behavior: 'instant' }),
        );
        await button.click();
        break;
      }
    }
    await cp.waitForSelector('dialog[open]');
    await click(cp, 'Restore team', 'dialog');
    await cp.waitForFunction(() => !document.querySelector('dialog[open]'));
    assert.equal(
      (
        await db.query('SELECT archived_at FROM coach_teams WHERE id=$1', [
          target.teamId,
        ])
      ).rows[0].archived_at,
      null,
    );
    await cp.waitForSelector('select');
    await cp.select('select', 'active');
    await cp.waitForFunction(
      (n) => document.body.textContent.includes(n),
      {},
      targetName,
    );
    for (const [p, label] of [
      [pp, 'parent'],
      [ap, 'athlete'],
    ]) {
      last = p;
      await p.waitForFunction(
        () => {
          const d = document.querySelector('dialog[open]');
          return (
            d &&
            !d.textContent.includes('Team archived') &&
            d.textContent.toLowerCase().includes('cancelled')
          );
        },
        { timeout: 70000 },
      );
      assert.equal(await p.$('dialog select'), null);
      await shot(p, label + '-restored-cancelled');
    }
    assert.deepEqual(
      (
        await db.query('SELECT * FROM coach_schedule_events WHERE id=$1', [
          target.eventId,
        ])
      ).rows[0],
      cancelledBefore,
    );
    assert.deepEqual(
      (
        await db.query(
          'SELECT * FROM session_availability WHERE event_id=$1 ORDER BY user_id',
          [target.eventId],
        )
      ).rows,
      oldResponses,
    );
    for (const auth of [athlete, { ...parent, childId: target.childId }]) {
      const teams = (await request(auth, '/team-hub/teams')).data;
      assert.equal(teams.find((t) => t.id === target.teamId).archived_at, null);
      assert.equal(
        (
          await request(
            auth,
            `/team-hub/sessions/${target.eventId}/availability`,
          )
        ).data.can_respond,
        false,
      );
      assert.equal(
        (
          await request(
            auth,
            `/team-hub/sessions/${target.eventId}/availability`,
            { status: 'going', note: 'Still cancelled' },
          )
        ).status,
        409,
      );
    }
    console.log(
      'PASS mobile restore updates parent/athlete status; cancelled sessions and old responses unchanged and closed',
    );
    await cp.goto(
      'https://playverified.app/dashboard/coaches/schedule?team=' +
        target.teamId,
      { waitUntil: 'networkidle0' },
    );
    await cp.waitForSelector('input[type=month]');
    await set(cp, 'input[type=month]', month);
    await click(cp, '+ Add session');
    await cp.waitForSelector('dialog[open] form');
    const newTitle = target.title + ' new practice';
    await set(cp, 'dialog input:not([type])', newTitle);
    await cp.select('dialog select', target.teamId);
    await set(cp, 'dialog input[type=date]', date);
    for (const [i, el] of (await cp.$$('dialog input[type=time]')).entries())
      await el.evaluate(
        (e, v) => {
          Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            'value',
          ).set.call(e, v);
          e.dispatchEvent(new Event('input', { bubbles: true }));
          e.dispatchEvent(new Event('change', { bubbles: true }));
        },
        i ? '19:00' : '18:00',
      );
    await cp.setViewport({
      width: 320,
      height: 844,
      isMobile: true,
      hasTouch: true,
    });
    await click(cp, 'Add session', 'dialog');
    await cp.waitForFunction(() => !document.querySelector('dialog[open]'));
    const newEvent = (
      await db.query(
        'SELECT id FROM coach_schedule_events WHERE team_id=$1 AND title=$2',
        [target.teamId, newTitle],
      )
    ).rows;
    assert.equal(newEvent.length, 1);
    for (const [p, auth, status, note, label] of [
      [
        pp,
        { ...parent, childId: target.childId },
        'going',
        'Parent ready after restore',
        'parent',
      ],
      [ap, athlete, 'maybe', 'Athlete checking transport', 'athlete'],
    ]) {
      last = p;
      await p.reload({ waitUntil: 'networkidle0' });
      await p.waitForSelector('input[type=month]');
      await set(p, 'input[type=month]', month);
      if (p === ap) {
        const label = new Date(date + 'T12:00:00Z').toLocaleDateString(
          'en-ZA',
          {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            timeZone: 'UTC',
          },
        );
        const b = await p.$(
          'button[aria-label^=' + JSON.stringify(label + ',') + ']',
        );
        await b.evaluate((e) =>
          e.scrollIntoView({ block: 'center', behavior: 'instant' }),
        );
        await b.click();
      }
      await clickSession(p, newTitle);
      await p.waitForSelector('dialog select');
      assert(
        !(await p.evaluate(() =>
          document
            .querySelector('dialog')
            .textContent.includes('Team archived'),
        )),
      );
      await p.select('dialog select', status);
      await p.$eval(
        'dialog textarea',
        (e, n) => {
          Object.getOwnPropertyDescriptor(
            HTMLTextAreaElement.prototype,
            'value',
          ).set.call(e, n);
          e.dispatchEvent(new Event('input', { bubbles: true }));
        },
        note,
      );
      await click(p, 'Save availability', 'dialog');
      await p.waitForFunction(() =>
        document
          .querySelector('dialog')
          .textContent.includes('Availability saved.'),
      );
      const response = (
        await request(auth, `/team-hub/sessions/${newEvent[0].id}/availability`)
      ).data;
      assert.equal(response.can_respond, true);
      assert.equal(response.response.status, status);
      assert.equal(response.response.note, note);
      await shot(p, label + '-new-session');
    }
    const coachState = (
      await request(
        target.auth,
        `/team-hub/sessions/${newEvent[0].id}/availability`,
      )
    ).data;
    assert.equal(coachState.counts.going, 1);
    assert.equal(coachState.counts.maybe, 1);
    const rows = (
      await db.query(
        'SELECT user_id,actor_id FROM session_availability WHERE event_id=$1',
        [newEvent[0].id],
      )
    ).rows;
    assert.equal(rows.length, 2);
    assert.equal(
      rows.find((r) => r.user_id === target.childId).actor_id,
      parent.user.id,
    );
    assert.equal(
      rows.find((r) => r.user_id === athlete.user.id).actor_id,
      athlete.user.id,
    );
    assert.deepEqual(
      (await db.query('SELECT * FROM coach_teams WHERE id=$1', [other.teamId]))
        .rows[0],
      otherTeam,
    );
    assert.deepEqual(
      (
        await db.query('SELECT * FROM coach_schedule_events WHERE id=$1', [
          other.eventId,
        ])
      ).rows[0],
      otherEvent,
    );
    assert.deepEqual(
      (
        await db.query(
          'SELECT * FROM session_availability WHERE event_id=$1 ORDER BY user_id',
          [other.eventId],
        )
      ).rows,
      otherResponses,
    );
    console.log(
      'PASS coach creates new session after restore; parent and athlete respond separately; coach counts correct; other team unchanged',
    );
  } catch (e) {
    if (last)
      await last
        .screenshot({ path: 'output/team-restore-live-failure.png' })
        .catch(() => {});
    throw e;
  } finally {
    try {
      for (const f of fixtures) {
        if (f.teamId) {
          await db.query('DELETE FROM coach_team_posts WHERE team_id=$1', [
            f.teamId,
          ]);
          await db.query('DELETE FROM coach_schedule_events WHERE team_id=$1', [
            f.teamId,
          ]);
          await db.query('DELETE FROM coach_player_accounts WHERE team_id=$1', [
            f.teamId,
          ]);
          await db.query('DELETE FROM coach_team_players WHERE team_id=$1', [
            f.teamId,
          ]);
          await db.query('DELETE FROM coach_teams WHERE id=$1', [f.teamId]);
        }
        if (f.childId) {
          await db.query('DELETE FROM guardian_links WHERE child_id=$1', [
            f.childId,
          ]);
          await db.query('DELETE FROM athlete_profiles WHERE user_id=$1', [
            f.childId,
          ]);
          await db.query('DELETE FROM users WHERE id=$1 AND email IS NULL', [
            f.childId,
          ]);
        }
        if (f.eventId)
          assert.equal(
            (
              await db.query(
                'SELECT count(*)::int n FROM session_availability WHERE event_id=$1',
                [f.eventId],
              )
            ).rows[0].n,
            0,
          );
      }
      if (tempCoachId)
        await db.query('DELETE FROM users WHERE id=$1 AND email=$2', [
          tempCoachId,
          'qa-cross-team-' + marker + '@example.com',
        ]);
      console.log(
        'PASS temporary teams, children, coach, sessions and responses cleaned up',
      );
    } finally {
      await db.end();
      if (browser) await browser.close();
    }
  }
})().catch((e) => {
  console.error(e.stack);
  process.exitCode = 1;
});
