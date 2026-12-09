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
let index = 0,
  failPost = false;
const adapter = {
  query: async (q, p) => {
    if (failPost && q.includes('INSERT INTO coach_team_posts'))
      throw Error('Simulated post failure');
    return (await db.query(q, p)).rows;
  },
  transaction: async (fn) => {
    const name = 'reschedule_' + ++index;
    await db.query('SAVEPOINT ' + name);
    try {
      const value = await fn(adapter);
      await db.query('RELEASE SAVEPOINT ' + name);
      return value;
    } catch (e) {
      await db.query('ROLLBACK TO SAVEPOINT ' + name);
      throw e;
    }
  },
};
(async () => {
  await db.connect();
  try {
    await db.query('BEGIN');
    const {
      PlanningService,
    } = require('../dist/coach-planning/planning.service');
    const svc = new PlanningService(adapter);
    const [coach] = (
      await db.query("SELECT id FROM users WHERE email='coach@test.com'")
    ).rows;
    const [team] = (
      await db.query(
        "INSERT INTO coach_teams(coach_id,name,age_group) VALUES($1,'Rollback rescheduling test','U16') RETURNING id",
        [coach.id],
      )
    ).rows;
    const original = {
      title: 'Practice',
      kind: 'practice',
      date: '2026-12-10',
      start_time: '16:00',
      end_time: '17:00',
      venue: 'Field A',
      notes: '',
    };
    const created = await svc.saveEvents(coach.id, team.id, original);
    const id = created.ids[0];
    const changed = { ...original, venue: 'Court B' };
    await svc.saveEvents(coach.id, team.id, changed, id);
    let posts = (
      await db.query(
        'SELECT body,category FROM coach_team_posts WHERE event_id=$1',
        [id],
      )
    ).rows;
    assert.equal(posts.length, 1);
    assert.equal(posts[0].category, 'session_update');
    assert(
      posts[0].body.includes('Field A') && posts[0].body.includes('Court B'),
    );
    await svc.saveEvents(coach.id, team.id, changed, id);
    assert.equal(
      (
        await db.query(
          'SELECT count(*)::int n FROM coach_team_posts WHERE event_id=$1',
          [id],
        )
      ).rows[0].n,
      1,
    );
    failPost = true;
    await assert.rejects(
      () =>
        svc.saveEvents(
          coach.id,
          team.id,
          { ...changed, date: '2026-12-11' },
          id,
        ),
      /Simulated post failure/,
    );
    failPost = false;
    assert.equal(
      (
        await db.query(
          "SELECT to_char(date,'YYYY-MM-DD') date FROM coach_schedule_events WHERE id=$1",
          [id],
        )
      ).rows[0].date,
      original.date,
    );
    assert.equal(
      (
        await db.query(
          'SELECT count(*)::int n FROM coach_team_posts WHERE event_id=$1',
          [id],
        )
      ).rows[0].n,
      1,
    );
    console.log(
      'PASS real Supabase: venue update and announcement saved together; unchanged save deduplicated; failed announcement rolls back session edit. All records rolled back.',
    );
  } finally {
    await db.query('ROLLBACK');
    await db.end();
  }
})().catch((e) => {
  console.error(e.stack);
  process.exitCode = 1;
});
