const fs = require('fs'),
  assert = require('node:assert/strict'),
  { Client } = require('../node_modules/pg');
const env = require('../node_modules/dotenv').parse(
  fs.readFileSync('.vercel/backend-production.env'),
);
const { DataSource: RealDataSource } = require('../node_modules/typeorm');
const { User } = require('../dist/users/user.entity');
const source = new RealDataSource({
  type: 'postgres',
  host: env.DB_HOST,
  port: 6543,
  username: env.DB_USERNAME,
  password: env.DB_PASSWORD,
  database: env.DB_DATABASE,
  ssl: { rejectUnauthorized: true, ca: env.DB_SSL_CA?.replace(/\\n/g, '\n') },
  entities: [User],
  synchronize: false,
});
let runner;
const db = {
  connect: async () => {
    await source.initialize();
    runner = source.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
  },
  query: async (q, p) => ({ rows: await runner.query(q, p) }),
  end: async () => {
    await runner.release();
    await source.destroy();
  },
};
const adapter = { query: async (q, p) => (await db.query(q, p)).rows };
adapter.transaction = (fn) => fn(adapter);
const puppeteer = require(process.env.PUPPETEER_MODULE || 'puppeteer');
process.env.JWT_SECRET = 'isolated-browser-test-only-not-a-production-secret';
process.env.NODE_ENV = 'test';
const googleFlow = process.env.TEST_GOOGLE_FLOW === '1';
process.env.FRONTEND_URL = 'http://localhost:3021';
const suffix = Date.now();
const athleteEmail = `mobile-athlete-${suffix}@example.com`,
  parentEmail = `mobile-parent-${suffix}@example.com`;
