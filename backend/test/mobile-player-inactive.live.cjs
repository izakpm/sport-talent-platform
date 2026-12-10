// Opt-in deployed-services test. Creates isolated children, teams, sessions and a second coach; removes all temporary records afterwards.
if (process.env.RUN_LIVE_PLAYER_INACTIVE_TEST !== '1')
  throw Error(
    'Set RUN_LIVE_PLAYER_INACTIVE_TEST=1 to authorize temporary live test data.',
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
  title = 'Mobile player inactive ' + Date.now();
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
      path: `output/player-inactive-live-${label}-${width}.png`,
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
    console.log('Starting isolated live inactive/reactivation test');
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
    console.log('Fixture setup complete; opening mobile calendars and roster');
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
        '/dashboard/parents/calendar?child=' + athlete.user.id,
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

    const parentAuth = { ...parent, childId: athlete.user.id };
    const guardianBefore = (
      await db.query(
        "SELECT * FROM guardian_links WHERE guardian_id=$1 AND child_id=$2 AND status='accepted'",
        [parent.user.id, athlete.user.id],
      )
    ).rows;
    assert.equal(guardianBefore.length, 1);
    const membership = (
      await db.query(
        'SELECT player_id FROM coach_player_accounts WHERE team_id=$1 AND user_id=$2',
        [target.teamId, athlete.user.id],
      )
    ).rows[0];
    assert(membership);
    for (const auth of [athlete, parentAuth])
      assert.equal(
        (
          await request(
            auth,
            `/team-hub/sessions/${target.eventId}/availability`,
          )
        ).status,
        200,
      );
    const past = await request(
      target.auth,
      `/coach-planning/teams/${target.teamId}/events`,
      {
        title: title + ' historical attendance',
        team_id: target.teamId,
        kind: 'practice',
        date: dateAt(-1),
        start_time: '16:00',
        end_time: '17:00',
        venue: 'Temporary history fixture',
      },
    );
    assert.equal(past.status, 201);
    const pastId = (
      await db.query(
        'SELECT id FROM coach_schedule_events WHERE team_id=$1 AND title=$2',
        [target.teamId, title + ' historical attendance'],
      )
    ).rows[0].id;
    await db.query(
      "INSERT INTO coach_session_attendance(event_id,player_id,user_id,status,method,reviewed_by,reviewed_at) VALUES($1,$2,$3,'verified','coach',$4,now())",
      [pastId, membership.player_id, athlete.user.id, target.coachId],
    );
    const historyBefore = (
      await db.query(
        'SELECT * FROM coach_session_attendance WHERE event_id=$1',
        [pastId],
      )
    ).rows;
    const oldEvent = (
      await db.query('SELECT * FROM coach_schedule_events WHERE id=$1', [
        pastId,
      ])
    ).rows[0];
    const responseBefore = (
      await db.query(
        'SELECT * FROM session_availability WHERE event_id=$1 ORDER BY user_id',
        [target.eventId],
      )
    ).rows;
    const refused = await fetch(
      api +
        `/coach-planning/teams/${target.teamId}/players/${membership.player_id}`,
      {
        method: 'DELETE',
        headers: { Authorization: 'Bearer ' + target.auth.access_token },
      },
    );
    assert.equal(
      refused.status,
      409,
      'Permanent removal protects attendance history',
    );
    async function assertHistory() {
      assert.deepEqual(
        (
          await db.query(
            'SELECT * FROM coach_session_attendance WHERE event_id=$1',
            [pastId],
          )
        ).rows,
        historyBefore,
      );
      assert.deepEqual(
        (
          await db.query('SELECT * FROM coach_schedule_events WHERE id=$1', [
            pastId,
          ])
        ).rows[0],
        oldEvent,
      );
      assert.deepEqual(
        (
          await db.query(
            'SELECT * FROM session_availability WHERE event_id=$1 ORDER BY user_id',
            [target.eventId],
          )
        ).rows,
        responseBefore,
      );
      for (const auth of [athlete]) {
        const list = await request(
          auth,
          '/team-hub/sessions?month=' + dateAt(-1).slice(0, 7),
        );
        assert.equal(list.status, 200);
        assert(
          list.data.some(
            (e) => e.id === pastId && e.attendance_status === 'verified',
          ),
          'Verified history remains visible',
        );
      }
      const register = await request(
        target.auth,
        `/team-hub/sessions/${pastId}`,
      );
      assert.equal(register.status, 200);
      assert(
        register.data.players.some(
          (p) => p.id === membership.player_id && p.status === 'verified',
        ),
      );
    }
    const cp = await open(
      target.auth,
      '/dashboard/coaches/teams/' + target.teamId,
    );
    const name = [athlete.user.first_name, athlete.user.last_name]
      .filter(Boolean)
      .join(' ');
    const editSelector =
      'button[aria-label=' + JSON.stringify('Edit ' + name) + ']';
    async function editStatus(value) {
      await cp.waitForSelector(editSelector);
      const edit = await cp.$(editSelector);
      await edit.evaluate((e) =>
        e.scrollIntoView({ block: 'center', behavior: 'instant' }),
      );
      await edit.click();
      await cp.waitForSelector('dialog[open]');
      const select = await cp.$('dialog select');
      assert(select);
      // Select the status field by its Active/Inactive options, not its order.
      for (const el of await cp.$$('dialog select'))
        if (
          await el.evaluate((e) =>
            [...e.options].some((o) => o.value === 'inactive'),
          )
        )
          await el.select(value);
      await shot(cp, 'coach-' + value);
      await cp.setViewport({
        width: 320,
        height: 844,
        isMobile: true,
        hasTouch: true,
      });
      await click(cp, 'Save changes', 'dialog');
      await cp.waitForFunction(() => !document.querySelector('dialog[open]'));
      assert.equal(
        (
          await db.query('SELECT status FROM coach_team_players WHERE id=$1', [
            membership.player_id,
          ])
        ).rows[0].status,
        value,
      );
      assert.equal(
        (
          await db.query(
            'SELECT count(*)::int n FROM coach_player_accounts WHERE player_id=$1',
            [membership.player_id],
          )
        ).rows[0].n,
        1,
      );
    }
    await editStatus('inactive');
    await assertHistory();
    assert.equal(
      (await request(parentAuth, '/team-hub/sessions?month=' + month)).status,
      403,
      'View-only guardian scope stays restricted',
    );
    const remainingSessions = (
      await request(athlete, '/team-hub/sessions?month=' + month)
    ).data;
    assert(!remainingSessions.some((e) => e.id === target.eventId));
    assert.equal(
      (
        await request(athlete, `/team-hub/sessions/${target.eventId}/request`, {
          note: 'Inactive athlete cannot request',
        })
      ).status,
      403,
    );
    for (const auth of [athlete, parentAuth]) {
      assert.equal(
        (
          await request(
            auth,
            `/team-hub/sessions/${target.eventId}/availability`,
          )
        ).status,
        403,
      );
      assert.equal(
        (
          await request(
            auth,
            `/team-hub/sessions/${target.eventId}/availability`,
            { status: 'maybe', note: 'Removed player must not save' },
          )
        ).status,
        403,
      );
      assert.equal(
        (await request(auth, '/team-hub/feed?team=' + target.teamId)).status,
        403,
      );
      const teams = (await request(auth, '/team-hub/teams')).data;
      assert(!teams.some((t) => t.id === target.teamId));
      assert(teams.some((t) => t.id === other.teamId));
      const calendar = (
        await request(auth, '/team-hub/calendar?month=' + month)
      ).data;
      assert(!calendar.some((e) => e.id === target.eventId));
      assert(calendar.some((e) => e.id === other.eventId));
    }
    const coachAvailability = (
      await request(
        target.auth,
        `/team-hub/sessions/${target.eventId}/availability`,
      )
    ).data;
    assert(
      !coachAvailability.players.some((p) => p.id === membership.player_id),
    );
    assert.equal(coachAvailability.counts.going, 1);
    console.log(
      'PASS mobile inactive preserves verified history and account link; new session, availability and feed access revoked',
    );
    for (const [p, label] of [
      [ap, 'athlete'],
      [pp, 'parent'],
    ]) {
      last = p;
      await p.waitForFunction(
        (t) =>
          !document.querySelector('dialog[open]') &&
          !document.body.textContent.includes(t),
        { timeout: 70000 },
        target.title,
      );
      await shot(p, label + '-access-revoked');
      await p.reload({ waitUntil: 'networkidle0' });
      await p.waitForSelector('input[type=month]');
      await set(p, 'input[type=month]', month);
      await p.waitForFunction(
        (t) => document.body.textContent.includes(t),
        {},
        other.title,
      );
      assert(
        !(await p.evaluate(
          (t) => document.body.textContent.includes(t),
          target.title,
        )),
      );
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
    assert.deepEqual(
      (
        await db.query(
          "SELECT * FROM guardian_links WHERE guardian_id=$1 AND child_id=$2 AND status='accepted'",
          [parent.user.id, athlete.user.id],
        )
      ).rows,
      guardianBefore,
    );
    assert.equal(
      (
        await request(
          athlete,
          `/team-hub/sessions/${other.eventId}/availability`,
          { status: 'maybe', note: 'Still in the other team' },
        )
      ).status,
      201,
    );
    assert.equal(
      (
        await request(
          parentAuth,
          `/team-hub/sessions/${other.eventId}/availability`,
        )
      ).data.response.status,
      'maybe',
    );
    await assertHistory();
    console.log(
      'PASS inactive mobile calendars clear session, history preserved, other team usable',
    );
    // Follow-up: reactivate through the mobile roster and verify access returns.
    await cp.waitForSelector('select');
    for (const el of await cp.$$('select'))
      if (
        await el.evaluate((e) => [...e.options].some((o) => o.value === 'all'))
      )
        await el.select('inactive');
    await editStatus('active');
    await assertHistory();
    for (const auth of [athlete, parentAuth]) {
      const events = await request(auth, '/team-hub/calendar?month=' + month);
      assert(events.data.some((e) => e.id === target.eventId));
      assert(events.data.some((e) => e.id === other.eventId));
      assert.equal(
        (
          await request(
            auth,
            `/team-hub/sessions/${target.eventId}/availability`,
          )
        ).status,
        200,
      );
    }
    for (const [p, label] of [
      [ap, 'athlete'],
      [pp, 'parent'],
    ]) {
      await p.reload({ waitUntil: 'networkidle0' });
      await p.waitForSelector('input[type=month]');
      await set(p, 'input[type=month]', month);
      await p.waitForFunction(
        (t) => document.body.textContent.includes(t),
        {},
        target.title,
      );
      await shot(p, label + '-reactivated');
    }
    assert.equal(
      (
        await request(
          athlete,
          `/team-hub/sessions/${target.eventId}/availability`,
          { status: 'maybe', note: 'Active again' },
        )
      ).status,
      201,
    );
    assert.equal(
      (
        await request(
          parentAuth,
          `/team-hub/sessions/${target.eventId}/availability`,
        )
      ).data.response.status,
      'maybe',
    );
    assert.deepEqual(
      (
        await db.query(
          'SELECT * FROM coach_session_attendance WHERE event_id=$1',
          [pastId],
        )
      ).rows,
      historyBefore,
    );
    console.log(
      'PASS mobile reactivation restores access and availability without duplicating attendance',
    );
    console.log(
      'PASS open calendars clear revoked session, reload retains denial, other team remains usable and parent link unchanged',
    );
  } catch (e) {
    if (last)
      await last
        .screenshot({ path: 'output/player-inactive-live-failure.png' })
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
