import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
type DB = DataSource | EntityManager;
@Injectable()
export class CoachDirectoryService {
  constructor(private readonly db: DataSource) {}
  async user(id: string, db: DB = this.db) {
    const [u] = await db.query('SELECT role,status FROM users WHERE id=$1', [
      id,
    ]);
    if (
      !u ||
      u.status === 'SUSPENDED' ||
      !['COACH', 'SCHOOL', 'ORG'].includes(u.role)
    )
      throw new ForbiddenException(
        'A coach or organisation account is required.',
      );
    return u;
  }
  async school(id: string, db: DB = this.db, write = false) {
    const u = await this.user(id, db);
    if (!['SCHOOL', 'ORG'].includes(u.role))
      throw new ForbiddenException('An organisation account is required.');
    const [o] = await db.query(
      `SELECT o.id,o.name,bool_or(upper(m.role) IN ('OWNER','ADMIN','SCHOOL_ADMIN')) AS can_manage FROM organisation_users m JOIN organisations o ON o.id=m.organisation_id JOIN school_competition_profiles p ON p.organisation_id=o.id WHERE m.user_id=$1 GROUP BY o.id ORDER BY o.name LIMIT 1`,
      [id],
    );
    if (!o)
      throw new ForbiddenException('No organisation workspace is linked.');
    if (write) {
      if (!o.can_manage)
        throw new ForbiddenException(
          'Only an authorised school or club administrator can invite coaches. Demo viewing access cannot manage membership.',
        );
      await db.query('SELECT id FROM organisations WHERE id=$1 FOR UPDATE', [
        o.id,
      ]);
    }
    return o;
  }
  async assignCoach(id: string, teamId: string, body: any) {
    if (
      !body ||
      !Object.prototype.hasOwnProperty.call(body, 'coach_id') ||
      (body.coach_id !== null &&
        (typeof body.coach_id !== 'string' ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            body.coach_id,
          ))) ||
      Object.keys(body).some((k) => k !== 'coach_id')
    )
      throw new BadRequestException(
        'Choose a connected coach or remove the assignment.',
      );
    return this.db.transaction(async (tx) => {
      const school = await this.school(id, tx, true);
      const [team] = await tx.query(
        'SELECT id FROM school_competition_teams WHERE id=$1 AND organisation_id=$2 FOR UPDATE',
        [teamId, school.id],
      );
      if (!team)
        throw new NotFoundException('Team not found in your organisation.');
      if (body.coach_id === null) {
        await tx.query('DELETE FROM school_team_coaches WHERE team_id=$1', [
          teamId,
        ]);
        return { team_id: teamId, coach_id: null, coach_name: null };
      }
      const [coach] = await tx.query(
        "SELECT m.id,concat_ws(' ',u.first_name,u.last_name) name FROM organisation_users m JOIN users u ON u.id=m.user_id WHERE m.organisation_id=$1 AND m.user_id=$2 AND u.role='COACH' AND u.status IS DISTINCT FROM 'SUSPENDED' ORDER BY m.id LIMIT 1 FOR SHARE OF m,u",
        [school.id, body.coach_id],
      );
      if (!coach)
        throw new ConflictException(
          'This coach is no longer connected to your organisation. Refresh the coach directory.',
        );
      await tx.query(
        'INSERT INTO school_team_coaches(team_id,membership_id,assigned_by) VALUES($1,$2,$3) ON CONFLICT(team_id) DO UPDATE SET membership_id=excluded.membership_id,assigned_by=excluded.assigned_by,updated_at=now()',
        [teamId, coach.id, id],
      );
      return {
        team_id: teamId,
        coach_id: body.coach_id,
        coach_name: coach.name,
      };
    });
  }
  async list(id: string) {
    const u = await this.user(id);
    const school = u.role === 'COACH' ? null : await this.school(id);
    const invitations = await this.db.query(
      `SELECT i.id,i.status,i.created_at,i.expires_at,(i.status='pending' AND i.expires_at<=now()) expired,o.name organisation,concat_ws(' ',c.first_name,c.last_name) coach_name,c.profile_image FROM organisation_coach_invitations i JOIN organisations o ON o.id=i.organisation_id JOIN users c ON c.id=i.coach_id WHERE ${school ? 'i.organisation_id=$1' : 'i.coach_id=$1'} ORDER BY i.created_at DESC`,
      [school?.id || id],
    );
    const coaches = school
      ? await this.db.query(
          "SELECT DISTINCT u.id,u.first_name,u.last_name,u.profile_image FROM organisation_users m JOIN users u ON u.id=m.user_id WHERE m.organisation_id=$1 AND u.role='COACH' AND u.status IS DISTINCT FROM 'SUSPENDED' ORDER BY u.first_name,u.last_name,u.id",
          [school.id],
        )
      : [];
    const assignments =
      u.role === 'COACH'
        ? await this.db.query(
            'SELECT t.id,t.name,t.season,t.sport,o.name organisation FROM school_team_coaches a JOIN school_competition_teams t ON t.id=a.team_id JOIN organisation_users m ON m.id=a.membership_id AND m.organisation_id=t.organisation_id JOIN organisations o ON o.id=t.organisation_id WHERE m.user_id=$1 ORDER BY t.season DESC,o.name,t.name',
            [id],
          )
        : [];
    return {
      school,
      can_manage: !!school?.can_manage,
      invitations,
      coaches,
      assignments,
    };
  }
  async invite(id: string, b: any) {
    if (
      !b ||
      typeof b.email !== 'string' ||
      b.email.length > 254 ||
      !/^\S+@\S+\.\S+$/.test(b.email.trim()) ||
      Object.keys(b).some((k) => k !== 'email')
    )
      throw new BadRequestException(
        'Enter the registered coach’s email address.',
      );
    await this.db.transaction(async (tx) => {
      const school = await this.school(id, tx, true);
      const [coach] = await tx.query(
        "SELECT id FROM users WHERE lower(email)=lower($1) AND role='COACH' AND status IS DISTINCT FROM 'SUSPENDED'",
        [b.email.trim()],
      );
      if (!coach)
        throw new BadRequestException(
          'No available coach account matches that email. Ask the coach to register first.',
        );
      const [member] = await tx.query(
        'SELECT id FROM organisation_users WHERE organisation_id=$1 AND user_id=$2',
        [school.id, coach.id],
      );
      if (member)
        throw new ConflictException(
          'This coach is already linked to your organisation.',
        );
      const [pending] = await tx.query(
        "SELECT id FROM organisation_coach_invitations WHERE organisation_id=$1 AND coach_id=$2 AND status='pending' AND expires_at>now()",
        [school.id, coach.id],
      );
      if (pending)
        throw new ConflictException(
          'An invitation is already awaiting this coach.',
        );
      await tx.query(
        "INSERT INTO organisation_coach_invitations(organisation_id,coach_id,invited_by) VALUES($1,$2,$3) ON CONFLICT(organisation_id,coach_id) DO UPDATE SET invited_by=excluded.invited_by,status='pending',created_at=now(),expires_at=now()+interval '14 days',responded_at=NULL",
        [school.id, coach.id, id],
      );
    });
    return this.list(id);
  }
  async respond(id: string, invitation: string, b: any) {
    if (
      !b ||
      !['accepted', 'declined'].includes(b.status) ||
      Object.keys(b).some((k) => k !== 'status')
    )
      throw new BadRequestException('Accept or decline this invitation.');
    await this.db.transaction(async (tx) => {
      const u = await this.user(id, tx);
      if (u.role !== 'COACH')
        throw new ForbiddenException('A coach account is required.');
      const [base] = await tx.query(
        'SELECT organisation_id FROM organisation_coach_invitations WHERE id=$1 AND coach_id=$2',
        [invitation, id],
      );
      if (!base) throw new NotFoundException('Invitation not found.');
      await tx.query('SELECT id FROM organisations WHERE id=$1 FOR UPDATE', [
        base.organisation_id,
      ]);
      const [i] = await tx.query(
        "SELECT i.* FROM organisation_coach_invitations i WHERE i.id=$1 AND i.coach_id=$2 AND i.status='pending' AND i.expires_at>now() FOR UPDATE",
        [invitation, id],
      );
      if (!i)
        throw new ConflictException(
          'This invitation has expired or has already been answered.',
        );
      const [admin] = await tx.query(
        "SELECT m.id FROM organisation_users m JOIN users u ON u.id=m.user_id WHERE m.organisation_id=$1 AND m.user_id=$2 AND upper(m.role) IN ('OWNER','ADMIN','SCHOOL_ADMIN') AND u.status IS DISTINCT FROM 'SUSPENDED'",
        [i.organisation_id, i.invited_by],
      );
      if (!admin)
        throw new ForbiddenException(
          'The inviting administrator no longer manages this organisation.',
        );
      if (b.status === 'accepted') {
        const [membership] = await tx.query(
          "INSERT INTO organisation_users(user_id,organisation_id,role) SELECT $1,$2,'COACH' WHERE NOT EXISTS(SELECT 1 FROM organisation_users WHERE user_id=$1 AND organisation_id=$2) RETURNING id",
          [id, i.organisation_id],
        );
        if (!membership)
          throw new ConflictException(
            'You are already linked to this organisation. Ask the administrator to withdraw this invitation.',
          );
        await tx.query(
          'UPDATE organisation_coach_invitations SET membership_id=$2 WHERE id=$1',
          [invitation, membership.id],
        );
      }
      await tx.query(
        'UPDATE organisation_coach_invitations SET status=$2,responded_at=now() WHERE id=$1',
        [invitation, b.status],
      );
    });
    return this.list(id);
  }
  async revoke(id: string, invitation: string) {
    await this.db.transaction(async (tx) => {
      const school = await this.school(id, tx, true);
      const [i] = await tx.query(
        'SELECT * FROM organisation_coach_invitations WHERE id=$1 AND organisation_id=$2 FOR UPDATE',
        [invitation, school.id],
      );
      if (!i) throw new NotFoundException('Invitation not found.');
      if (i.status === 'accepted')
        await tx.query(
          "DELETE FROM organisation_users WHERE organisation_id=$1 AND user_id=$2 AND id=$3 AND upper(role)='COACH'",
          [school.id, i.coach_id, i.membership_id],
        );
      await tx.query(
        "UPDATE organisation_coach_invitations SET status='revoked',responded_at=now() WHERE id=$1",
        [invitation],
      );
    });
    return this.list(id);
  }
}
