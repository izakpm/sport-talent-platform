// Opt-in deployed-services test. Creates isolated children, teams, sessions and a second coach; removes all temporary records afterwards.
if (process.env.RUN_LIVE_TWO_PARENT_ACCESS_TEST !== '1')
  throw Error(
    'Set RUN_LIVE_TWO_PARENT_ACCESS_TEST=1 to authorize temporary live test data.',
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
  title = 'Mobile two parent access ' + Date.now();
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
      path: `output/two-parent-access-live-${label}-${width}.png`,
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
    console.log('Starting two-parent access isolation test');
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
    const invite = await createAccepted();
    assert.equal((await confirm(invite)).status, 409);
    const pp = await open(parent, '/dashboard/parents/connections');
    await parentApprove(pp);
    const approved = (
      await db.query('SELECT * FROM team_invitations WHERE id=$1', [invite])
    ).rows[0];
    assert.equal(approved.status, 'pending');
    assert(approved.parent_approved_at);
    const cp = await open(coachA, '/dashboard/coaches/teams/' + invitationTeam);
    await click(cp, 'Review player');
    await cp.waitForSelector('dialog input[type=checkbox]');
    await cp.click('dialog input[type=checkbox]');
    await click(cp, 'Confirm and link player', 'dialog');
    await cp.waitForFunction(() => !document.querySelector('dialog[open]'));
    const membership = (
      await db.query(
        'SELECT * FROM coach_player_accounts WHERE team_id=$1 AND user_id=$2',
        [invitationTeam, target.childId],
      )
    ).rows;
    assert.equal(membership.length, 1);
    const confirmed = (
      await db.query('SELECT * FROM team_invitations WHERE id=$1', [invite])
    ).rows[0];
    assert.equal(confirmed.status, 'confirmed');
    const sessionTitle = title + ' confirmed team session';
    assert.equal(
      (
        await request(
          coachA,
          `/coach-planning/teams/${invitationTeam}/events`,
          {
            team_id: invitationTeam,
            title: sessionTitle,
            kind: 'practice',
            date,
            start_time: '18:00',
            end_time: '19:00',
          },
        )
      ).status,
      201,
    );
    const event = (
      await db.query('SELECT * FROM coach_schedule_events WHERE team_id=$1', [
        invitationTeam,
      ])
    ).rows[0];
    assert.equal(
      (
        await request(athlete, `/team-hub/sessions/${event.id}/availability`, {
          status: 'going',
          note: 'Confirmed athlete',
        })
      ).status,
      201,
    );
    const newTeamBefore = await records({
      teamId: invitationTeam,
      childId: target.childId,
    });
    const targetAfterConfirm = await records(target);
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
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int n FROM guardian_links WHERE child_id=$1 AND status='accepted'",
          [target.childId],
        )
      ).rows[0].n,
      2,
    );
    assert.equal(
      (await request(parent, `/guardian/links/${secondLink.id}/remove`, {}))
        .status,
      404,
      'One parent cannot remove the other parent link',
    );
    const secondCalendar = await open(
      second,
      '/dashboard/parents/calendar?child=' + target.childId,
    );
    await secondCalendar.waitForSelector('input[type=month]');
    await set(secondCalendar, 'input[type=month]', month);
    await clickSession(secondCalendar, sessionTitle);
    await secondCalendar.waitForSelector('dialog[open]');
    const secondProfile = await open(
      second,
      '/dashboard/parents/children/profiles?child=' + target.childId,
    );
    await secondProfile.waitForFunction(() =>
      document.body.textContent.includes('QA Alex Sibling'),
    );

    const calendar = await open(
      parent,
      '/dashboard/parents/calendar?child=' + target.childId,
    );
    await calendar.waitForSelector('input[type=month]');
    await set(calendar, 'input[type=month]', month);
    await clickSession(calendar, sessionTitle);
    await calendar.waitForSelector('dialog[open]');
    const profile = await open(
      parent,
      '/dashboard/parents/children/profiles?child=' + target.childId,
    );
    await profile.waitForFunction(() =>
      document.body.textContent.includes('QA Alex Sibling'),
    );
    await pp.bringToFront();
    await pp.reload({ waitUntil: 'networkidle0' });
    await pp.waitForFunction(() =>
      document.body.textContent.includes('QA Alex Sibling'),
    );
    const ap = await open(athlete, '/dashboard/athlete/connections');
    await ap.waitForFunction(() =>
      document
        .querySelector('#parent-links')
        ?.textContent.includes('qa-second-parent-'),
    );
    for (const article of await ap.$$('#parent-links article'))
      if (
        await article.evaluate((e) => e.textContent.includes('parent@test.com'))
      ) {
        for (const button of await article.$$('button'))
          if (
            await button.evaluate(
              (e) => e.textContent.trim() === 'Remove access',
            )
          ) {
            await button.evaluate((e) =>
              e.scrollIntoView({ block: 'center', behavior: 'instant' }),
            );
            await button.click();
            break;
          }
      }
    await ap.waitForFunction(
      () =>
        !document
          .querySelector('#parent-links')
          ?.textContent.includes('parent@test.com'),
    );
    assert(
      await ap.evaluate(() =>
        document
          .querySelector('#parent-links')
          ?.textContent.includes('qa-second-parent-'),
      ),
    );
    assert.equal(
      (
        await db.query('SELECT status FROM guardian_links WHERE id=$1', [
          link.id,
        ])
      ).rows[0].status,
      'revoked',
    );
    for (const path of [
      '/athlete-profile',
      '/team-hub/teams',
      '/team-hub/calendar?month=' + month,
      '/team-hub/matches',
      '/team-hub/feed',
      `/team-hub/sessions/${event.id}/availability`,
    ])
      assert.equal((await request(parentAuth, path)).status, 403);
    for (const path of [
      '/athlete-profile',
      '/team-hub/teams',
      '/team-hub/calendar?month=' + month,
      '/team-hub/matches',
      '/team-hub/feed',
      `/team-hub/sessions/${event.id}/availability`,
    ])
      assert.equal(
        (await request(secondAuth, path)).status,
        200,
        'Other parent keeps ' + path,
      );
    assert.equal(
      (await request({ ...second, childId: other.childId }, '/athlete-profile'))
        .status,
      403,
      'Other child is not exposed to the second parent',
    );
    assert.equal(
      (
        await request(
          secondAuth,
          `/team-hub/sessions/${event.id}/availability`,
          { status: 'maybe' },
        )
      ).status,
      403,
      'Second parent remains view-only',
    );
    assert.deepEqual(
      (
        await db.query('SELECT * FROM guardian_links WHERE id=$1', [
          secondLink.id,
        ])
      ).rows[0],
      secondLinkBefore,
    );
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int n FROM guardian_links WHERE child_id=$1 AND status='accepted'",
          [target.childId],
        )
      ).rows[0].n,
      1,
    );
    console.log(
      'PASS revocation removes only the selected parent; second parent keeps read access without access to unrelated children',
    );
    const invitations = await request(parent, '/guardian/team-invites');
    assert.equal(invitations.status, 200);
    assert(
      !invitations.data.some((i) => i.child_id === target.childId),
      'Revoked parent must not retain child invitation details',
    );
    assert.deepEqual(
      (
        await db.query(
          'SELECT * FROM coach_player_accounts WHERE team_id=$1 AND user_id=$2',
          [invitationTeam, target.childId],
        )
      ).rows,
      membership,
    );
    assert.deepEqual(
      (await db.query('SELECT * FROM team_invitations WHERE id=$1', [invite]))
        .rows[0],
      confirmed,
    );
    assert.deepEqual(
      await records({ teamId: invitationTeam, childId: target.childId }),
      newTeamBefore,
    );
    assert.deepEqual(await records(target), targetAfterConfirm);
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
      (await request(athlete, '/team-hub/teams')).data.some(
        (t) => t.id === invitationTeam,
      ),
    );
    assert(
      (await request(athlete, '/team-hub/calendar?month=' + month)).data.some(
        (e) => e.id === event.id,
      ),
    );
    assert(
      (
        await request(
          athlete,
          '/team-hub/sessions?month=' + dateAt(-1).slice(0, 7),
        )
      ).data.some((e) => e.id === pastId && e.attendance_status === 'verified'),
    );
    console.log(
      'PASS confirmed membership and records preserved; revoked parent denied child data including invitation history',
    );
    for (const [p, label] of [
      [pp, 'connections'],
      [calendar, 'calendar'],
      [profile, 'profile'],
    ]) {
      last = p;
      await p.bringToFront();
      await p.waitForFunction(
        () =>
          !document.body.textContent.includes('QA Alex Sibling') &&
          !document.querySelector('dialog[open]'),
        { timeout: 20000, polling: 250 },
      );
      await shot(p, label + '-revoked');
    }
    await ap.bringToFront();
    await ap.goto('https://playverified.app/dashboard/athlete/calendar', {
      waitUntil: 'networkidle0',
    });
    await ap.waitForSelector('input[type=month]');
    await set(ap, 'input[type=month]', month);
    await ap.waitForFunction(
      (t) => document.body.textContent.includes(t),
      {},
      sessionTitle,
    );
    await shot(ap, 'athlete-still-in-team');
    assert.equal(
      (
        await request(athlete, `/team-hub/sessions/${event.id}/availability`, {
          status: 'maybe',
          note: 'Still a member after parent revocation',
        })
      ).status,
      201,
    );
    assert.equal(
      (await request(coachA, `/team-hub/sessions/${event.id}/availability`))
        .data.counts.maybe,
      1,
    );
    assert.equal(
      (
        await request(
          siblingAuth,
          `/team-hub/sessions/${other.eventId}/availability`,
          { status: 'maybe', note: 'Sibling unaffected' },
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
    await cp.bringToFront();
    await cp.reload({ waitUntil: 'networkidle0' });
    await cp.waitForSelector('button[aria-label="Edit QA Alex Sibling"]');
    await shot(cp, 'coach-retains-player');
    for (const [p, label] of [
      [secondCalendar, 'calendar'],
      [secondProfile, 'profile'],
    ]) {
      last = p;
      await p.bringToFront();
      await p.reload({ waitUntil: 'networkidle0' });
      await p.waitForFunction(
        () => document.body.textContent.includes('QA Alex Sibling'),
        { timeout: 20000, polling: 250 },
      );
      await shot(p, 'second-parent-' + label);
    }
    assert.equal(
      (await request(secondAuth, `/team-hub/sessions/${event.id}/availability`))
        .data.response.status,
      'maybe',
    );
    assert.deepEqual(
      (
        await db.query('SELECT * FROM guardian_links WHERE id=$1', [
          secondLink.id,
        ])
      ).rows[0],
      secondLinkBefore,
    );
    console.log(
      'PASS second parent mobile access and updated availability remain visible; athlete membership, records and sibling access preserved',
    );
  } catch (e) {
    if (last)
      await last
        .screenshot({ path: 'output/two-parent-access-live-failure.png' })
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
