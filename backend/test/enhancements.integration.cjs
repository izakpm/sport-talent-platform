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
(async () => {
  await db.connect();
  try {
    await db.query('BEGIN');
    for (const file of [
      'session-availability',
      'organisation-coach-invitations',
      'school-team-coaches',
    ])
      await db.query(
        fs
          .readFileSync(`docs/sql/${file}.sql`, 'utf8')
          .replace(/^BEGIN;$/m, '')
          .replace(/^COMMIT;$/m, ''),
      );
    const {
        AvailabilityService,
      } = require('../dist/team-hub/availability.service'),
      {
        CoachDirectoryService,
      } = require('../dist/schools/coach-directory.service'),
      { guardianContext } = require('../dist/guardian/guardian-context');
    const svc = new AvailabilityService(adapter),
      directory = new CoachDirectoryService(adapter);
    const [athlete] = await adapter.query(
        "SELECT id FROM users WHERE email='athlete@test.com'",
      ),
      [parent] = await adapter.query(
        "SELECT id FROM users WHERE email='parent@test.com'",
      ),
      [coach] = await adapter.query(
        "SELECT id FROM users WHERE email='coach@test.com'",
      );
    const [team] = await adapter.query(
      "SELECT t.id,t.coach_id FROM coach_teams t JOIN coach_player_accounts a ON a.team_id=t.id JOIN coach_team_players p ON p.id=a.player_id WHERE a.user_id=$1 AND p.status='active' AND t.archived_at IS NULL LIMIT 1",
      [athlete.id],
    );
    assert(team);
    const [event] = await adapter.query(
      "INSERT INTO coach_schedule_events(team_id,title,kind,date,start_time,end_time) VALUES($1,'Temporary integration check','practice','2090-01-02','16:00','17:00') RETURNING id",
      [team.id],
    );
    assert.equal(
      (await svc.list(athlete.id, event.id)).response.status,
      'unanswered',
    );
    await svc.save(
      athlete.id,
      event.id,
      { status: 'going', note: 'Ready' },
      athlete.id,
    );
    assert.equal((await svc.list(team.coach_id, event.id)).counts.going, 1);
    assert.equal(
      (
        await adapter.query(
          'SELECT * FROM coach_session_attendance WHERE event_id=$1',
          [event.id],
        )
      ).length,
      0,
      'RSVP is not attendance',
    );
    await adapter.query(
      "UPDATE coach_schedule_events SET start_time='15:00' WHERE id=$1",
      [event.id],
    );
    assert.equal(
      (await svc.list(athlete.id, event.id)).response.status,
      'needs_confirmation',
    );
    await assert.rejects(
      () =>
        svc.save(
          athlete.id,
          event.id,
          { status: 'going', note: '' },
          parent.id,
        ),
      /managed-child/,
    );
    await adapter.query(
      "UPDATE guardian_links SET mode='managed' WHERE child_id=$1 AND guardian_id=$2",
      [athlete.id, parent.id],
    );
    await svc.save(
      athlete.id,
      event.id,
      { status: 'unavailable', note: 'Family commitment' },
      parent.id,
    );
    assert.equal(
      (await svc.list(athlete.id, event.id)).response.by_parent,
      true,
    );
    await adapter.query(
      'UPDATE coach_schedule_events SET cancelled=true WHERE id=$1',
      [event.id],
    );
    await assert.rejects(
      () =>
        svc.save(
          athlete.id,
          event.id,
          { status: 'going', note: '' },
          athlete.id,
        ),
      /closed/,
    );
    const [other] = await adapter.query(
      "SELECT id FROM users WHERE role='ATHLETE' AND id<>$1 AND status IS DISTINCT FROM 'SUSPENDED' AND NOT EXISTS(SELECT 1 FROM coach_player_accounts a WHERE a.user_id=users.id AND a.team_id=$2) LIMIT 1",
      [athlete.id, team.id],
    );
    await assert.rejects(() => svc.list(other.id, event.id), /active member/);
    const [schoolUser] = await adapter.query(
      "SELECT u.id FROM users u JOIN organisation_users m ON m.user_id=u.id WHERE u.role='SCHOOL' AND upper(m.role)='DEMO_VIEWER' AND u.status IS DISTINCT FROM 'SUSPENDED' LIMIT 1",
    );
    assert(schoolUser);
    await assert.rejects(
      () => directory.invite(schoolUser.id, { email: 'coach@test.com' }),
      /Demo viewing/,
    );
    const school = await directory.school(schoolUser.id);
    await adapter.query(
      "UPDATE organisation_users SET role='SCHOOL_ADMIN' WHERE user_id=$1 AND organisation_id=$2",
      [schoolUser.id, school.id],
    );
    await adapter.query(
      'DELETE FROM organisation_users WHERE user_id=$1 AND organisation_id=$2',
      [coach.id, school.id],
    );
    await adapter.query(
      'DELETE FROM organisation_coach_invitations WHERE coach_id=$1 AND organisation_id=$2',
      [coach.id, school.id],
    );
    await directory.invite(schoolUser.id, { email: 'coach@test.com' });
    const invitation = (await directory.list(coach.id)).invitations.find(
      (i) => i.organisation === school.name,
    );
    assert(invitation);
    assert(
      !(await directory.list(schoolUser.id)).coaches.some(
        (c) => c.id === coach.id,
      ),
    );
    await directory.respond(coach.id, invitation.id, { status: 'accepted' });
    assert(
      (await directory.list(schoolUser.id)).coaches.some(
        (c) => c.id === coach.id,
      ),
    );
    await assert.rejects(
      () => directory.respond(coach.id, invitation.id, { status: 'accepted' }),
      /already/,
    );
    const [schoolTeam] = await adapter.query(
      'SELECT id FROM school_competition_teams WHERE organisation_id=$1 LIMIT 1',
      [school.id],
    );
    assert(schoolTeam);
    await directory.assignCoach(schoolUser.id, schoolTeam.id, {
      coach_id: coach.id,
    });
    assert(
      (await directory.list(coach.id)).assignments.some(
        (t) => t.id === schoolTeam.id,
      ),
    );
    const [foreignTeam] = await adapter.query(
      'SELECT id FROM school_competition_teams WHERE organisation_id<>$1 LIMIT 1',
      [school.id],
    );
    await assert.rejects(
      () =>
        directory.assignCoach(schoolUser.id, foreignTeam.id, {
          coach_id: coach.id,
        }),
      /not found/,
    );
    await assert.rejects(
      () =>
        directory.assignCoach(schoolUser.id, schoolTeam.id, {
          coach_id: athlete.id,
        }),
      /no longer connected/,
    );
    await directory.revoke(schoolUser.id, invitation.id);
    assert(
      !(await directory.list(coach.id)).assignments.some(
        (t) => t.id === schoolTeam.id,
      ),
      'Removing organisation membership clears its assignments',
    );
    assert(
      !(await directory.list(schoolUser.id)).coaches.some(
        (c) => c.id === coach.id,
      ),
    );
    const { HubService } = require('../dist/team-hub/hub.service');
    const hub = new HubService(adapter);
    await adapter.query(
      "UPDATE coach_schedule_events SET cancelled=false,date='2020-01-02' WHERE id=$1",
      [event.id],
    );
    const [roster] = await adapter.query(
      'SELECT player_id AS id FROM coach_player_accounts WHERE user_id=$1 AND team_id=$2',
      [athlete.id, team.id],
    );
    const [extra] = await adapter.query(
      "INSERT INTO coach_team_players(team_id,first_name,last_name,status) VALUES($1,'Temporary','Bulk check','active') RETURNING id",
      [team.id],
    );
    await adapter.query(
      "INSERT INTO coach_session_attendance(event_id,player_id,status,method) VALUES($1,$2,'verified','qr')",
      [event.id, extra.id],
    );
    await assert.rejects(
      () =>
        hub.batchAttendance(team.coach_id, event.id, {
          player_ids: [roster.id, extra.id],
          status: 'absent',
        }),
      /Attendance has changed/,
    );
    assert.equal(
      (
        await adapter.query(
          'SELECT 1 FROM coach_session_attendance WHERE event_id=$1 AND player_id=$2',
          [event.id, roster.id],
        )
      ).length,
      0,
      'Rejected batch leaves all other players unchanged',
    );
    await adapter.query(
      'DELETE FROM coach_session_attendance WHERE event_id=$1 AND player_id=$2',
      [event.id, extra.id],
    );
    assert.equal(
      (
        await hub.batchAttendance(team.coach_id, event.id, {
          player_ids: [roster.id, extra.id],
          status: 'verified',
        })
      ).count,
      2,
    );
    assert(
      (await hub.sessions(athlete.id, '2020-01')).some(
        (e) => e.id === event.id && e.attendance_status === 'verified',
      ),
    );
    await adapter.query(
      "UPDATE coach_team_players SET status='inactive' WHERE id=$1",
      [roster.id],
    );
    assert(
      (await hub.sessions(athlete.id, '2020-01')).some(
        (e) => e.id === event.id,
      ),
      'Own attendance survives leaving a team',
    );
    assert(
      !(await hub.sessions(other.id, '2020-01')).some((e) => e.id === event.id),
      'Unrelated athletes cannot read it',
    );
    await adapter.query(
      "UPDATE coach_team_players SET status='active' WHERE id=$1",
      [roster.id],
    );
    const [managed] = await adapter.query(
      "SELECT child_id id FROM guardian_links WHERE guardian_id=$1 AND mode='managed' AND status='accepted' AND child_id<>$2 LIMIT 1",
      [parent.id, athlete.id],
    );
    assert(managed);
    const [inviteTeam] = await adapter.query(
      "INSERT INTO coach_teams(coach_id,name,age_group) VALUES($1,'Temporary invitation test','U16') RETURNING id",
      [coach.id],
    );
    for (const uid of [athlete.id, managed.id]) {
      const [p] = await adapter.query(
        "INSERT INTO coach_team_players(team_id,first_name,last_name,status) VALUES($1,'Temporary','Invite check','active') RETURNING id",
        [inviteTeam.id],
      );
      await adapter.query(
        'INSERT INTO coach_player_accounts(player_id,team_id,user_id) VALUES($1,$2,$3)',
        [p.id, inviteTeam.id, uid],
      );
    }
    const {
        PersonalCalendarService,
      } = require('../dist/team-hub/personal-calendar.service'),
      {
        NotificationsService,
      } = require('../dist/notifications/notifications.service');
    const personal = new PersonalCalendarService(adapter),
      notifications = new NotificationsService(adapter, hub);
    const plan = await personal.save(athlete.id, {
      title: 'Temporary invited session',
      kind: 'practice',
      date: '2090-02-01',
      start_time: '10:00',
      end_time: '11:00',
      venue: '',
      notes: '',
      invitee_id: managed.id,
    });
    assert(
      (await notifications.list(parent.id)).items.some(
        (i) => i.id === 'child-session:' + managed.id + ':' + plan.id,
      ),
    );
    const invite = (await personal.invitations(managed.id)).find(
      (e) => e.id === plan.id,
    );
    assert(invite);
    const delegated = await guardianContext(
      adapter,
      {
        method: 'POST',
        path: '/team-hub/personal-sessions/' + plan.id + '/respond',
        headers: { 'x-athlete-id': managed.id },
      },
      { sub: parent.id, role: 'GUARDIAN' },
    );
    await personal.respond(delegated.userId, plan.id, {
      status: 'accepted',
      invited_at: new Date(invite.invited_at).toISOString(),
    });
    assert(
      (await hub.calendar(managed.id, '2090-02')).some((e) => e.id === plan.id),
    );
    assert(
      !(await notifications.list(parent.id)).items.some(
        (i) => i.id === 'child-session:' + managed.id + ':' + plan.id,
      ),
    );
    await adapter.query(
      "UPDATE guardian_links SET status='revoked' WHERE guardian_id=$1 AND child_id=$2",
      [parent.id, managed.id],
    );
    await assert.rejects(
      () =>
        guardianContext(
          adapter,
          {
            method: 'GET',
            path: '/team-hub/personal-sessions/invitations',
            headers: { 'x-athlete-id': managed.id },
          },
          { sub: parent.id, role: 'GUARDIAN' },
        ),
      /not linked/,
    );
    const permissions = await adapter.query(
      "SELECT tablename,rowsecurity FROM pg_tables WHERE schemaname='public' AND tablename IN ('session_availability','organisation_coach_invitations')",
    );
    assert(permissions.every((p) => p.rowsecurity));
    console.log(
      'PASS real Supabase rollback integration: athlete RSVP, coach counts, no attendance side effects, reschedule reconfirmation, managed-parent response, view-parent rejection, cancelled sessions, unrelated athlete rejection, demo school restrictions, school invite/accept/revoke, duplicate response rejection, school lead-coach assignments and revocation, bulk attendance atomicity, historical attendance after leaving, parent personal invitation notifications and responses, revoked-parent isolation and RLS.',
    );
  } finally {
    await db.query('ROLLBACK');
    await db.end();
  }
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
