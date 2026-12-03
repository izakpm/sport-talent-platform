import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import {
  uuid,
  text,
  integer,
  fail,
  fixtureInput,
  rulesInput,
  calculateStandings,
  standingsInput,
} from './competitions.validation';
@Injectable()
export class CompetitionsService {
  constructor(private readonly db: DataSource) {}
  async access(userId: string, manage = false) {
    const [u] = await this.db.query(
      `SELECT u.status,EXISTS(SELECT 1 FROM competition_admins a WHERE a.user_id=u.id) can_manage FROM users u WHERE u.id=$1`,
      [userId],
    );
    if (!u || u.status === 'SUSPENDED' || (manage && !u.can_manage))
      throw new ForbiddenException(
        manage
          ? 'Competition administrator access is required.'
          : 'Please sign in to view competitions.',
      );
    return u;
  }
  async catalog(userId: string, admin = false) {
    const u = await this.access(userId, admin);
    const groups = await this.db.query(
      `SELECT g.id,g.name,g.season,g.sport_id,s.name sport,g.division,g.category,g.rules,g.version,g.standings_published_at,g.updated_at,${admin ? 'g.standings_draft,g.standings_published,g.standings_draft_stale,' : ''} (g.standings_published IS NOT NULL) has_standings FROM competition_groups g JOIN sports s ON s.id=g.sport_id ${admin ? '' : "WHERE g.standings_published IS NOT NULL OR EXISTS(SELECT 1 FROM school_competition_fixtures f WHERE f.published_data->>'group_id'=g.id::text)"} ORDER BY g.season DESC,g.name,g.division,g.category`,
    );
    const teams = await this.db
      .query(`SELECT t.id,t.organisation_id,t.name,t.season,t.sport,o.name organisation,
 COALESCE(p.logo_url,(SELECT d.logo_url FROM organisation_directory_sources d WHERE d.organisation_id=o.id AND d.logo_url IS NOT NULL ORDER BY d.source LIMIT 1)) logo_url,
 ARRAY(SELECT m.group_id FROM competition_group_teams m WHERE m.team_id=t.id) group_ids
 FROM school_competition_teams t JOIN organisations o ON o.id=t.organisation_id LEFT JOIN school_competition_profiles p ON p.organisation_id=o.id ORDER BY o.name,t.name`);
    return {
      can_manage: u.can_manage,
      groups,
      teams,
      sports: await this.db.query('SELECT id,name FROM sports ORDER BY name'),
      organisations: await this.db.query(
        "SELECT id,name,type FROM organisations WHERE upper(type) IN ('SCHOOL','CLUB') ORDER BY name",
      ),
    };
  }
  private filterGroups(groups: any[], q: any) {
    for (const key of [
      'season',
      'sport_id',
      'competition',
      'division',
      'category',
      'organisation_id',
      'group_id',
    ]) {
      if (q[key] != null && typeof q[key] !== 'string')
        fail('Invalid filters.');
    }
    if (q.season && !/^\d{4}$/.test(q.season)) fail('Choose a valid season.');
    for (const k of ['sport_id', 'organisation_id', 'group_id'])
      if (q[k]) uuid(q[k]);
    return groups.filter(
      (g) =>
        (!q.season || String(g.season) === q.season) &&
        (!q.sport_id || g.sport_id === q.sport_id) &&
        (!q.competition || g.name === q.competition) &&
        (!q.division || g.division === q.division) &&
        (!q.category || g.category === q.category) &&
        (!q.group_id || g.id === q.group_id),
    );
  }
  async fixtures(userId: string, q: any = {}, admin = false) {
    const c = await this.catalog(userId, admin),
      groups = this.filterGroups(c.groups, q);
    const ids = groups.map((g) => g.id);
    const rows = ids.length
      ? await this.db.query(
          admin
            ? `SELECT to_jsonb(f)-'published_data' AS data, f.published_data IS NOT NULL is_published,(f.published_data->>'version')::int published_version FROM school_competition_fixtures f WHERE group_id=ANY($1::uuid[])`
            : `SELECT published_data AS data,true is_published,(published_data->>'version')::int published_version FROM school_competition_fixtures WHERE (published_data->>'group_id')::uuid=ANY($1::uuid[])`,
          [ids],
        )
      : [];
    const teams = new Map(c.teams.map((t) => [t.id, t])),
      gm = new Map(groups.map((g) => [g.id, g]));
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Johannesburg',
    }).format(new Date());
    let fs = rows
      .map((r) => ({
        ...r.data,
        published_data: undefined,
        is_published: r.is_published,
        published_version: r.published_version,
        home: teams.get(r.data.home_team_id),
        away: teams.get(r.data.away_team_id),
        group: gm.get(r.data.group_id),
      }))
      .filter(
        (f) =>
          !q.organisation_id ||
          f.home?.organisation_id === q.organisation_id ||
          f.away?.organisation_id === q.organisation_id,
      );
    const status = q.status || 'all';
    if (
      !['all', 'upcoming', 'results', 'unrecorded', 'drafts'].includes(
        status,
      ) ||
      (!admin && status === 'drafts')
    )
      fail('Invalid fixture filter.');
    fs = fs.filter(
      (f) =>
        status === 'all' ||
        (status === 'upcoming' &&
          f.match_status === 'scheduled' &&
          f.match_date >= today) ||
        (status === 'results' && f.match_status === 'completed') ||
        (status === 'unrecorded' &&
          f.match_status === 'scheduled' &&
          f.match_date < today) ||
        (status === 'drafts' &&
          (!f.is_published || f.version !== f.published_version)),
    );
    const summary = {
      total: fs.length,
      results: fs.filter((f) => f.match_status === 'completed').length,
      upcoming: fs.filter(
        (f) => f.match_status === 'scheduled' && f.match_date >= today,
      ).length,
      schools: new Set(
        fs.flatMap((f) => [f.home?.organisation_id, f.away?.organisation_id]),
      ).size,
    };
    fs.sort(
      (a, b) =>
        (status === 'upcoming'
          ? a.match_date.localeCompare(b.match_date)
          : b.match_date.localeCompare(a.match_date)) ||
        a.id.localeCompare(b.id),
    );
    const page = q.page ? Number(q.page) : 1;
    integer(page, 'page', 1, 100000);
    return {
      fixtures: fs.slice((page - 1) * 40, page * 40),
      total: fs.length,
      page,
      pages: Math.max(1, Math.ceil(fs.length / 40)),
      summary,
    };
  }
  async logs(userId: string, q: any = {}) {
    const c = await this.catalog(userId),
      groups = this.filterGroups(c.groups, q);
    const ids = groups
      .filter(
        (g) =>
          !q.organisation_id ||
          c.teams.some(
            (t) =>
              t.organisation_id === q.organisation_id &&
              t.group_ids.includes(g.id),
          ),
      )
      .map((g) => g.id);
    if (!ids.length) return { logs: [] };
    const rows = await this.db.query(
      `SELECT g.id,g.standings_published data,g.standings_published_at,EXISTS(SELECT 1 FROM school_competition_fixtures f WHERE f.group_id=g.id AND f.published_at>g.standings_published_at) needs_review FROM competition_groups g WHERE g.id=ANY($1::uuid[])`,
      [ids],
    );
    return {
      logs: rows.map((r) => ({
        ...groups.find((g) => g.id === r.id),
        data: r.data
          ? {
              ...r.data,
              rows: r.data.rows.map((row: any) => ({
                ...row,
                team: c.teams.find((t) => t.id === row.team_id),
              })),
            }
          : null,
        needs_review: r.needs_review,
      })),
    };
  }
  private async audit(
    m: any,
    user: string,
    id: string,
    action: string,
    before: any,
    after: any,
  ) {
    await m.query(
      'INSERT INTO competition_audit(actor_id,entity_id,action,before_data,after_data) VALUES($1,$2,$3,$4::jsonb,$5::jsonb)',
      [user, id, action, JSON.stringify(before), JSON.stringify(after)],
    );
  }
  private async group(m: any, id: string) {
    const [g] = await m.query(
      'SELECT * FROM competition_groups WHERE id=$1 FOR UPDATE',
      [id],
    );
    if (!g) throw new NotFoundException('Competition not found.');
    return g;
  }
  private version(actual: number, input: any) {
    if (actual !== integer(input, 'version', 1, 1000000))
      throw new ConflictException('This record changed. Reload before saving.');
  }
  async saveGroup(user: string, b: any, id?: string) {
    await this.access(user, true);
    const name = text(b.name, 'competition name', 160, true),
      season = integer(b.season, 'season', 2000, 2200),
      sport = uuid(b.sport_id, 'Sport'),
      division = text(b.division, 'division', 100, true),
      category = text(b.category, 'team level', 80, true),
      rules = rulesInput(b.rules);
    return this.db.transaction(async (m) => {
      if (!(await m.query('SELECT id FROM sports WHERE id=$1', [sport])).length)
        fail('Choose a listed sport.');
      const old = id ? await this.group(m, id) : null;
      if (old) {
        this.version(old.version, b.version);
        if (
          old.season !== season ||
          old.sport_id !== sport ||
          old.category !== category ||
          old.name !== name ||
          old.division !== division
        )
          fail(
            'Competition identity cannot be changed. Create a new season or division instead.',
          );
      }
      const existing = await m.query(
        'SELECT id FROM competition_groups WHERE name=$1 AND season=$2 AND sport_id=$3 AND division=$4 AND category=$5',
        [name, season, sport, division, category],
      );
      if (existing.length && existing[0].id !== id)
        fail('This competition division already exists.');
      const [g] = old
        ? await m.query(
            'UPDATE competition_groups SET rules=$2::jsonb,standings_draft_stale=true,version=version+1,updated_at=now() WHERE id=$1 RETURNING *',
            [id, JSON.stringify(rules)],
          )
        : await m.query(
            'INSERT INTO competition_groups(name,season,sport_id,division,category,rules) VALUES($1,$2,$3,$4,$5,$6::jsonb) RETURNING *',
            [name, season, sport, division, category, JSON.stringify(rules)],
          );
      await this.audit(m, user, g.id, 'save competition', old, g);
      return g;
    });
  }
  async addTeam(user: string, groupId: string, b: any) {
    await this.access(user, true);
    const org = uuid(b.organisation_id, 'School or club');
    return this.db.transaction(async (m) => {
      const g = await this.group(m, groupId);
      this.version(g.version, b.version);
      const [o] = await m.query(
        "SELECT id FROM organisations WHERE id=$1 AND upper(type) IN ('SCHOOL','CLUB')",
        [org],
      );
      if (!o) fail('Choose a listed school or club.');
      const [sport] = await m.query('SELECT name FROM sports WHERE id=$1', [
        g.sport_id,
      ]);
      let [team] = await m.query(
        'SELECT * FROM school_competition_teams WHERE organisation_id=$1 AND name=$2 AND season=$3 AND sport=$4',
        [org, g.category, g.season, sport.name],
      );
      if (team && team.sport !== sport.name)
        fail(
          'That team name already exists for another sport. Use a distinct team level.',
        );
      if (!team)
        [team] = await m.query(
          "INSERT INTO school_competition_teams(organisation_id,name,season,sport,source_url) VALUES($1,$2,$3,$4,'') RETURNING *",
          [org, g.category, g.season, sport.name],
        );
      await m.query(
        'INSERT INTO competition_group_teams(group_id,team_id) VALUES($1,$2) ON CONFLICT DO NOTHING',
        [groupId, team.id],
      );
      await m.query(
        'UPDATE competition_groups SET standings_draft_stale=true,version=version+1,updated_at=now() WHERE id=$1',
        [groupId],
      );
      await this.audit(m, user, groupId, 'add team', null, team);
      return team;
    });
  }
  async saveFixture(user: string, b: any, id?: string) {
    await this.access(user, true);
    const f = fixtureInput(b);
    return this.db.transaction(async (m) => {
      const g = await this.group(m, f.group_id);
      if (Number(f.match_date.slice(0, 4)) !== g.season)
        fail('Match date must be in the competition season.');
      const members = await m.query(
        'SELECT team_id FROM competition_group_teams WHERE group_id=$1 AND team_id=ANY($2::uuid[])',
        [g.id, [f.home_team_id, f.away_team_id]],
      );
      if (members.length !== 2) fail('Both teams must be in this competition.');
      const [old] = id
        ? await m.query(
            'SELECT * FROM school_competition_fixtures WHERE id=$1 FOR UPDATE',
            [id],
          )
        : [];
      if (id && !old) throw new NotFoundException();
      if (old) {
        this.version(old.version, b.version);
        if (old.group_id !== g.id)
          fail('A fixture cannot be moved to another competition.');
      }
      if (
        (
          await m.query(
            'SELECT id FROM school_competition_fixtures WHERE home_team_id=$1 AND away_team_id=$2 AND match_date=$3 AND ($4::uuid IS NULL OR id<>$4)',
            [f.home_team_id, f.away_team_id, f.match_date, id || null],
          )
        ).length
      )
        fail('These teams already have a fixture on this date.');
      const data = { ...f, competition: g.name, division: g.division };
      const keys = Object.keys(data),
        values = Object.values(data);
      let row: any;
      if (old)
        [row] = await m.query(
          `UPDATE school_competition_fixtures SET ${keys.map((k, i) => `${k}=$${i + 2}`).join(',')},version=version+1,updated_at=now() WHERE id=$1 RETURNING *`,
          [id, ...values],
        );
      else
        [row] = await m.query(
          `INSERT INTO school_competition_fixtures(source_key,${keys.join(',')}) VALUES($1,${keys.map((_, i) => `$${i + 2}`).join(',')}) RETURNING *`,
          ['admin:' + randomUUID(), ...values],
        );
      await this.audit(m, user, row.id, 'save fixture draft', old, row);
      return row;
    });
  }
  async publishFixture(user: string, id: string, b: any) {
    await this.access(user, true);
    if (!['publish', 'unpublish'].includes(b?.action))
      fail('Choose publish or unpublish.');
    return this.db.transaction(async (m) => {
      const [ref] = await m.query(
        'SELECT group_id FROM school_competition_fixtures WHERE id=$1',
        [id],
      );
      if (!ref) throw new NotFoundException();
      await this.group(m, ref.group_id);
      const [old] = await m.query(
        'SELECT * FROM school_competition_fixtures WHERE id=$1 FOR UPDATE',
        [id],
      );
      this.version(old.version, b.version);
      if (b.action === 'publish')
        fixtureInput({
          ...old,
          match_date:
            typeof old.match_date === 'string'
              ? old.match_date
              : new Date(old.match_date).toISOString().slice(0, 10),
        });
      const [row] = await m.query(
        `UPDATE school_competition_fixtures f SET published_data=${b.action === 'publish' ? "jsonb_set(to_jsonb(f)-'published_data'-'published_at','{version}',to_jsonb(f.version+1))" : 'NULL'},published_at=now(),version=version+1 WHERE id=$1 RETURNING *`,
        [id],
      );
      await m.query(
        'UPDATE competition_groups SET standings_draft_stale=true,version=version+1,updated_at=now() WHERE id=$1',
        [ref.group_id],
      );
      await this.audit(m, user, id, b.action + ' fixture', old, row);
      return { ok: true };
    });
  }
  async standings(user: string, id: string, b: any) {
    await this.access(user, true);
    return this.db.transaction(async (m) => {
      const g = await this.group(m, id);
      this.version(g.version, b.version);
      const teams = await m.query(
        'SELECT t.* FROM competition_group_teams m JOIN school_competition_teams t ON t.id=m.team_id WHERE m.group_id=$1',
        [id],
      );
      let draft = g.standings_draft,
        published = g.standings_published;
      const action = b.action;
      if (action === 'calculate') {
        const fixtures = await m.query(
          "SELECT published_data data FROM school_competition_fixtures WHERE published_data->>'group_id'=$1",
          [id],
        );
        draft = {
          basis: 'provisional',
          source_label: 'Published match results',
          source_url: '',
          note: 'Calculated from published league results only. Ranking: points, points difference, then points scored. Equal records share a position. Confirm official tie-breaks before publishing an official table.',
          rows: calculateStandings(
            teams,
            fixtures.map((r) => r.data),
            g.rules,
          ),
        };
      } else if (action === 'save') {
        draft = standingsInput(
          b.standings,
          teams.map((t) => t.id),
        );
      } else if (action === 'publish') {
        if (g.standings_draft_stale)
          fail(
            'Results, teams or rules changed. Recalculate or review and save this draft before publishing.',
          );
        draft = standingsInput(
          draft,
          teams.map((t) => t.id),
        );
        published = draft;
      } else if (action === 'unpublish') {
        published = null;
      } else fail('Invalid standings action.');
      const [row] = await m.query(
        `UPDATE competition_groups SET standings_draft=$2::jsonb,standings_published=$3::jsonb,standings_draft_stale=CASE WHEN $5 THEN false ELSE standings_draft_stale END,standings_published_at=CASE WHEN $4 THEN now() ELSE standings_published_at END,version=version+1,updated_at=now() WHERE id=$1 RETURNING *`,
        [
          id,
          JSON.stringify(draft),
          JSON.stringify(published),
          ['publish', 'unpublish'].includes(action),
          ['calculate', 'save'].includes(action),
        ],
      );
      await this.audit(m, user, id, action + ' standings', g, row);
      return row;
    });
  }
}
