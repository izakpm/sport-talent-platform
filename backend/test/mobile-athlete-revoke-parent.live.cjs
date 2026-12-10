// Opt-in deployed-services test. Creates isolated children, teams, sessions and a second coach; removes all temporary records afterwards.
if (process.env.RUN_LIVE_ATHLETE_REVOKE_TEST !== '1')
  throw Error(
    'Set RUN_LIVE_ATHLETE_REVOKE_TEST=1 to authorize temporary live test data.',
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
  title = 'Mobile athlete revoke ' + Date.now();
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
      path: `output/athlete-revoke-live-${label}-${width}.png`,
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
    console.log('Starting isolated athlete revoke test');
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

    const target = fixtures[0],
      other = fixtures[1];
    // Make the target a fictional independently signed-in athlete with an approved view link.
    await db.query(
      'UPDATE users SET email=$2,password_hash=$3,password_login_enabled=true WHERE id=$1',
      [target.childId, 'qa-unlink-' + marker + '@example.com', hash],
    );
    await db.query(
      "UPDATE guardian_links SET mode='view' WHERE guardian_id=$1 AND child_id=$2",
      [parent.user.id, target.childId],
    );
    const athlete = await login(
      'qa-unlink-' + marker + '@example.com',
      password,
    );
    const parentAuth = { ...parent, childId: target.childId },
      siblingAuth = { ...parent, childId: other.childId };
    const past = await request(
      target.auth,
      `/coach-planning/teams/${target.teamId}/events`,
      {
        title: title + ' history',
        team_id: target.teamId,
        kind: 'practice',
        date: dateAt(-1),
        start_time: '15:00',
        end_time: '16:00',
      },
    );
    assert.equal(past.status, 201);
    const pastId = (
      await db.query(
        'SELECT id FROM coach_schedule_events WHERE team_id=$1 AND title=$2',
        [target.teamId, title + ' history'],
      )
    ).rows[0].id;
    await db.query(
      "INSERT INTO coach_session_attendance(event_id,player_id,user_id,status,method,reviewed_by,reviewed_at) VALUES($1,$2,$3,'verified','coach',$4,now())",
      [pastId, target.playerId, target.childId, target.coachId],
    );
    const link = (
      await db.query(
        'SELECT * FROM guardian_links WHERE guardian_id=$1 AND child_id=$2',
        [parent.user.id, target.childId],
      )
    ).rows[0];
    async function records(f) {
      const result = {};
      for (const [name, sql, id] of [
        ['user', 'SELECT * FROM users WHERE id=$1', f.childId],
        [
          'profile',
          'SELECT * FROM athlete_profiles WHERE user_id=$1',
          f.childId,
        ],
        ['team', 'SELECT * FROM coach_teams WHERE id=$1', f.teamId],
        [
          'roster',
          'SELECT * FROM coach_team_players WHERE team_id=$1 ORDER BY id',
          f.teamId,
        ],
        [
          'accounts',
          'SELECT * FROM coach_player_accounts WHERE team_id=$1 ORDER BY player_id',
          f.teamId,
        ],
        [
          'events',
          'SELECT * FROM coach_schedule_events WHERE team_id=$1 ORDER BY id',
          f.teamId,
        ],
        [
          'attendance',
          'SELECT * FROM coach_session_attendance WHERE user_id=$1 ORDER BY event_id,player_id',
          f.childId,
        ],
        [
          'availability',
          'SELECT * FROM session_availability WHERE user_id=$1 ORDER BY event_id',
          f.childId,
        ],
      ])
        result[name] = (await db.query(sql, [id])).rows;
      return result;
    }
    const targetBefore = await records(target),
      otherBefore = await records(other);
    const siblingLink = (
      await db.query(
        'SELECT * FROM guardian_links WHERE guardian_id=$1 AND child_id=$2',
        [parent.user.id, other.childId],
      )
    ).rows;
    for (const path of [
      '/athlete-profile',
      '/team-hub/calendar?month=' + month,
      '/team-hub/teams',
      '/team-hub/matches',
      '/team-hub/feed',
      '/affiliations',
      `/team-hub/sessions/${target.eventId}/availability`,
    ])
      assert.equal(
        (await request(parentAuth, path)).status,
        200,
        'Before removal ' + path,
      );
    console.log('Fixtures ready; opening parent mobile pages');
    browser = await puppeteer.launch({
      headless: true,
      executablePath: process.env.CHROME_PATH,
      args: [
        '--no-proxy-server',
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
      ],
    });
    const ctx = await browser.createBrowserContext();
    async function open(path) {
      const p = await ctx.newPage();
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
      }, parent);
      await p.goto('https://playverified.app' + path, {
        waitUntil: 'networkidle0',
      });
      return p;
    }
    const calendar = await open(
      '/dashboard/parents/calendar?child=' + target.childId,
    );
    await calendar.waitForSelector('input[type=month]');
    await set(calendar, 'input[type=month]', month);
    await clickSession(calendar, target.title);
    await calendar.waitForSelector('dialog[open]');
    const profile = await open(
      '/dashboard/parents/children/profiles?child=' + target.childId,
    );
    await profile.waitForFunction(() =>
      document.body.textContent.includes('QA Alex Sibling'),
    );
    const manager = await open('/dashboard/parents/children');
    await manager.waitForFunction(() =>
      [...document.querySelectorAll('article')].some((a) =>
        a.textContent.includes('QA Alex Sibling'),
      ),
    );
    await shot(manager, 'children-before');
    const athleteContext = await browser.createBrowserContext();
    const ap = await athleteContext.newPage();
    last = ap;
    await ap.setViewport({
      width: 320,
      height: 844,
      isMobile: true,
      hasTouch: true,
    });
    await ap.evaluateOnNewDocument((a) => {
      localStorage.setItem('token', a.access_token);
      localStorage.setItem('user', JSON.stringify(a.user));
    }, athlete);
    await ap.goto('https://playverified.app/dashboard/athlete/connections', {
      waitUntil: 'networkidle0',
    });
    await ap.bringToFront();
    await ap.waitForSelector('#parent-links');
    await shot(ap, 'athlete-before-revoke');
    await click(ap, 'Remove access', '#parent-links');
    await ap.waitForFunction(() =>
      document
        .querySelector('#parent-links')
        ?.textContent.includes('No parent links or requests yet.'),
    );
    const revokedAt = Date.now();
    assert.equal(
      (
        await db.query('SELECT status FROM guardian_links WHERE id=$1', [
          link.id,
        ])
      ).rows[0].status,
      'revoked',
    );
    const children = (await request(parent, '/guardian/children')).data;
    assert(!children.some((c) => c.id === target.childId));
    assert(children.some((c) => c.id === other.childId));
    for (const path of [
      '/athlete-profile',
      '/team-hub/calendar?month=' + month,
      '/team-hub/teams',
      '/team-hub/matches',
      '/team-hub/feed',
      '/affiliations',
      `/team-hub/sessions/${target.eventId}/availability`,
    ])
      assert.equal(
        (await request(parentAuth, path)).status,
        403,
        'After removal ' + path,
      );
    assert.equal(
      (
        await request(
          parentAuth,
          `/team-hub/sessions/${target.eventId}/availability`,
          { status: 'going' },
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await request(
          parent,
          `/guardian/children/${target.childId}/coach-code`,
          {},
        )
      ).status,
      404,
    );
    assert.deepEqual(await records(target), targetBefore);
    assert.deepEqual(await records(other), otherBefore);
    assert.deepEqual(
      (
        await db.query(
          'SELECT * FROM guardian_links WHERE guardian_id=$1 AND child_id=$2',
          [parent.user.id, other.childId],
        )
      ).rows,
      siblingLink,
    );
    console.log(
      'PASS mobile unlink denies parent API access and preserves both children records',
    );
    console.log(
      'PASS athlete revocation blocks parent access immediately with the existing parent token',
    );
    await manager.bringToFront();
    await manager.waitForFunction(
      () => !document.body.textContent.includes('QA Alex Sibling'),
      { timeout: 15000, polling: 250 },
    );
    await shot(manager, 'parent-list-cleared');

    for (const [p, label] of [
      [calendar, 'calendar'],
      [profile, 'profile'],
    ]) {
      last = p;
      await p.bringToFront();
      await p.waitForFunction(
        () =>
          !document.querySelector('dialog[open]') &&
          !document.body.textContent.includes('QA Alex Sibling'),
        { timeout: 15000, polling: 250 },
      );
      await shot(p, label + '-revoked');
      await p.reload({ waitUntil: 'networkidle0' });
      await p.waitForFunction(
        () =>
          document.body.textContent.includes('no longer') ||
          document.body.textContent.includes('not available') ||
          document.body.textContent.includes('All children'),
      );
      assert(
        !(await p.evaluate(() =>
          document.body.textContent.includes('QA Alex Sibling'),
        )),
      );
    }
    assert.equal(
      (
        await request(athlete, `/guardian/requests/${link.id}`, {
          status: 'accepted',
        })
      ).status,
      404,
      'Revoked link cannot be reapproved without a new request',
    );
    assert.equal((await request(parentAuth, '/athlete-profile')).status, 403);
    await manager.bringToFront();
    await click(manager, 'Link an existing athlete');
    await manager.waitForSelector('dialog[open] input[type=email]');
    await set(
      manager,
      'dialog input[type=email]',
      'qa-unlink-' + marker + '@example.com',
    );
    await shot(manager, 'request-form');
    await click(manager, 'Send link request', 'dialog');
    await manager.waitForFunction(
      () => !document.querySelector('dialog[open]'),
    );
    await manager.waitForFunction(() =>
      document.body.textContent.includes('Waiting for the athlete to approve'),
    );
    await shot(manager, 'awaiting-approval');
    const pending = (
      await db.query('SELECT * FROM guardian_links WHERE id=$1', [link.id])
    ).rows[0];
    assert.equal(pending.status, 'pending');
    assert.equal(pending.mode, 'view');
    const pendingChild = (
      await request(parent, '/guardian/children')
    ).data.find((c) => c.id === target.childId);
    assert.equal(pendingChild.first_name, 'Awaiting athlete approval');
    assert.equal(pendingChild.profile_image, null);
    for (const path of [
      '/athlete-profile',
      '/team-hub/calendar?month=' + month,
      '/team-hub/matches',
      '/team-hub/feed',
      `/team-hub/sessions/${target.eventId}/availability`,
    ])
      assert.equal(
        (await request(parentAuth, path)).status,
        403,
        'Pending link must deny ' + path,
      );
    assert.equal(
      (
        await request(parent, `/guardian/requests/${link.id}`, {
          status: 'accepted',
        })
      ).status,
      403,
      'Parent cannot self-approve',
    );
    const outsider = await login('athlete@test.com');
    assert.equal(
      (
        await request(outsider, `/guardian/requests/${link.id}`, {
          status: 'accepted',
        })
      ).status,
      404,
      'Another athlete cannot approve',
    );
    assert.equal(
      (
        await db.query('SELECT status FROM guardian_links WHERE id=$1', [
          link.id,
        ])
      ).rows[0].status,
      'pending',
    );
    assert.deepEqual(await records(target), targetBefore);
    assert.deepEqual(await records(other), otherBefore);
    console.log(
      'PASS fresh request remains pending and denies access; revoked, self and wrong-athlete approvals rejected',
    );
    await ap.bringToFront();
    await click(ap, 'Refresh parent links');
    await ap.waitForFunction(() =>
      document
        .querySelector('#parent-links')
        ?.textContent.includes('Approve parent link'),
    );
    await shot(ap, 'athlete-pending');
    await click(ap, 'Approve parent link', '#parent-links');
    await ap.waitForFunction(() =>
      document
        .querySelector('#parent-links')
        ?.textContent.includes('Can view your sporting information'),
    );
    assert.equal(
      (
        await db.query('SELECT status FROM guardian_links WHERE id=$1', [
          link.id,
        ])
      ).rows[0].status,
      'accepted',
    );
    assert.equal(
      (
        await db.query(
          'SELECT count(*)::int n FROM guardian_links WHERE guardian_id=$1 AND child_id=$2',
          [parent.user.id, target.childId],
        )
      ).rows[0].n,
      1,
      'Reconnection must not duplicate links',
    );
    await shot(ap, 'athlete-approved');
    for (const path of [
      '/athlete-profile',
      '/team-hub/calendar?month=' + month,
      '/team-hub/matches',
      '/team-hub/feed',
      `/team-hub/sessions/${target.eventId}/availability`,
    ])
      assert.equal(
        (await request(parentAuth, path)).status,
        200,
        'Approved access ' + path,
      );
    assert.equal(
      (
        await request(
          parentAuth,
          `/team-hub/sessions/${target.eventId}/availability`,
          { status: 'maybe' },
        )
      ).status,
      403,
      'Reconnection does not grant managed-child editing',
    );
    await manager.bringToFront();
    await click(manager, 'Refresh links');
    await manager.waitForFunction(() =>
      document.body.textContent.includes('QA Alex Sibling'),
    );
    await shot(manager, 'parent-linked');
    for (const [p, label] of [
      [profile, 'profile'],
      [calendar, 'calendar'],
    ]) {
      last = p;
      await p.bringToFront();
      await click(p, 'Refresh');
      await p.waitForFunction(
        () => document.body.textContent.includes('QA Alex Sibling'),
        { timeout: 30000, polling: 250 },
      );
      await shot(p, label + '-restored');
      await p.reload({ waitUntil: 'networkidle0' });
      await p.waitForFunction(
        () => document.body.textContent.includes('QA Alex Sibling'),
        { timeout: 30000, polling: 250 },
      );
    }
    assert.deepEqual(await records(target), targetBefore);
    assert.deepEqual(await records(other), otherBefore);
    assert.deepEqual(
      (
        await db.query(
          'SELECT * FROM guardian_links WHERE guardian_id=$1 AND child_id=$2',
          [parent.user.id, other.childId],
        )
      ).rows,
      siblingLink,
    );
    assert(
      (
        await request(
          athlete,
          '/team-hub/sessions?month=' + dateAt(-1).slice(0, 7),
        )
      ).data.some((e) => e.id === pastId && e.attendance_status === 'verified'),
    );
    assert.equal(
      (
        await request(
          siblingAuth,
          `/team-hub/sessions/${other.eventId}/availability`,
          { status: 'maybe', note: 'Sibling unaffected by reconnection' },
        )
      ).status,
      201,
    );
    assert.equal(
      (
        await request(
          other.auth,
          `/team-hub/sessions/${other.eventId}/availability`,
        )
      ).data.counts.maybe,
      1,
    );
    console.log(
      'PASS fresh mobile athlete approval restores read-only access; records, attendance and sibling link unchanged',
    );
  } catch (e) {
    if (last)
      await last
        .screenshot({ path: 'output/athlete-revoke-live-failure.png' })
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
          await db.query(
            "DELETE FROM users WHERE id=$1 AND (email IS NULL OR email LIKE 'qa-unlink-%@example.com')",
            [f.childId],
          );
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
