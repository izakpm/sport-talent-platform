// Opt-in deployed-services test. Creates isolated children, teams, sessions and a second coach; removes all temporary records afterwards.
if (process.env.RUN_LIVE_RECURRING_CANCEL_TEST !== '1')
  throw Error(
    'Set RUN_LIVE_RECURRING_CANCEL_TEST=1 to authorize temporary live test data.',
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
  title = 'Mobile recurring cancellation ' + Date.now(),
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
      path: `output/recurring-cancel-live-${label}-${width}.png`,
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
        ...(f === fixtures[0]
          ? {
              repeat: {
                until: dateAt(15),
                weekdays: [new Date(date + 'T12:00:00Z').getUTCDay()],
              },
            }
          : {}),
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
          'SELECT id FROM coach_schedule_events WHERE team_id=$1 AND title=$2 ORDER BY date',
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
    const seriesRows = (
      await db.query(
        'SELECT * FROM coach_schedule_events WHERE team_id=$1 ORDER BY date',
        [fixtures[0].teamId],
      )
    ).rows;
    assert.equal(seriesRows.length, 3);
    assert(seriesRows[0].series_id);
    assert(seriesRows.every((e) => e.series_id === seriesRows[0].series_id));
    const untouchedIds = seriesRows
      .filter((e) => e.id !== fixtures[0].eventId)
      .map((e) => e.id);
    for (const id of untouchedIds)
      assert.equal(
        (
          await request(
            { ...parent, childId: fixtures[0].childId },
            `/team-hub/sessions/${id}/availability`,
            { status: 'going', note: 'Confirmed recurring practice' },
          )
        ).status,
        201,
      );
    const unchangedEvents = (
      await db.query(
        'SELECT * FROM coach_schedule_events WHERE id=ANY($1::uuid[]) ORDER BY id',
        [untouchedIds],
      )
    ).rows;
    const unchangedResponses = (
      await db.query(
        'SELECT * FROM session_availability WHERE event_id=ANY($1::uuid[]) ORDER BY event_id',
        [untouchedIds],
      )
    ).rows;
    const unchangedPosts = (
      await db.query(
        'SELECT * FROM coach_team_posts WHERE event_id=ANY($1::uuid[]) ORDER BY id',
        [untouchedIds],
      )
    ).rows;
    console.log(
      'PASS real recurrence API created three linked occurrences; surrounding sessions confirmed',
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
      await p.waitForSelector('input[type=month]');
      await set(p, 'input[type=month]', month);
      return p;
    }
    const pp = await open(parent, '/dashboard/parents/calendar');
    await pp.waitForFunction(
      (titles) => titles.every((t) => document.body.textContent.includes(t)),
      {},
      fixtures.map((f) => f.title),
    );
    await shot(pp, 'parent-all-teams');
    for (const f of fixtures) {
      f.page = await open(
        f.auth,
        '/dashboard/coaches/schedule?team=' + f.teamId,
      );
      assert(
        !(await f.page.evaluate(
          (t) => document.body.textContent.includes(t),
          fixtures.find((x) => x !== f).title,
        )),
      );
      await clickSession(f.page, f.title);
      await f.page.waitForSelector('dialog[open]');
      await click(f.page, 'Availability', 'dialog');
      await f.page.waitForSelector('dialog [data-status="needs_confirmation"]');
    }
    console.log(
      'PASS parent sees both teams while each coach schedule shows only their own session',
    );
    for (let i = 0; i < fixtures.length; i++) {
      const f = fixtures[i],
        other = fixtures[1 - i];
      await pp.select('select[aria-label="Show children"]', f.childId);
      await pp.waitForFunction(
        ({ yes, no }) =>
          document.body.textContent.includes(yes) &&
          !document.body.textContent.includes(no),
        {},
        { yes: f.title, no: other.title },
      );
      const calendar = await request(
        { ...parent, childId: f.childId },
        '/team-hub/calendar?month=' + month,
      );
      assert.equal(calendar.status, 200);
      assert(calendar.data.some((e) => e.id === f.eventId));
      assert(!calendar.data.some((e) => e.id === other.eventId));
      await clickSession(pp, f.title);
      await pp.waitForSelector('dialog[open]');
      await pp.waitForFunction(() =>
        document
          .querySelector('dialog')
          ?.textContent.includes('Confirm new time'),
      );
      assert.equal(
        await pp.$$eval('dialog section[aria-label] select', (es) => es.length),
        1,
      );
      assert(
        await pp.evaluate(
          (name) => document.querySelector('dialog').textContent.includes(name),
          f.name,
        ),
      );
      assert(
        !(await pp.evaluate(
          (name) => document.querySelector('dialog').textContent.includes(name),
          other.name,
        )),
      );
      f.status = i === 0 ? 'going' : 'unavailable';
      f.note = i === 0 ? 'Alex has transport' : 'Jamie cannot attend';
      await pp.select('dialog select', f.status);
      await pp.$eval(
        'dialog textarea',
        (e, n) => {
          Object.getOwnPropertyDescriptor(
            HTMLTextAreaElement.prototype,
            'value',
          ).set.call(e, n);
          e.dispatchEvent(new Event('input', { bubbles: true }));
        },
        f.note,
      );
      await click(pp, 'Save availability', 'dialog');
      await pp.waitForFunction(() =>
        document
          .querySelector('dialog')
          ?.textContent.includes('Availability saved.'),
      );
      await f.page.waitForFunction(
        ({ name, note, status }) =>
          [...document.querySelectorAll('dialog li')].some(
            (e) =>
              e.querySelector('strong')?.textContent.trim() === name &&
              e.textContent.includes(note) &&
              e.textContent.includes('Responded by parent') &&
              e.querySelector('[data-status="' + status + '"]'),
          ),
        { timeout: 25000 },
        { name: f.name, note: f.note, status: f.status },
      );
      const own = (
        await request(f.auth, `/team-hub/sessions/${f.eventId}/availability`)
      ).data;
      assert.equal(own.players.length, 1);
      assert.equal(own.players[0].id, f.playerId);
      assert.equal(own.players[0].status, f.status);
      assert.equal(own.counts[f.status], 1);
      await shot(pp, 'parent-child-' + i);
      await shot(f.page, 'coach-' + i);
      await pp.click('dialog button[aria-label="Close dialog"]');
    }
    console.log(
      'PASS individual child filters, separate responses, notes and coach counts',
    );
    for (const f of fixtures) {
      const other = fixtures.find((x) => x !== f);
      assert.equal(
        (
          await request(
            f.auth,
            `/team-hub/sessions/${other.eventId}/availability`,
          )
        ).status,
        403,
      );
      assert.equal(
        (
          await request(
            f.auth,
            `/team-hub/sessions/${other.eventId}/availability`,
            { status: 'going', note: 'Denied cross-team write' },
          )
        ).status,
        403,
      );
      assert.equal(
        (
          await request(
            { ...parent, childId: f.childId },
            `/team-hub/sessions/${other.eventId}/availability`,
          )
        ).status,
        403,
      );
      assert.equal(
        (
          await request(
            { ...parent, childId: f.childId },
            `/team-hub/sessions/${other.eventId}/availability`,
            { status: 'going', note: 'Denied wrong-child write' },
          )
        ).status,
        403,
      );
      const rows = (
        await db.query(
          'SELECT user_id,actor_id,status,note,start_time::text FROM session_availability WHERE event_id=$1',
          [f.eventId],
        )
      ).rows;
      assert.equal(rows.length, 1);
      assert.equal(rows[0].user_id, f.childId);
      assert.equal(rows[0].actor_id, parent.user.id);
      assert.equal(rows[0].status, f.status);
      assert.equal(rows[0].note, f.note);
      assert.equal(rows[0].start_time, '17:00:00');
      assert.equal(
        (
          await db.query(
            'SELECT count(*)::int n FROM coach_session_attendance WHERE event_id=$1',
            [f.eventId],
          )
        ).rows[0].n,
        0,
      );
    }
    console.log(
      'PASS both coaches denied cross-team reads/writes; wrong-child requests denied; stored responses unchanged',
    );

    const cancelled = fixtures[0],
      unaffected = fixtures[1];
    const before = (
      await db.query('SELECT * FROM coach_schedule_events WHERE id=$1', [
        unaffected.eventId,
      ])
    ).rows[0];
    const siblingResponse = (
      await db.query('SELECT * FROM session_availability WHERE event_id=$1', [
        unaffected.eventId,
      ])
    ).rows[0];
    const parentCancelled = await open(
      parent,
      '/dashboard/parents/calendar?child=' + cancelled.childId,
    );
    await clickSession(parentCancelled, cancelled.title);
    await parentCancelled.waitForSelector('dialog select');
    const parentSibling = await open(
      parent,
      '/dashboard/parents/calendar?child=' + unaffected.childId,
    );
    await clickSession(parentSibling, unaffected.title);
    await parentSibling.waitForSelector('dialog select');
    // Keep an independent coach observer on the session while the mobile coach cancels.
    const observer = await open(
      cancelled.auth,
      '/dashboard/coaches/schedule?team=' + cancelled.teamId,
    );
    const cp = cancelled.page;
    last = cp;
    await cp.click('dialog button[aria-label="Close dialog"]');
    await clickSession(cp, cancelled.title);
    await cp.waitForSelector('dialog[open]');
    await click(cp, 'Cancel this session and notify the team', 'dialog');
    const reason = 'Temporary cancellation test: pitch unavailable';
    await cp.type('dialog textarea', reason);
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
          [cancelled.eventId],
        )
      ).rows[0].cancelled,
      true,
    );
    const closed = await request(
      { ...parent, childId: cancelled.childId },
      `/team-hub/sessions/${cancelled.eventId}/availability`,
    );
    assert.equal(closed.status, 200);
    assert.equal(closed.data.can_respond, false);
    assert.equal(
      (
        await request(
          { ...parent, childId: cancelled.childId },
          `/team-hub/sessions/${cancelled.eventId}/availability`,
          { status: 'maybe', note: 'Must not overwrite' },
        )
      ).status,
      409,
    );
    const oldResponse = (
      await request(
        { ...parent, childId: cancelled.childId },
        `/team-hub/sessions/${cancelled.eventId}/availability`,
      )
    ).data.response;
    assert.equal(oldResponse.status, cancelled.status);
    assert.equal(oldResponse.note, cancelled.note);
    console.log(
      'PASS mobile cancellation closes availability and rejects further parent changes',
    );
    last = parentCancelled;
    await parentCancelled.waitForFunction(
      () =>
        document
          .querySelector('dialog[open]')
          ?.textContent.includes('This session has been cancelled.'),
      { timeout: 70000 },
    );
    assert.equal(await parentCancelled.$('dialog select'), null);
    assert.equal(await parentCancelled.$('dialog textarea'), null);
    await observer.waitForFunction(
      (t) =>
        [...document.querySelectorAll('button')].some(
          (b) =>
            b.textContent.includes(t) && b.textContent.includes('Cancelled'),
        ),
      { timeout: 70000 },
      cancelled.title,
    );
    await shot(parentCancelled, 'parent-cancelled');
    await shot(observer, 'coach-cancelled');
    console.log(
      'PASS already-open parent details and coach schedule show cancellation',
    );
    assert.deepEqual(
      (
        await db.query('SELECT * FROM coach_schedule_events WHERE id=$1', [
          unaffected.eventId,
        ])
      ).rows[0],
      before,
    );
    assert.deepEqual(
      (
        await db.query('SELECT * FROM session_availability WHERE event_id=$1', [
          unaffected.eventId,
        ])
      ).rows[0],
      siblingResponse,
    );
    assert(
      !(await parentSibling.evaluate(() =>
        document
          .querySelector('dialog')
          .textContent.includes('This session has been cancelled.'),
      )),
    );
    assert.equal(
      await parentSibling.$eval('dialog select', (e) => e.value),
      unaffected.status,
    );
    assert.equal(
      (
        await request(
          { ...parent, childId: unaffected.childId },
          `/team-hub/sessions/${unaffected.eventId}/availability`,
        )
      ).data.can_respond,
      true,
    );
    await parentSibling.select('dialog select', 'maybe');
    await click(parentSibling, 'Save availability', 'dialog');
    await parentSibling.waitForFunction(() =>
      document
        .querySelector('dialog')
        .textContent.includes('Availability saved.'),
    );
    await unaffected.page.waitForSelector('dialog [data-status="maybe"]', {
      timeout: 25000,
    });
    assert.equal(
      (
        await request(
          { ...parent, childId: unaffected.childId },
          `/team-hub/sessions/${unaffected.eventId}/availability`,
        )
      ).data.response.status,
      'maybe',
    );
    await shot(parentSibling, 'sibling-still-open');
    const posts = (
      await db.query(
        'SELECT body FROM coach_team_posts WHERE event_id=$1 AND body LIKE $2',
        [cancelled.eventId, '%' + reason + '%'],
      )
    ).rows;
    assert.equal(posts.length, 1);
    assert.equal(
      (
        await db.query(
          'SELECT count(*)::int n FROM coach_team_posts WHERE team_id=$1 AND body LIKE $2',
          [unaffected.teamId, '%' + reason + '%'],
        )
      ).rows[0].n,
      0,
    );
    console.log(
      'PASS sibling session and response unchanged by cancellation; sibling can still respond; notice isolated to cancelled team',
    );

    assert.deepEqual(
      (
        await db.query(
          'SELECT * FROM coach_schedule_events WHERE id=ANY($1::uuid[]) ORDER BY id',
          [untouchedIds],
        )
      ).rows,
      unchangedEvents,
    );
    assert.deepEqual(
      (
        await db.query(
          'SELECT * FROM session_availability WHERE event_id=ANY($1::uuid[]) ORDER BY event_id',
          [untouchedIds],
        )
      ).rows,
      unchangedResponses,
    );
    assert.deepEqual(
      (
        await db.query(
          'SELECT * FROM coach_team_posts WHERE event_id=ANY($1::uuid[]) ORDER BY id',
          [untouchedIds],
        )
      ).rows,
      unchangedPosts,
    );
    assert.equal(
      (
        await db.query(
          'SELECT series_id FROM coach_schedule_events WHERE id=$1',
          [cancelled.eventId],
        )
      ).rows[0].series_id,
      seriesRows[0].series_id,
    );
    for (const id of untouchedIds) {
      const state = (
        await request(
          { ...parent, childId: cancelled.childId },
          `/team-hub/sessions/${id}/availability`,
        )
      ).data;
      assert.equal(state.can_respond, true);
      assert.equal(state.response.status, 'going');
      assert.equal(state.response.note, 'Confirmed recurring practice');
      const coachState = (
        await request(cancelled.auth, `/team-hub/sessions/${id}/availability`)
      ).data;
      assert.equal(coachState.counts.going, 1);
      assert.equal(coachState.counts.needs_confirmation || 0, 0);
    }
    // Inspect another occurrence on the parent's phone after confirming unchanged records.
    await parentCancelled.click('dialog button[aria-label="Close dialog"]');
    const otherDate = await db.query(
      'SELECT date::text FROM coach_schedule_events WHERE id=$1',
      [untouchedIds[0]],
    );
    await set(
      parentCancelled,
      'input[type=month]',
      otherDate.rows[0].date.slice(0, 7),
    );
    const dateLabel = new Date(
      otherDate.rows[0].date + 'T12:00:00Z',
    ).toLocaleDateString('en-ZA', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
    for (const button of await parentCancelled.$$('button')) {
      if (
        await button.evaluate(
          (e, v) =>
            e.textContent.includes(v.title) &&
            e.textContent.includes(v.dateLabel) &&
            e.getBoundingClientRect().width > 0,
          { title: cancelled.title, dateLabel },
        )
      ) {
        await button.evaluate((e) =>
          e.scrollIntoView({ block: 'center', behavior: 'instant' }),
        );
        await button.click();
        break;
      }
    }
    await parentCancelled.waitForSelector('dialog[open] select');
    assert.equal(
      await parentCancelled.$eval('dialog select', (e) => e.value),
      'going',
    );
    assert(
      !(await parentCancelled.evaluate(() =>
        document
          .querySelector('dialog')
          .textContent.includes('This session has been cancelled.'),
      )),
    );
    await shot(parentCancelled, 'other-occurrence-still-open');
    console.log(
      'PASS other recurring occurrences unchanged, still confirmed and open for responses; parent can open an unaffected occurrence',
    );
  } catch (e) {
    if (last)
      await last
        .screenshot({ path: 'output/recurring-cancel-live-failure.png' })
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
