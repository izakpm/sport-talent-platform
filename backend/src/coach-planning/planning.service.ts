import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { playerInput } from './roster.validation';
import {
  eventInput,
  occurrenceDates,
  textField,
  validDate,
} from './planning.validation';

const EVENT_COLUMNS = `e.id, e.team_id, e.title, e.kind, to_char(e.date,'YYYY-MM-DD') AS date,
  to_char(e.start_time,'HH24:MI') AS start_time, to_char(e.end_time,'HH24:MI') AS end_time,
  e.venue, e.notes, e.series_id, e.cancelled, t.name AS team_name, (e.date+e.start_time) AT TIME ZONE t.timezone AS starts_at, (e.date+e.end_time) AT TIME ZONE t.timezone AS ends_at`;

@Injectable()
export class PlanningService {
  constructor(private readonly db: DataSource) {}

  async authorize(userId: string) {
    const [user] = await this.db.query(
      'SELECT role, status FROM users WHERE id=$1',
      [userId],
    );
    if (!user || user.role !== 'COACH' || user.status === 'SUSPENDED') {
      throw new ForbiddenException('A coach account is required.');
    }
  }
  async teams(userId: string, includeArchived = false) {
    await this.authorize(userId);
    return this.db.query(
      `SELECT t.*, (SELECT count(*)::int FROM coach_team_players p WHERE p.team_id=t.id AND p.status='active') AS player_count FROM coach_teams t WHERE coach_id=$1 AND ($2::boolean OR archived_at IS NULL) ORDER BY created_at, id`,
      [userId, includeArchived],
    );
  }
  async archiveTeam(userId: string, id: string, archived: unknown) {
    await this.authorize(userId);
    if (typeof archived !== 'boolean')
      throw new BadRequestException('Choose archive or restore.');
    return this.db.transaction(async (tx) => {
      await this.ownedTeam(tx, userId, id, true);
      if (archived) {
        const [upcoming] = await tx.query(
          `SELECT e.id FROM coach_schedule_events e JOIN coach_teams t ON t.id=e.team_id WHERE e.team_id=$1 AND NOT e.cancelled AND (e.date+e.end_time) AT TIME ZONE t.timezone > now() LIMIT 1`,
          [id],
        );
        if (upcoming)
          throw new ConflictException(
            'This team has upcoming sessions. Complete or cancel them before archiving.',
          );
      }
      const [team] = await tx.query(
        'UPDATE coach_teams SET archived_at=CASE WHEN $3 THEN COALESCE(archived_at,now()) ELSE NULL END WHERE id=$1 AND coach_id=$2 RETURNING *',
        [id, userId, archived],
      );
      return team;
    });
  }
  async saveTeam(userId: string, body: any, id?: string) {
    await this.authorize(userId);
    return this.db.transaction(async (tx) => {
      const current = id ? await this.ownedTeam(tx, userId, id) : null;
      const requested = textField(
        body?.sport ?? current?.sport ?? 'Rugby',
        'Sport',
        30,
      );
      const [sport] = await tx.query(
        'SELECT name FROM sports WHERE lower(name)=lower($1)',
        [requested],
      );
      if (!sport)
        throw new BadRequestException('Choose a sport from the list.');
      if (current && current.sport !== sport.name) {
        const [used] = await tx.query(
          'SELECT 1 FROM coach_team_players WHERE team_id=$1 UNION ALL SELECT 1 FROM coach_schedule_events WHERE team_id=$1 LIMIT 1',
          [id],
        );
        if (used)
          throw new ConflictException(
            'This team already has players or sessions. Create a new team for a different sport.',
          );
      }
      const values = [
        textField(body?.name, 'Team name', 100),
        textField(body?.age_group, 'Age group', 40),
        textField(body?.venue, 'Home venue', 160, false),
        userId,
        sport.name,
      ];
      const rows = id
        ? await tx.query(
            'WITH changed AS (UPDATE coach_teams SET name=$1, age_group=$2, venue=$3, sport=$5 WHERE coach_id=$4 AND id=$6 RETURNING *) SELECT * FROM changed',
            [...values, id],
          )
        : await tx.query(
            'INSERT INTO coach_teams(name,age_group,venue,coach_id,sport) VALUES($1,$2,$3,$4,$5) RETURNING *',
            values,
          );
      if (!rows[0]) throw new NotFoundException('Team not found.');
      return rows[0];
    });
  }
  async roster(userId: string, teamId: string) {
    await this.authorize(userId);
    const [team] = await this.db.query(
      'SELECT * FROM coach_teams WHERE id=$1 AND coach_id=$2',
      [teamId, userId],
    );
    if (!team) throw new NotFoundException('Team not found.');
    const players = await this.db.query(
      `SELECT p.*,COALESCE(NULLIF(u.first_name,''),p.first_name) AS first_name,COALESCE(NULLIF(u.last_name,''),p.last_name) AS last_name,u.profile_image,(u.id IS NOT NULL) AS linked FROM coach_team_players p LEFT JOIN coach_player_accounts m ON m.player_id=p.id AND m.team_id=p.team_id LEFT JOIN users u ON u.id=m.user_id WHERE p.team_id=$1 ORDER BY p.status,p.shirt_number NULLS LAST,lower(COALESCE(NULLIF(u.last_name,''),p.last_name)),lower(COALESCE(NULLIF(u.first_name,''),p.first_name)),p.id`,
      [teamId],
    );
    return { team, players };
  }
  async savePlayer(
    userId: string,
    teamId: string,
    body: any,
    playerId?: string,
  ) {
    await this.authorize(userId);
    return this.db.transaction(async (tx) => {
      const team = await this.ownedTeam(tx, userId, teamId);
      let previousPosition = '';
      if (playerId) {
        const [player] = await tx.query(
          'SELECT id,position FROM coach_team_players WHERE id=$1 AND team_id=$2',
          [playerId, teamId],
        );
        if (!player) throw new NotFoundException('Player not found.');
        previousPosition = player.position || '';
      }
      const positions = await tx.query(
        'SELECT p.name FROM positions p JOIN sports s ON s.id=p.sport_id WHERE lower(s.name)=lower($1)',
        [team.sport],
      );
      const allowed = positions.map((p) => p.name);
      // Preserve old saved labels when editing unrelated player details.
      if (previousPosition && body?.position === previousPosition)
        allowed.push(previousPosition);
      const data = playerInput(body, allowed);
      if (data[3] !== null && data[5] === 'active') {
        const conflict = await tx.query(
          `SELECT id FROM coach_team_players WHERE team_id=$1 AND shirt_number=$2 AND status='active' AND ($3::uuid IS NULL OR id<>$3::uuid)`,
          [teamId, data[3], playerId || null],
        );
        if (conflict.length)
          throw new ConflictException(
            'That shirt number is already assigned to an active player in this team.',
          );
      }
      const values = [teamId, ...data];
      const [player] = playerId
        ? await tx.query(
            `WITH changed AS (UPDATE coach_team_players SET first_name=$2,last_name=$3,position=$4,shirt_number=$5,is_captain=$6,status=$7 WHERE team_id=$1 AND id=$8 RETURNING *) SELECT * FROM changed`,
            [...values, playerId],
          )
        : await tx.query(
            `INSERT INTO coach_team_players(team_id,first_name,last_name,position,shirt_number,is_captain,status) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
            values,
          );
      // Linked account names are authoritative, including the save response.
      const [account] = await tx.query(
        'SELECT u.first_name,u.last_name,u.profile_image FROM coach_player_accounts m JOIN users u ON u.id=m.user_id WHERE m.player_id=$1 AND m.team_id=$2',
        [player.id, teamId],
      );
      return {
        ...player,
        first_name: account?.first_name || player.first_name,
        last_name: account?.last_name || player.last_name,
        linked: !!account,
        profile_image: account?.profile_image || null,
      };
    });
  }
  async removePlayer(userId: string, teamId: string, playerId: string) {
    await this.authorize(userId);
    return this.db.transaction(async (tx) => {
      await this.ownedTeam(tx, userId, teamId);
      await tx.query(
        'SELECT id FROM coach_team_players WHERE id=$1 AND team_id=$2 FOR UPDATE',
        [playerId, teamId],
      );
      const [attendance] = await tx.query(
        'SELECT 1 FROM coach_session_attendance WHERE player_id=$1 LIMIT 1',
        [playerId],
      );
      if (attendance)
        throw new ConflictException(
          'This player has attendance history. Mark the player inactive instead of removing them.',
        );
      const rows = await tx.query(
        'WITH removed AS (DELETE FROM coach_team_players WHERE id=$1 AND team_id=$2 RETURNING id) SELECT * FROM removed',
        [playerId, teamId],
      );
      if (!rows.length) throw new NotFoundException('Player not found.');
      return { deleted: true };
    });
  }
  async events(userId: string, from: string, to: string) {
    await this.authorize(userId);
    validDate(from);
    validDate(to);
    if (to < from || Date.parse(to) - Date.parse(from) > 93 * 86400000)
      throw new ConflictException('Select a range of up to three months.');
    return this.db.query(
      `SELECT ${EVENT_COLUMNS} FROM coach_schedule_events e JOIN coach_teams t ON t.id=e.team_id
      WHERE t.coach_id=$1 AND e.date BETWEEN $2 AND $3 ORDER BY e.date,e.start_time,e.id`,
      [userId, from, to],
    );
  }
  private async ownedTeam(
    tx: EntityManager,
    userId: string,
    teamId: string,
    allowArchived = false,
  ) {
    const [team] = await tx.query(
      'SELECT id,sport,archived_at,timezone FROM coach_teams WHERE id=$1 AND coach_id=$2 FOR UPDATE',
      [teamId, userId],
    );
    if (!team) throw new NotFoundException('Team not found.');
    if (team.archived_at && !allowArchived)
      throw new ConflictException(
        'This team is archived. Restore it before making changes.',
      );
    return team;
  }
  async saveEvents(
    userId: string,
    teamId: string,
    body: any,
    eventId?: string,
  ) {
    await this.authorize(userId);
    const data = eventInput(body);
    const dates = eventId
      ? [data.date]
      : occurrenceDates(data.date, body.repeat);
    return this.db.transaction(async (tx) => {
      // Serialize writes per team so two requests cannot create overlapping sessions.
      const team = await this.ownedTeam(tx, userId, teamId);
      let previous:
        | {
            date: string;
            start_time: string;
            end_time: string;
            venue: string;
          }
        | undefined;
      if (eventId) {
        const [existing] = await tx.query(
          'SELECT id FROM coach_schedule_events WHERE id=$1 AND team_id=$2',
          [eventId, teamId],
        );
        if (!existing) throw new NotFoundException('Session not found.');
      }
      if (eventId) {
        const [event] = await tx.query(
          `SELECT cancelled,to_char(date,'YYYY-MM-DD') AS date,
          to_char(start_time,'HH24:MI') AS start_time,to_char(end_time,'HH24:MI') AS end_time,
          venue FROM coach_schedule_events WHERE id=$1 FOR UPDATE`,
          [eventId],
        );
        if (event.cancelled)
          throw new ConflictException(
            'Cancelled sessions cannot be edited. Create a new session instead.',
          );
        previous = event;
        const [result] = await tx.query(
          'SELECT 1 FROM match_results WHERE event_id=$1',
          [eventId],
        );
        if (result)
          throw new ConflictException(
            'This match has a recorded result. Edit the result from Matches; its fixture details are locked.',
          );
        const [attendance] = await tx.query(
          'SELECT 1 FROM coach_session_attendance WHERE event_id=$1 LIMIT 1',
          [eventId],
        );
        if (attendance)
          throw new ConflictException(
            'This session already has attendance records. Keep its details intact or cancel it and create a new session.',
          );
        await tx.query('DELETE FROM coach_session_codes WHERE event_id=$1', [
          eventId,
        ]);
      }
      const conflicts = await tx.query(
        `SELECT to_char(date,'YYYY-MM-DD') AS date FROM coach_schedule_events
        WHERE team_id=$1 AND NOT cancelled AND date=ANY($2::date[]) AND start_time < $4::time AND end_time > $3::time
        AND ($5::uuid IS NULL OR id<>$5::uuid) ORDER BY date`,
        [teamId, dates, data.start_time, data.end_time, eventId || null],
      );
      if (conflicts.length)
        throw new ConflictException(
          `This team already has a session at that time on ${conflicts[0].date}. Choose another time; nothing was saved.`,
        );
      const series = dates.length > 1 ? randomUUID() : null;
      const saved: any[] = [];
      for (const date of dates) {
        const values = [
          teamId,
          data.title,
          data.kind,
          date,
          data.start_time,
          data.end_time,
          data.venue,
          data.notes,
        ];
        const [row] = eventId
          ? await tx.query(
              `WITH changed AS (UPDATE coach_schedule_events SET title=$2,kind=$3,date=$4,start_time=$5,end_time=$6,venue=$7,notes=$8
              WHERE team_id=$1 AND id=$9 RETURNING id) SELECT * FROM changed`,
              [...values, eventId],
            )
          : await tx.query(
              `INSERT INTO coach_schedule_events(team_id,title,kind,date,start_time,end_time,venue,notes,series_id)
              VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
              [...values, series],
            );
        saved.push(row);
      }
      if (
        eventId &&
        previous &&
        (previous.date !== data.date ||
          previous.start_time !== data.start_time ||
          previous.end_time !== data.end_time ||
          (previous.venue || '') !== data.venue)
      ) {
        const details = (session: typeof data | NonNullable<typeof previous>) =>
          `${session.date} · ${session.start_time}–${session.end_time} (${team.timezone})\nVenue: ${session.venue || 'To be confirmed'}`;
        await tx.query(
          `INSERT INTO coach_team_posts(team_id,coach_id,title,body,category,event_id)
          VALUES($1,$2,$3,$4,'session_update',$5)`,
          [
            teamId,
            userId,
            `Updated: ${data.title}`.slice(0, 120),
            `The session details have changed.\n\nPreviously:\n${details(previous)}\n\nUpdated:\n${details(data)}`,
            eventId,
          ],
        );
      }
      return { count: saved.length, ids: saved.map((row) => row.id) };
    });
  }
  async deleteEvent(userId: string, teamId: string, eventId: string) {
    await this.authorize(userId);
    return this.db.transaction(async (tx) => {
      await this.ownedTeam(tx, userId, teamId);
      await tx.query(
        'SELECT id FROM coach_schedule_events WHERE id=$1 AND team_id=$2 FOR UPDATE',
        [eventId, teamId],
      );
      const [result] = await tx.query(
        'SELECT 1 FROM match_results WHERE event_id=$1',
        [eventId],
      );
      if (result)
        throw new ConflictException(
          'This match has a recorded result. Edit the result from Matches; its fixture details are locked.',
        );
      const [attendance] = await tx.query(
        'SELECT 1 FROM coach_session_attendance WHERE event_id=$1 LIMIT 1',
        [eventId],
      );
      if (attendance)
        throw new ConflictException(
          'This session has attendance records. Cancel it instead of deleting its history.',
        );
      const rows = await tx.query(
        'WITH removed AS (DELETE FROM coach_schedule_events WHERE id=$1 AND team_id=$2 RETURNING id) SELECT * FROM removed',
        [eventId, teamId],
      );
      if (!rows[0]) throw new NotFoundException('Session not found.');
      return { deleted: true };
    });
  }
}
