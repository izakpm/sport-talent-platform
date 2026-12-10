// Opt-in deployed-services test. Creates isolated children, teams, sessions and a second coach; removes all temporary records afterwards.
if (process.env.RUN_LIVE_RECURRING_PARENT_TEST !== '1')
  throw Error(
    'Set RUN_LIVE_RECURRING_PARENT_TEST=1 to authorize temporary live test data.',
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
  title = 'Mobile recurring reschedule ' + Date.now(),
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
      path: `output/recurring-parent-live-${label}-${width}.png`,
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

    const changed = fixtures[0],
      sibling = fixtures[1];
    const before = (
      await db.query('SELECT * FROM coach_schedule_events WHERE id=$1', [
        sibling.eventId,
      ])
    ).rows[0];
    const siblingResponse = (
      await db.query('SELECT * FROM session_availability WHERE event_id=$1', [
        sibling.eventId,
      ])
    ).rows[0];
    const originalPosts = (
      await db.query(
        'SELECT * FROM coach_team_posts WHERE team_id=$1 ORDER BY id',
        [sibling.teamId],
      )
    ).rows;
    const pc = await open(
      parent,
      '/dashboard/parents/calendar?child=' + changed.childId,
    );
    await clickSession(pc, changed.title);
    await pc.waitForSelector('dialog select');
    assert.equal(await pc.$eval('dialog select', (e) => e.value), 'going');
    const ps = await open(
      parent,
      '/dashboard/parents/calendar?child=' + sibling.childId,
    );
    await clickSession(ps, sibling.title);
    await ps.waitForSelector('dialog select');
    const observer = await open(
      changed.auth,
      '/dashboard/coaches/schedule?team=' + changed.teamId,
    );
    await clickSession(observer, changed.title);
    await observer.waitForSelector('dialog[open]');
    await click(observer, 'Availability', 'dialog');
    const cp = changed.page;
    last = cp;
    await click(cp, 'Session details', 'dialog');
    const updated = {
      date: dateAt(2),
      start_time: '18:00',
      end_time: '19:00',
      venue: 'New pitch for parent reconfirmation',
    };
    await set(cp, 'dialog input[type=date]', updated.date);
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
        i ? updated.end_time : updated.start_time,
      );
    await set(
      cp,
      'dialog input[placeholder="Where is the team meeting?"]',
      updated.venue,
    );
    await cp.setViewport({
      width: 320,
      height: 844,
      isMobile: true,
      hasTouch: true,
    });
    await click(cp, 'Save changes', 'dialog');
    await cp.waitForFunction(() => !document.querySelector('dialog[open]'));
    const stored = (
      await db.query(
        'SELECT date::text,start_time::text,end_time::text,venue FROM coach_schedule_events WHERE id=$1',
        [changed.eventId],
      )
    ).rows[0];
    assert.equal(stored.date, updated.date);
    assert.equal(stored.start_time, '18:00:00');
    assert.equal(stored.end_time, '19:00:00');
    assert.equal(stored.venue, updated.venue);
    assert.equal(
      (
        await request(
          { ...parent, childId: changed.childId },
          `/team-hub/sessions/${changed.eventId}/availability`,
        )
      ).data.response.status,
      'needs_confirmation',
    );
    await observer.waitForSelector(
      'dialog [data-status="needs_confirmation"]',
      { timeout: 25000 },
    );
    console.log(
      'PASS coach mobile date/time/venue edit invalidates only the affected confirmation',
    );
    last = pc;
    if (month !== updated.date.slice(0, 7)) {
      await pc.reload({ waitUntil: 'networkidle0' });
      await set(pc, 'input[type=month]', updated.date.slice(0, 7));
      await clickSession(pc, changed.title);
    }
    await pc.waitForFunction(
      (v) => {
        const d = document.querySelector('dialog[open]');
        return (
          d?.textContent.includes(v.venue) &&
          d.textContent.includes(v.start_time) &&
          d.textContent.includes('Confirm new time')
        );
      },
      { timeout: 70000 },
      updated,
    );
    assert.equal(
      await pc.$$eval('dialog section[aria-label] select', (es) => es.length),
      1,
    );
    assert(
      await pc.evaluate(
        (name) => document.querySelector('dialog').textContent.includes(name),
        changed.name,
      ),
    );
    assert(
      !(await pc.evaluate(
        (name) => document.querySelector('dialog').textContent.includes(name),
        sibling.name,
      )),
    );
    await shot(pc, 'correct-child-reconfirm');
    assert.deepEqual(
      (
        await db.query('SELECT * FROM coach_schedule_events WHERE id=$1', [
          sibling.eventId,
        ])
      ).rows[0],
      before,
    );
    assert.deepEqual(
      (
        await db.query('SELECT * FROM session_availability WHERE event_id=$1', [
          sibling.eventId,
        ])
      ).rows[0],
      siblingResponse,
    );
    assert.deepEqual(
      (
        await db.query(
          'SELECT * FROM coach_team_posts WHERE team_id=$1 ORDER BY id',
          [sibling.teamId],
        )
      ).rows,
      originalPosts,
    );
    assert.equal(
      await ps.$eval('dialog select', (e) => e.value),
      sibling.status,
    );
    assert(
      !(await ps.evaluate(() =>
        document
          .querySelector('dialog')
          .textContent.includes('Confirm new time'),
      )),
    );
    console.log(
      'PASS only the correct child is prompted; sibling session, response and feed unchanged',
    );
    await pc.setViewport({
      width: 320,
      height: 844,
      isMobile: true,
      hasTouch: true,
    });
    await pc.select('dialog select', 'maybe');
    const note = 'Parent checking transport for the new time';
    await pc.$eval(
      'dialog textarea',
      (e, v) => {
        Object.getOwnPropertyDescriptor(
          HTMLTextAreaElement.prototype,
          'value',
        ).set.call(e, v);
        e.dispatchEvent(new Event('input', { bubbles: true }));
      },
      note,
    );
    await click(pc, 'Save availability', 'dialog');
    await pc.waitForFunction(() =>
      document
        .querySelector('dialog')
        .textContent.includes('Availability saved.'),
    );
    await observer.waitForFunction(
      (n) =>
        [...document.querySelectorAll('dialog li')].some(
          (e) =>
            e.textContent.includes(n) &&
            e.textContent.includes('Responded by parent') &&
            e.querySelector('[data-status="maybe"]'),
        ),
      { timeout: 25000 },
      note,
    );
    const coachState = (
      await request(
        changed.auth,
        `/team-hub/sessions/${changed.eventId}/availability`,
      )
    ).data;
    assert.equal(coachState.counts.maybe, 1);
    assert.equal(coachState.counts.needs_confirmation || 0, 0);
    const response = (
      await db.query('SELECT * FROM session_availability WHERE event_id=$1', [
        changed.eventId,
      ])
    ).rows;
    assert.equal(response.length, 1);
    assert.equal(response[0].user_id, changed.childId);
    assert.equal(response[0].actor_id, parent.user.id);
    assert.equal(response[0].status, 'maybe');
    assert.equal(response[0].note, note);
    assert.equal(response[0].start_time, '18:00:00');
    assert.equal(
      (
        await db.query(
          'SELECT session_date::text FROM session_availability WHERE event_id=$1',
          [changed.eventId],
        )
      ).rows[0].session_date,
      updated.date,
    );
    assert.deepEqual(
      (
        await db.query('SELECT * FROM session_availability WHERE event_id=$1', [
          sibling.eventId,
        ])
      ).rows[0],
      siblingResponse,
    );
    const posts = (
      await db.query(
        'SELECT body FROM coach_team_posts WHERE event_id=$1 AND body LIKE $2',
        [changed.eventId, '%' + updated.venue + '%'],
      )
    ).rows;
    assert.equal(posts.length, 1);
    assert(posts[0].body.includes(updated.date));
    assert(posts[0].body.includes(updated.start_time));
    await shot(pc, 'parent-reconfirmed');
    await shot(observer, 'coach-new-response');
    await shot(ps, 'sibling-unchanged');
    // Reload the child's calendar: the accepted response must not ask for confirmation again.
    await pc.reload({ waitUntil: 'networkidle0' });
    await pc.waitForSelector('input[type=month]');
    await set(pc, 'input[type=month]', updated.date.slice(0, 7));
    await clickSession(pc, changed.title);
    await pc.waitForSelector('dialog select');
    assert.equal(await pc.$eval('dialog select', (e) => e.value), 'maybe');
    assert(
      !(await pc.evaluate(() =>
        document
          .querySelector('dialog')
          .textContent.includes('Confirm new time'),
      )),
    );
    console.log(
      'PASS parent reconfirmation reaches coach with correct counts and attribution, persists on reload, and leaves sibling unchanged',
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
          [changed.eventId],
        )
      ).rows[0].series_id,
      seriesRows[0].series_id,
    );
    for (const id of untouchedIds) {
      const parentState = (
        await request(
          { ...parent, childId: changed.childId },
          `/team-hub/sessions/${id}/availability`,
        )
      ).data;
      assert.equal(parentState.response.status, 'going');
      assert.equal(parentState.response.note, 'Confirmed recurring practice');
      const coachState = (
        await request(changed.auth, `/team-hub/sessions/${id}/availability`)
      ).data;
      assert.equal(coachState.counts.going, 1);
      assert.equal(coachState.counts.needs_confirmation || 0, 0);
    }
    console.log(
      'PASS other recurring occurrences keep exact schedule, responses and posts; only edited occurrence reconfirmed',
    );
  } catch (e) {
    if (last)
      await last
        .screenshot({ path: 'output/recurring-parent-live-failure.png' })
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
