// Opt-in deployed-services test. Creates isolated children, teams, sessions and a second coach; removes all temporary records afterwards.
if (process.env.RUN_LIVE_TWO_PARENT_APPROVAL_TEST !== '1')
  throw Error(
    'Set RUN_LIVE_TWO_PARENT_APPROVAL_TEST=1 to authorize temporary live test data.',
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
  title = 'Mobile two parent approval ' + Date.now();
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
      path: `output/two-parent-approval-live-${label}-${width}.png`,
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
  let browser, last, tempCoachId, tempParentId;
  const fixtures = [];
  const marker = Date.now().toString();
  try {
    console.log('Starting concurrent two-parent approval test');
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
    const invitationTeam = (
      await db.query(
        "INSERT INTO coach_teams(coach_id,name,age_group) VALUES($1,$2,'U12') RETURNING id",
        [coachA.user.id, 'QA approval revocation ' + marker],
      )
    ).rows[0].id;
    fixtures.push({ teamId: invitationTeam });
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
      await p.bringToFront();
      return p;
    }
    async function createAccepted() {
      const invite = await request(
        coachA,
        `/guardian/team-invites/teams/${invitationTeam}`,
        {},
      );
      assert.equal(invite.status, 201);
      assert.equal(
        (
          await request(athlete, '/guardian/team-invites/athlete/accept', {
            token: invite.data.token,
            consent: true,
          })
        ).data.status,
        'awaiting_parent',
      );
      return invite.data.id;
    }
    async function confirm(id) {
      return request(
        coachA,
        `/guardian/team-invites/teams/${invitationTeam}/${id}`,
        { status: 'confirmed' },
      );
    }
    async function noMembership() {
      assert.equal(
        (
          await db.query(
            'SELECT count(*)::int n FROM coach_player_accounts WHERE team_id=$1',
            [invitationTeam],
          )
        ).rows[0].n,
        0,
      );
      assert.equal(
        (
          await db.query(
            'SELECT count(*)::int n FROM coach_team_players WHERE team_id=$1',
            [invitationTeam],
          )
        ).rows[0].n,
        0,
      );
    }
    async function parentApprove(p) {
      await p.bringToFront();
      await click(p, 'Review team invitation');
      await p.waitForSelector('dialog input[type=checkbox]');
      await p.click('dialog input[type=checkbox]');
      await shot(p, 'parent-approval');
      await click(p, 'Approve for coach review', 'dialog');
      await p.waitForFunction(() => !document.querySelector('dialog[open]'));
    }
    tempParentId = (
      await db.query(
        "INSERT INTO users(email,password_hash,password_login_enabled,role,status,first_name,last_name) VALUES($1,$2,true,'GUARDIAN','ACTIVE','QA Second','Parent') RETURNING id",
        ['qa-second-parent-' + marker + '@example.com', hash],
      )
    ).rows[0].id;
    const second = await login(
      'qa-second-parent-' + marker + '@example.com',
      password,
    );
    assert.equal(
      (
        await request(second, '/guardian/requests', {
          email: 'qa-unlink-' + marker + '@example.com',
        })
      ).status,
      201,
    );
    const secondLink = (
      await db.query(
        'SELECT * FROM guardian_links WHERE guardian_id=$1 AND child_id=$2',
        [tempParentId, target.childId],
      )
    ).rows[0];
    assert.equal(secondLink.status, 'pending');
    assert.equal(
      (
        await request(athlete, `/guardian/requests/${secondLink.id}`, {
          status: 'accepted',
        })
      ).status,
      201,
    );
    const secondLinkBefore = (
      await db.query('SELECT * FROM guardian_links WHERE id=$1', [
        secondLink.id,
      ])
    ).rows[0];
    const secondAuth = { ...second, childId: target.childId };
    const invite = await createAccepted();
    assert.equal((await confirm(invite)).status, 409);
    const p1 = await open(parent, '/dashboard/parents/connections');
    const p2 = await open(second, '/dashboard/parents/connections');
    for (const [p, label] of [
      [p1, 'first-parent'],
      [p2, 'second-parent'],
    ]) {
      await p.bringToFront();
      await click(p, 'Review team invitation');
      await p.waitForSelector('dialog input[type=checkbox]');
      await p.click('dialog input[type=checkbox]');
      await shot(p, label + '-ready');
    }
    const approvalPath = `/guardian/team-invites/${invite}/parent-approval`;
    const responses = [p1, p2].map((p) =>
      p.waitForResponse(
        (r) =>
          r.url().endsWith(approvalPath) && r.request().method() === 'POST',
      ),
    );
    // Submit both already-open mobile forms without waiting for either network response.
    await Promise.all(
      [p1, p2].map((p) =>
        p.$eval('dialog form', (form) => form.requestSubmit()),
      ),
    );
    const statuses = await Promise.all(
      responses.map(async (r) => (await r).status()),
    );
    assert.deepEqual(
      [...statuses].sort(),
      [201, 409],
      'First approval wins; second approval is rejected without requiring it',
    );
    const approved = (
      await db.query('SELECT * FROM team_invitations WHERE id=$1', [invite])
    ).rows[0];
    assert.equal(approved.status, 'pending');
    assert(approved.parent_approved_at);
    const winner = statuses[0] === 201 ? parent : second;
    assert.equal(approved.guardian_id, winner.user.id);
    assert.equal(
      approved.guardian_link_id,
      statuses[0] === 201 ? link.id : secondLink.id,
    );
    await noMembership();
    for (const auth of [parent, second])
      assert.equal(
        (
          await request(auth, approvalPath, {
            status: 'approved',
            guardian_confirmed: true,
          })
        ).status,
        409,
      );
    assert.deepEqual(
      (await db.query('SELECT * FROM team_invitations WHERE id=$1', [invite]))
        .rows[0],
      approved,
    );
    console.log(
      'PASS simultaneous parent submissions yield one approval; either parent alone is sufficient and retries cannot overwrite consent',
    );
    const cp1 = await open(
      coachA,
      '/dashboard/coaches/teams/' + invitationTeam,
    );
    const cp2 = await open(
      coachA,
      '/dashboard/coaches/teams/' + invitationTeam,
    );
    for (const [p, label] of [
      [cp1, 'first-coach-tab'],
      [cp2, 'second-coach-tab'],
    ]) {
      await p.bringToFront();
      await click(p, 'Review player');
      await p.waitForSelector('dialog input[type=checkbox]');
      await p.click('dialog input[type=checkbox]');
      await shot(p, label + '-ready');
    }
    const confirmationPath = `/guardian/team-invites/teams/${invitationTeam}/${invite}`;
    const confirmations = [cp1, cp2].map((p) =>
      p.waitForResponse(
        (r) =>
          r.url().endsWith(confirmationPath) && r.request().method() === 'POST',
      ),
    );
    await Promise.all(
      [cp1, cp2].map((p) =>
        p.$eval('dialog form', (form) => form.requestSubmit()),
      ),
    );
    const confirmationStatuses = await Promise.all(
      confirmations.map(async (r) => (await r).status()),
    );
    assert.deepEqual([...confirmationStatuses].sort(), [201, 409]);
    assert.equal(
      (
        await db.query('SELECT status FROM team_invitations WHERE id=$1', [
          invite,
        ])
      ).rows[0].status,
      'confirmed',
    );
    const membership = (
      await db.query(
        'SELECT * FROM coach_player_accounts WHERE team_id=$1 AND user_id=$2',
        [invitationTeam, target.childId],
      )
    ).rows;
    assert.equal(membership.length, 1);
    assert.equal(
      (
        await db.query(
          'SELECT count(*)::int n FROM coach_team_players WHERE team_id=$1',
          [invitationTeam],
        )
      ).rows[0].n,
      1,
    );
    assert.equal((await confirm(invite)).status, 409);
    assert.deepEqual(
      (
        await db.query(
          'SELECT * FROM coach_player_accounts WHERE team_id=$1 AND user_id=$2',
          [invitationTeam, target.childId],
        )
      ).rows,
      membership,
    );
    assert(
      (await request(athlete, '/team-hub/teams')).data.some(
        (t) => t.id === invitationTeam,
      ),
    );
    assert.deepEqual(await records(target), targetBefore);
    assert.deepEqual(await records(other), otherBefore);
    assert.deepEqual(
      (
        await db.query('SELECT * FROM guardian_links WHERE id=$1', [
          secondLink.id,
        ])
      ).rows[0],
      secondLinkBefore,
    );
    assert.deepEqual(
      (
        await db.query(
          'SELECT * FROM guardian_links WHERE guardian_id=$1 AND child_id=$2',
          [parent.user.id, other.childId],
        )
      ).rows,
      siblingLink,
    );
    const loser = statuses[0] === 201 ? p2 : p1;
    last = loser;
    await loser.bringToFront();
    await loser.reload({ waitUntil: 'networkidle0' });
    await shot(loser, 'other-parent-after-approval');
    const coachLoser = confirmationStatuses[0] === 201 ? cp2 : cp1;
    last = coachLoser;
    await coachLoser.bringToFront();
    await coachLoser.waitForFunction(
      () =>
        document
          .querySelector('dialog')
          ?.textContent.includes('no longer active'),
      { timeout: 15000, polling: 250 },
    );
    await shot(coachLoser, 'duplicate-confirmation-blocked');
    console.log(
      'PASS simultaneous mobile coach submissions create exactly one roster membership; retries blocked and existing child/sibling records unchanged',
    );
  } catch (e) {
    if (last)
      await last
        .screenshot({
          path: 'output/two-parent-approval-live-failure.png',
        })
        .catch(() => {});
    throw e;
  } finally {
    try {
      for (const f of [...fixtures].reverse()) {
        if (f.teamId) {
          await db.query('DELETE FROM team_invitations WHERE team_id=$1', [
            f.teamId,
          ]);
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
      if (tempParentId)
        await db.query('DELETE FROM users WHERE id=$1 AND email=$2', [
          tempParentId,
          'qa-second-parent-' + marker + '@example.com',
        ]);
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