(async () => {
  await db.connect();
  let app, browser;
  try {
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
    let athlete, parent;
    const coach = users.find((u) => u.email === 'coach@test.com');
    const [team] = await adapter.query(
      "INSERT INTO coach_teams(coach_id,name,age_group) VALUES($1,'Temporary browser test team','U16') RETURNING id",
      [coach.id],
    );
    const [event] = await adapter.query(
      "INSERT INTO coach_schedule_events(team_id,title,kind,date,start_time,end_time) VALUES($1,'Invitation flow practice','practice','2026-12-28','16:00','17:00') RETURNING id",
      [team.id],
    );
    const { Test } = require('../node_modules/@nestjs/testing'),
      { Global, Module } = require('../node_modules/@nestjs/common'),
      { DataSource } = require('../node_modules/typeorm'),
      { JwtStrategy } = require('../dist/auth/jwt.strategy');
    const { AuthService } = require('../dist/auth/auth.service'),
      { AuthController } = require('../dist/auth/auth.controller'),
      { UsersService } = require('../dist/users/users.service'),
      { JwtService } = require('../node_modules/@nestjs/jwt');
    const auth = new AuthService(
      new UsersService(runner.manager.getRepository(User), undefined),
      new JwtService({
        secret: process.env.JWT_SECRET,
        signOptions: { expiresIn: '20m' },
      }),
    );
    class Database {}
    Global()(Database);
    Module({
      controllers: [AuthController],
      providers: [
        { provide: DataSource, useValue: adapter },
        JwtStrategy,
        { provide: AuthService, useValue: auth },
      ],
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
    app.use(async (req, res, next) => {
      // Test-only provider boundary. Google consent and code exchange are NOT simulated as a live Google test.
      // Everything after the verified provider profile uses the real strategy, auth service and callback.
      if (googleFlow && req.path === '/auth/google') {
        try {
          assert.equal(req.query.role, 'ATHLETE');
          const { GoogleStrategy } = require('../dist/auth/google.strategy');
          const strategy = new GoogleStrategy(auth);
          req.session = { oauthRole: req.query.role };
          req.user = await strategy.validate(req, '', '', {
            id: `isolated-google-${suffix}`,
            provider: 'google',
            emails: [{ value: athleteEmail, verified: true }],
            name: { givenName: 'New Athlete', familyName: 'Mobile Test' },
          });
          return await new AuthController(auth).googleAuthRedirect(req, res);
        } catch (error) {
          return res.status(500).json({ message: error.message });
        }
      }
      if (req.path.startsWith('/users/')) {
        try {
          const p = jwt.verify(
            (req.headers.authorization || '').slice(7),
            process.env.JWT_SECRET,
          );
          const [u] = await adapter.query(
            'SELECT id,email,role,first_name,last_name,profile_image FROM users WHERE id=$1',
            [p.sub],
          );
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
    const password = 'Mobile-Test-123!';
    async function register(page, email, role) {
      await page.waitForSelector('input[autocomplete="given-name"]');
      await page.type(
        'input[autocomplete="given-name"]',
        role === 'ATHLETE' ? 'New Athlete' : 'New Parent',
      );
      await page.type('input[autocomplete="family-name"]', 'Mobile Test');
      await page.type('input[type="email"]', email);
      await page.type('input[autocomplete="new-password"]', password);
      await shot(page, 'new-' + role.toLowerCase() + '-registration');
      await click(page, 'Create account');
      await page.waitForFunction(() => !!localStorage.getItem('token'));
      return page.evaluate(() => ({
        ...JSON.parse(localStorage.getItem('user')),
        token: localStorage.getItem('token'),
      }));
    }
    console.log('New athlete registering from invitation');
    const ap = await open(null, new URL(link).pathname + new URL(link).hash);
    await ap.waitForSelector('a[href="/register?role=ATHLETE"]');
    await ap.click('a[href="/register?role=ATHLETE"]');
    if (googleFlow) {
      await click(ap, 'Continue with Google');
      await ap.waitForFunction(() => !!localStorage.getItem('token'));
      athlete = await ap.evaluate(() => ({
        ...JSON.parse(localStorage.getItem('user')),
        token: localStorage.getItem('token'),
      }));
      const [saved] = await adapter.query(
        'SELECT password_login_enabled,google_subject FROM users WHERE id=$1',
        [athlete.id],
      );
      assert.equal(saved.password_login_enabled, false);
      assert.equal(saved.google_subject, `isolated-google-${suffix}`);
      assert.equal(athlete.email, athleteEmail);
      assert.equal(athlete.role, 'ATHLETE');
    } else {
      athlete = await register(ap, athleteEmail, 'ATHLETE');
    }
    await ap.waitForSelector('input[name="date_of_birth"]');
    assert.equal(new URL(ap.url()).pathname, '/join-team');
    await ap.$eval('input[name="date_of_birth"]', (el) => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      ).set.call(el, '2011-02-03');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await ap.click('input[name="consent"]');
    await click(ap, 'Accept invitation');
    await ap.waitForFunction(() =>
      document.body.textContent.includes('Waiting for parent approval'),
    );
    await shot(ap, 'new-athlete-accepted');
    await ap.click('a[href="/dashboard/athlete/connections"]');
    const [invite] = await adapter.query(
      'SELECT id,status FROM team_invitations WHERE team_id=$1',
      [team.id],
    );
    assert.equal(invite.status, 'awaiting_parent');
    assert(
      !(await http(athlete, '/team-hub/teams')).data.some(
        (t) => t.id === team.id,
      ),
    );
    console.log('New parent registering and requesting link');
    const pp = await open(null, '/register?role=GUARDIAN');
    parent = await register(pp, parentEmail, 'GUARDIAN');
    await pp.waitForFunction(() =>
      location.pathname.startsWith('/dashboard/parents'),
    );
    assert.equal(
      (
        await http(
          parent,
          `/guardian/team-invites/${invite.id}/parent-approval`,
          { status: 'approved', guardian_confirmed: true },
        )
      ).status,
      403,
    );
    await pp.click('aside button[aria-controls]');
    await pp.click('a[href="/dashboard/parents/children"]');
    await click(pp, 'Link an existing athlete');
    await pp.waitForSelector('dialog input[name="email"]');
    await pp.type('dialog input[name="email"]', athleteEmail);
    await shot(pp, 'new-parent-link');
    await click(pp, 'Send link request');
    await pp.waitForFunction(() => !document.querySelector('dialog[open]'));
    assert(
      (await http(parent, '/guardian/children')).data.some(
        (c) => c.id === athlete.id && c.status === 'pending',
      ),
    );
    assert(
      !(await http(parent, '/notifications')).data.items.some(
        (i) => i.id === 'team:' + invite.id,
      ),
    );
    console.log('Athlete approving parent link');
    await ap.bringToFront();
    await ap.evaluate(() => window.dispatchEvent(new Event('focus')));
    await notification(ap, 'Parent link request');
    await click(ap, 'Approve parent link');
    await ap.waitForFunction(() =>
      document.body.textContent.includes('Parent linked.'),
    );
    await shot(ap, 'new-parent-linked');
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
    console.log('Parent approving team invitation');
    await pp.bringToFront();
    await pp.evaluate(() => window.dispatchEvent(new Event('focus')));
    await notification(pp, 'Approve team invitation');
    await click(pp, 'Review team invitation');
    await pp.waitForSelector('dialog input[type="checkbox"]');
    await pp.click('dialog input[type="checkbox"]');
    await click(pp, 'Approve for coach review');
    await pp.waitForFunction(() => !document.querySelector('dialog[open]'));
    assert(
      !(await http(athlete, '/team-hub/teams')).data.some(
        (t) => t.id === team.id,
      ),
    );
    await pp.close();
    await ap.close();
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
      `PASS new-account mobile flow (${googleFlow ? 'Google provider-profile fixture; real strategy, callback and JWT; NOT live Google consent/code exchange' : 'real email registration and password login'}): preserved invitation, date of birth, parent registration, parent link request and athlete consent, coach creation, WhatsApp link content, signed-out return, under-18 acceptance, parent notification and consent, coach notification and confirmation, roster and calendar access only after confirmation, duplicate link rejected. 390/320 widths. No WhatsApp message sent.`,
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
    await runner.rollbackTransaction();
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
