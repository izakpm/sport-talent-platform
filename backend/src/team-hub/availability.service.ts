import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
const responseStatus =
  "CASE WHEN r.event_id IS NULL THEN 'unanswered' WHEN r.session_date<>e.date OR r.start_time<>e.start_time THEN 'needs_confirmation' ELSE r.status END";
@Injectable()
export class AvailabilityService {
  constructor(private readonly db: DataSource) {}
  async access(
    user: string,
    id: string,
    tx: DataSource | EntityManager = this.db,
    lock = false,
  ) {
    const [u] = await tx.query('SELECT role,status FROM users WHERE id=$1', [
      user,
    ]);
    if (
      !u ||
      u.status === 'SUSPENDED' ||
      !['COACH', 'ATHLETE'].includes(u.role)
    )
      throw new ForbiddenException('An athlete or coach account is required.');
    const [event] = await tx.query(
      `SELECT e.id,e.team_id,e.title,e.date::text,e.start_time::text,e.cancelled,t.archived_at,t.coach_id,(e.date+e.start_time) AT TIME ZONE t.timezone AS starts_at FROM coach_schedule_events e JOIN coach_teams t ON t.id=e.team_id WHERE e.id=$1 ${lock ? 'FOR UPDATE OF e,t' : ''}`,
      [id],
    );
    if (!event) throw new NotFoundException('Session not found.');
    if (u.role === 'COACH') {
      if (event.coach_id !== user)
        throw new ForbiddenException('This session belongs to another coach.');
    } else {
      const [member] = await tx.query(
        `SELECT p.id FROM coach_player_accounts a JOIN coach_team_players p ON p.id=a.player_id AND p.team_id=a.team_id WHERE a.user_id=$1 AND a.team_id=$2 AND p.status='active' ${lock ? 'FOR SHARE OF p,a' : ''}`,
        [user, event.team_id],
      );
      if (!member)
        throw new ForbiddenException(
          'You are not an active member of this team.',
        );
    }
    return {
      event,
      role: u.role,
      can_respond:
        !event.cancelled &&
        !event.archived_at &&
        new Date(event.starts_at).getTime() > Date.now(),
    };
  }
  async list(user: string, id: string) {
    const { event, role, can_respond } = await this.access(user, id);
    if (role === 'ATHLETE') {
      const [response] = await this.db.query(
        `SELECT ${responseStatus} status,r.note,r.updated_at,(r.actor_id<>r.user_id) AS by_parent FROM coach_schedule_events e LEFT JOIN session_availability r ON r.event_id=e.id AND r.user_id=$2 WHERE e.id=$1`,
        [id, user],
      );
      return { event, can_respond, response, players: [] };
    }
    const players = await this.db.query(
      `SELECT p.id,COALESCE(NULLIF(u.first_name,''),p.first_name) first_name,COALESCE(NULLIF(u.last_name,''),p.last_name) last_name,u.profile_image,(u.id IS NOT NULL AND u.status IS DISTINCT FROM 'SUSPENDED') linked,CASE WHEN u.id IS NULL OR u.status='SUSPENDED' THEN 'not_linked' ELSE ${responseStatus} END status,r.note,r.updated_at,(r.actor_id<>r.user_id) AS by_parent FROM coach_team_players p JOIN coach_schedule_events e ON e.team_id=p.team_id LEFT JOIN coach_player_accounts a ON a.player_id=p.id AND a.team_id=p.team_id LEFT JOIN users u ON u.id=a.user_id AND u.status IS DISTINCT FROM 'SUSPENDED' LEFT JOIN session_availability r ON r.event_id=e.id AND r.user_id=u.id WHERE e.id=$1 AND p.status='active' ORDER BY last_name,first_name,p.id`,
      [id],
    );
    return {
      event,
      can_respond: false,
      players,
      counts: players.reduce(
        (a: any, p: any) => ({ ...a, [p.status]: (a[p.status] || 0) + 1 }),
        {},
      ),
    };
  }
  async save(user: string, id: string, b: any, actor: string) {
    if (
      !b ||
      !['going', 'maybe', 'unavailable'].includes(b.status) ||
      typeof b.note !== 'string' ||
      b.note.trim().length > 300 ||
      Object.keys(b).some((k) => !['status', 'note'].includes(k))
    )
      throw new BadRequestException(
        'Choose your availability and keep the note under 300 characters.',
      );
    await this.db.transaction(async (tx) => {
      const { role, event, can_respond } = await this.access(
        user,
        id,
        tx,
        true,
      );
      if (role !== 'ATHLETE')
        throw new ForbiddenException(
          'Only the athlete or their managing parent can respond.',
        );
      if (!can_respond)
        throw new ConflictException(
          'Availability is closed for cancelled, archived or started sessions.',
        );
      if (actor !== user) {
        const [link] = await tx.query(
          "SELECT l.id FROM guardian_links l JOIN users g ON g.id=l.guardian_id WHERE l.guardian_id=$1 AND l.child_id=$2 AND l.mode='managed' AND l.status='accepted' AND g.role='GUARDIAN' AND g.status IS DISTINCT FROM 'SUSPENDED' FOR SHARE OF l,g",
          [actor, user],
        );
        if (!link)
          throw new ForbiddenException(
            'A current managed-child link is required.',
          );
      }
      await tx.query(
        'INSERT INTO session_availability(event_id,user_id,actor_id,status,note,session_date,start_time) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(event_id,user_id) DO UPDATE SET actor_id=excluded.actor_id,status=excluded.status,note=excluded.note,session_date=excluded.session_date,start_time=excluded.start_time,updated_at=now()',
        [
          id,
          user,
          actor,
          b.status,
          b.note.trim(),
          event.date,
          event.start_time,
        ],
      );
    });
    return this.list(user, id);
  }
}
