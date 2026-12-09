const fs = require('fs'),
  assert = require('node:assert/strict'),
  { Client } = require('../node_modules/pg');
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
const adapter = { query: async (q, p) => (await db.query(q, p)).rows };
adapter.transaction = (fn) => fn(adapter);
const puppeteer = require(process.env.PUPPETEER_MODULE || 'puppeteer');
process.env.JWT_SECRET = 'isolated-browser-test-only-not-a-production-secret';
process.env.NODE_ENV = 'test';
(async () => {
  await db.connect();
  let app, browser;
  try {
    await db.query('BEGIN');
    // Use the deployed schema; never hold migration locks while testing a live database.
    const [schema] = await adapter.query(
      "SELECT to_regclass('public.team_invitations') IS NOT NULL AS ready",
    );
    assert(
      schema.ready,
      'Apply invitation migrations before running this check',
    );
    const users = await adapter.query(
      "SELECT id,email,role,first_name,last_name,profile_image,session_version FROM users WHERE email IN ('athlete@test.com','coach@test.com','parent@test.com') OR id=(SELECT u.id FROM users u JOIN organisation_users m ON m.user_id=u.id WHERE u.role='SCHOOL' AND upper(m.role)='DEMO_VIEWER' LIMIT 1)",
    );
    const athlete = users.find((u) => u.email === 'athlete@test.com'),
      coach = users.find((u) => u.email === 'coach@test.com'),
      parent = users.find((u) => u.email === 'parent@test.com'),
      school = users.find((u) => u.role === 'SCHOOL');
    const [team] = await adapter.query(
      "INSERT INTO coach_teams(coach_id,name,age_group) VALUES($1,'Temporary browser test team','U16') RETURNING id",
      [coach.id],
    );
    await adapter.query(
      "UPDATE users SET date_of_birth='2011-02-03' WHERE id=$1",
      [athlete.id],
    );
    await adapter.query(
      "UPDATE guardian_links SET mode='view',status='accepted' WHERE guardian_id=$1 AND child_id=$2",
      [parent.id, athlete.id],
    );
    const [event] = await adapter.query(
      "INSERT INTO coach_schedule_events(team_id,title,kind,date,start_time,end_time) VALUES($1,'Invitation flow practice','practice','2026-12-28','16:00','17:00') RETURNING id",
      [team.id],
    );
    const { Test } = require('../node_modules/@nestjs/testing'),
      { Global, Module } = require('../node_modules/@nestjs/common'),
      { DataSource } = require('../node_modules/typeorm'),
      { JwtStrategy } = require('../dist/auth/jwt.strategy');
    class Database {}
    Global()(Database);
    Module({
      providers: [{ provide: DataSource, useValue: adapter }, JwtStrategy],
      exports: [DataSource],
    })(Database);
    const imports = [
      Database,
      ...[
        ['team-hub/availability.module', 'AvailabilityModule'],
        ['schools/coach-directory.module', 'CoachDirectoryModule'],
        ['team-hub/hub.module', 'HubModule'],
        ['coach-planning/planning.module', 'PlanningModule'],
        ['guardian/guardian.module', 'GuardianModule'],
        ['schools/schools.module', 'SchoolsModule'],
        ['notifications/notifications.module', 'NotificationsModule'],
      ].map(([f, n]) => require('../dist/' + f)[n]),
    ];
    const module = await Test.createTestingModule({ imports }).compile();
    app = module.createNestApplication({ logger: false });
    app.enableCors();
    const jwt = require('../node_modules/jsonwebtoken');
    app.use((req, res, next) => {
      if (req.path.startsWith('/users/') || req.path === '/auth/me') {
        try {
          const p = jwt.verify(
            (req.headers.authorization || '').slice(7),
            process.env.JWT_SECRET,
          );
          const u = users.find((u) => u.id === p.sub);
          return res.json(u);
        } catch {
          return res.status(401).json({});
        }
      }
      if (req.path === '/resources/capabilities')
        return res.json({ can_publish: false });
      if (req.path === '/competitions/capabilities')
        return res.json({ can_manage: false });
      if (req.path === '/activities') return res.json([]);
      if (req.path === '/activities/options')
        return res.json({ sports: [], types: [], coaches: [] });
      next();
    });
    await app.listen(3001, '127.0.0.1');
    for (const u of users)
      u.token = jwt.sign(
        { sub: u.id, email: u.email, role: u.role, ver: u.session_version },
        process.env.JWT_SECRET,
        { expiresIn: '10m' },
      );
    const http = async (u, path, body, child) => {
      const r = await fetch('http://127.0.0.1:3001' + path, {
        method: body ? 'POST' : 'GET',
        headers: {
          Authorization: 'Bearer ' + u.token,
          'Content-Type': 'application/json',
          ...(child ? { 'X-Athlete-Id': child } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: r.status, data: await r.json() };
    };
    browser = await puppeteer.launch({
      executablePath: process.env.CHROME_PATH,
      headless: true,
      args: ['--no-proxy-server'],
    });
    async function open(u, path) {
      const context = await browser.createBrowserContext();
      const p = await context.newPage();
      await p.setViewport({ width: 390, height: 844 });
      if (u)
        await p.evaluateOnNewDocument((u) => {
          localStorage.setItem('token', u.token);
          localStorage.setItem('user', JSON.stringify(u));
        }, u);
      await p.goto('http://localhost:3021' + path, {
        waitUntil: 'networkidle0',
      });
      return p;
    }
    async function click(p, label) {
      await p.waitForFunction(
        (t) =>
          [...document.querySelectorAll('button')].some(
            (b) => b.textContent.trim() === t && b.getClientRects().length,
          ),
        {},
        label,
      );
      for (const b of await p.$$('button'))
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
      throw Error('Missing button ' + label);
    }
    async function shot(p, name) {
      for (const width of [390, 320]) {
        await p.setViewport({ width, height: 844 });
        assert(
          !(await p.evaluate(
            () => document.documentElement.scrollWidth > innerWidth + 1,
          )),
          name + ' overflow',
        );
        await p.screenshot({ path: `output/invite-${name}-${width}.png` });
      }
      await p.setViewport({ width: 390, height: 844 });
    }
    async function notification(p, title) {
      await p.click('button[aria-label^="Notifications"]');
      await p.waitForFunction(
        (t) =>
          [...document.querySelectorAll('#notification-panel button')].some(
            (e) => e.textContent.includes(t),
          ),
        {},
        title,
      );
      for (const b of await p.$$('#notification-panel button'))
        if (await b.evaluate((e, t) => e.textContent.includes(t), title)) {
          await b.click();
          return;
        }
    }
    console.log('Coach creating invitation');
    let p = await open(coach, '/dashboard/coaches/teams/' + team.id);
    await click(p, 'Invite player via WhatsApp');
    await p.waitForSelector('dialog input[readonly]');
    const link = await p.$eval('dialog input[readonly]', (e) => e.value);
    assert(link.includes('#invite='));
    const wa = await p.$eval('dialog a[href^="https://wa.me/"]', (e) => e.href);
    assert(new URL(wa).searchParams.get('text').includes(link));
    await shot(p, 'share');
    await p.close();
    console.log('Signed-out invitation entry');
    p = await open(null, new URL(link).pathname + new URL(link).hash);
    await p.waitForSelector('a[href="/login"]');
    assert(await p.evaluate(() => sessionStorage.length > 0));
    assert.equal(new URL(p.url()).hash, '');
    await shot(p, 'signed-out');
    await p.close();
    console.log('Athlete accepting invitation');
    p = await open(athlete, new URL(link).pathname + new URL(link).hash);
    await p.waitForSelector('input[name="consent"]');
    await shot(p, 'accept');
    await p.click('input[name="consent"]');
    await click(p, 'Accept invitation');
    await p.waitForFunction(() =>
      document.body.textContent.includes('Waiting for parent approval'),
    );
    await shot(p, 'accepted');
    await p.close();
    const [invite] = await adapter.query(
      'SELECT id,status FROM team_invitations WHERE team_id=$1',
      [team.id],
    );
    assert.equal(invite.status, 'awaiting_parent');
    assert.equal(
      (
        await http(
          coach,
          `/guardian/team-invites/teams/${team.id}/${invite.id}`,
          { status: 'confirmed' },
        )
      ).status,
      409,
    );
    assert(
      !(await http(athlete, '/team-hub/teams')).data.some(
        (t) => t.id === team.id,
      ),
    );
    assert.equal(
      (
        await http(
          athlete,
          `/guardian/team-invites/${invite.id}/parent-approval`,
          { status: 'approved', guardian_confirmed: true },
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await http(
          parent,
          `/guardian/team-invites/${invite.id}/parent-approval`,
          { status: 'approved', guardian_confirmed: false },
        )
      ).status,
      400,
    );
    console.log('Parent approving from notification');
    p = await open(parent, '/dashboard/parents/connections?child=');
    await notification(p, 'Approve team invitation');
    await click(p, 'Review team invitation');
    await p.waitForSelector('dialog input[type="checkbox"]');
    await p.click('dialog input[type="checkbox"]');
    await shot(p, 'parent-approval');
    await click(p, 'Approve for coach review');
    await p.waitForFunction(() => !document.querySelector('dialog[open]'));
    await p.close();
    assert(
      !(await http(athlete, '/team-hub/teams')).data.some(
        (t) => t.id === team.id,
      ),
    );
    console.log('Coach confirming from notification');
    p = await open(coach, '/dashboard/coaches/teams/' + team.id);
    await notification(p, 'Confirm player');
    await click(p, 'Review player');
    await p.waitForSelector('dialog input[type="checkbox"]');
    await p.click('dialog input[type="checkbox"]');
    await shot(p, 'coach-confirmation');
    await click(p, 'Confirm and link player');
    await p.waitForFunction(() => !document.querySelector('dialog[open]'));
    await p.waitForFunction(() =>
      document.body.textContent.includes('Confirmed'),
    );
    await shot(p, 'roster');
    await p.close();
    assert(
      (await http(athlete, '/team-hub/teams')).data.some(
        (t) => t.id === team.id,
      ),
    );
    assert(
      (await http(athlete, '/team-hub/calendar?month=2026-12')).data.some(
        (e) => e.id === event.id,
      ),
    );
    assert.equal(
      (
        await adapter.query(
          'SELECT count(*)::int n FROM coach_player_accounts WHERE team_id=$1 AND user_id=$2',
          [team.id, athlete.id],
        )
      )[0].n,
      1,
    );
    assert.equal(
      (
        await http(athlete, '/guardian/team-invites/athlete/accept', {
          token: new URLSearchParams(new URL(link).hash.slice(1)).get('invite'),
          consent: true,
        })
      ).status,
      409,
    );
    assert(
      !(await http(parent, '/notifications')).data.items.some(
        (i) => i.id === 'team:' + invite.id,
      ),
    );
    assert(
      !(await http(coach, '/notifications')).data.items.some(
        (i) => i.id === 'team:' + invite.id,
      ),
    );
    console.log(
      'PASS mobile invitation flow: coach creation, WhatsApp link content, signed-out return, under-18 acceptance, parent notification and consent, coach notification and confirmation, roster and calendar access only after confirmation, duplicate link rejected. 390/320 widths. No WhatsApp message sent.',
    );
  } catch (e) {
    console.error('FLOW FAILED', e.stack);
    if (browser) {
      for (const page of await browser.pages())
        try {
          await page.screenshot({ path: 'output/invite-failure.png' });
        } catch {}
    }
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    await db.query('ROLLBACK');
    await db.end();
    if (app)
      await Promise.race([
        app.close(),
        new Promise((r) => setTimeout(r, 1500)),
      ]);
    console.log('Temporary data rolled back.');
  }
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
