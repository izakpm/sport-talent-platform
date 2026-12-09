import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { HubService } from '../team-hub/hub.service';
import { INVITATION_FROM } from '../team-hub/session-invitation.sql';
export type Notice = {
  id: string;
  title: string;
  detail: string;
  href: string;
  action: boolean;
  count: number;
  read: boolean;
};
@Injectable()
export class NotificationsService {
  constructor(
    private readonly db: DataSource,
    private readonly hub: HubService,
  ) {}
  async list(id: string) {
    const [user] = await this.db.query(
      'SELECT role,status FROM users WHERE id=$1',
      [id],
    );
    if (!user || user.status === 'SUSPENDED')
      throw new ForbiddenException('This account is unavailable.');
    const items: Notice[] = [];
    const add = (
      key: string,
      title: string,
      detail: string,
      href: string,
      count = 1,
    ) =>
      items.push({
        id: key,
        title,
        detail,
        href,
        action: true,
        count,
        read: false,
      });
    if (['GUARDIAN', 'COACH', 'ATHLETE'].includes(user.role)) {
      const scope =
        user.role === 'GUARDIAN'
          ? "i.status='awaiting_parent' AND EXISTS(SELECT 1 FROM guardian_links l WHERE l.guardian_id=$1 AND l.child_id=i.child_id AND l.status='accepted')"
          : user.role === 'COACH'
            ? "i.coach_id=$1 AND i.status='pending'"
            : "i.child_id=$1 AND i.acceptance_mode='athlete' AND i.status='awaiting_parent'";
      const invitations = await this.db.query(
        `SELECT i.id,i.team_id,i.child_id,t.name,concat_ws(' ',u.first_name,u.last_name) player FROM team_invitations i JOIN coach_teams t ON t.id=i.team_id AND t.coach_id=i.coach_id JOIN users u ON u.id=i.child_id JOIN users c ON c.id=i.coach_id WHERE ${scope} AND i.expires_at>now() AND t.archived_at IS NULL AND u.status IS DISTINCT FROM 'SUSPENDED' AND c.status IS DISTINCT FROM 'SUSPENDED' ORDER BY i.created_at`,
        [id],
      );
      for (const i of invitations)
        add(
          'team:' + i.id,
          user.role === 'GUARDIAN'
            ? 'Approve team invitation'
            : user.role === 'COACH'
              ? 'Confirm player'
              : 'Parent approval needed',
          `${i.player} · ${i.name}`,
          user.role === 'GUARDIAN'
            ? '/dashboard/parents/connections?child=#team-approvals'
            : user.role === 'COACH'
              ? `/dashboard/coaches/teams/${i.team_id}#team-approvals`
              : '/dashboard/athlete/connections',
        );
    }
    if (user.role === 'COACH') {
      const schoolInvites = await this.db.query(
        "SELECT i.id,o.name FROM organisation_coach_invitations i JOIN organisations o ON o.id=i.organisation_id WHERE i.coach_id=$1 AND i.status='pending' AND i.expires_at>now() ORDER BY i.created_at",
        [id],
      );
      for (const i of schoolInvites)
        add(
          'school:' + i.id,
          'School or club invitation',
          i.name,
          '/dashboard/coaches/connections#school-connections',
        );
    }
    if (user.role === 'ATHLETE') {
      const links = await this.db.query(
        "SELECT l.id,concat_ws(' ',u.first_name,u.last_name) name FROM guardian_links l JOIN users u ON u.id=l.guardian_id WHERE l.child_id=$1 AND l.status='pending' AND l.mode='view' AND u.role='GUARDIAN' AND u.status IS DISTINCT FROM 'SUSPENDED'",
        [id],
      );
      for (const l of links)
        add(
          'guardian:' + l.id,
          'Parent link request',
          l.name,
          '/dashboard/athlete/connections',
        );
    }
    if (user.role === 'COACH') {
      const summary = await this.hub.summary(id);
      if (summary.pending > 0)
        add(
          'verification',
          'Verification requests',
          `${summary.pending} attendance, activity or achievement requests`,
          '/dashboard/coaches/verification',
          summary.pending,
        );
    }
    if (['COACH', 'ATHLETE'].includes(user.role)) {
      const sessions = await this.db.query(
        `SELECT e.id,e.title ${INVITATION_FROM} AND i.status='pending' AND NOT e.cancelled AND (e.date+e.start_time) AT TIME ZONE 'Africa/Johannesburg'>now()`,
        [id],
      );
      for (const e of sessions)
        add(
          'session:' + e.id,
          'Session invitation',
          e.title,
          user.role === 'COACH'
            ? '/dashboard/coaches/schedule'
            : '/dashboard/athlete/calendar',
        );
    }
    if (user.role === 'GUARDIAN') {
      const children = await this.db.query(
        "SELECT c.id,concat_ws(' ',c.first_name,c.last_name) name FROM guardian_links l JOIN users c ON c.id=l.child_id WHERE l.guardian_id=$1 AND l.status='accepted' AND l.mode='managed' AND c.role='ATHLETE' AND c.status IS DISTINCT FROM 'SUSPENDED'",
        [id],
      );
      for (const child of children) {
        const sessions = await this.db.query(
          `SELECT e.id,e.title ${INVITATION_FROM} AND i.status='pending' AND NOT e.cancelled AND (e.date+e.start_time) AT TIME ZONE 'Africa/Johannesburg'>now()`,
          [child.id],
        );
        for (const e of sessions)
          add(
            'child-session:' + child.id + ':' + e.id,
            'Respond to session invitation',
            `${child.name} · ${e.title}`,
            '/dashboard/parents/calendar?child=' + child.id,
          );
      }
    }
    // Recheck membership for every request; affiliation alone never grants access.
    if (['GUARDIAN', 'ATHLETE', 'COACH'].includes(user.role)) {
      const scope =
        user.role === 'COACH'
          ? 't.coach_id=$1'
          : `EXISTS(SELECT 1 FROM coach_player_accounts a JOIN coach_team_players p ON p.id=a.player_id AND p.team_id=a.team_id JOIN users child ON child.id=a.user_id WHERE a.team_id=t.id AND p.status='active' AND child.status IS DISTINCT FROM 'SUSPENDED' AND ${user.role === 'ATHLETE' ? 'a.user_id=$1' : "EXISTS(SELECT 1 FROM guardian_links l WHERE l.guardian_id=$1 AND l.child_id=a.user_id AND l.status='accepted')"})`;
      const posts = await this.db.query(
        `SELECT p.id,p.title,t.name,r.notification_key IS NOT NULL AS read FROM coach_team_posts p JOIN coach_teams t ON t.id=p.team_id LEFT JOIN notification_receipts r ON r.user_id=$1 AND r.notification_key='post:'||p.id::text WHERE ${scope} AND p.coach_id<>$1 AND t.archived_at IS NULL AND p.created_at>now()-interval '30 days' ORDER BY p.created_at DESC LIMIT 100`,
        [id],
      );
      for (const p of posts)
        items.push({
          id: 'post:' + p.id,
          title: p.title,
          detail: p.name,
          href:
            user.role === 'GUARDIAN'
              ? '/dashboard/parents/feed?child='
              : user.role === 'COACH'
                ? '/dashboard/coaches/feed'
                : '/dashboard/athlete/feed',
          action: false,
          count: 1,
          read: p.read,
        });
    }
    return {
      items,
      count: items.reduce((n, i) => n + (!i.read ? i.count : 0), 0),
    };
  }
  async read(id: string, body: any) {
    if (
      !Array.isArray(body?.ids) ||
      body.ids.length > 100 ||
      body.ids.some((v: any) => typeof v !== 'string')
    )
      throw new BadRequestException('Choose notifications to mark as read.');
    const { items } = await this.list(id);
    const keys = items
      .filter((i) => !i.action && body.ids.includes(i.id))
      .map((i) => i.id);
    if (keys.length)
      await this.db.query(
        'INSERT INTO notification_receipts(user_id,notification_key) SELECT $1,unnest($2::text[]) ON CONFLICT(user_id,notification_key) DO NOTHING',
        [id, keys],
      );
    return { saved: true };
  }
}
