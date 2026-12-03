import { BadRequestException } from '@nestjs/common';
export function fail(message: string): never {
  throw new BadRequestException(message);
}
export function uuid(value: any, label = 'Selection'): string {
  if (
    typeof value !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value,
    )
  )
    fail(`${label} is invalid.`);
  return value;
}
export function text(
  value: any,
  label: string,
  max = 200,
  required = false,
): string {
  if (value == null && !required) return '';
  if (
    typeof value !== 'string' ||
    value.trim().length > max ||
    (required && !value.trim())
  )
    fail(`Check ${label}.`);
  return value.trim();
}
export function integer(
  value: any,
  label: string,
  min = 0,
  max = 1000,
): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  )
    fail(`Check ${label}.`);
  return value;
}
export function url(value: any) {
  const s = text(value, 'source URL', 1000);
  if (s) {
    try {
      const u = new URL(s);
      if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password)
        throw Error();
    } catch {
      fail('Enter a valid http or https source URL.');
    }
  }
  return s;
}
export function date(value: any) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value
  )
    fail('Enter a valid match date.');
  return value;
}
export function rulesInput(b: any) {
  return {
    win: integer(b?.win, 'win points', 0, 20),
    draw: integer(b?.draw, 'draw points', 0, 20),
    loss: integer(b?.loss, 'loss points', 0, 20),
    confirmed: b?.confirmed === true,
  };
}
export function fixtureInput(b: any) {
  if (!b || typeof b !== 'object') fail('Fixture details are required.');
  const home = uuid(b.home_team_id, 'Home team'),
    away = uuid(b.away_team_id, 'Away team');
  if (home === away) fail('Choose two different teams.');
  const status = text(b.match_status, 'status', 20, true);
  if (!['scheduled', 'completed', 'postponed', 'cancelled'].includes(status))
    fail('Choose a valid match status.');
  const hs = b.home_score == null ? null : integer(b.home_score, 'home score'),
    as = b.away_score == null ? null : integer(b.away_score, 'away score');
  if (
    (hs === null) !== (as === null) ||
    (status === 'completed' && hs === null) ||
    (status !== 'completed' && hs !== null)
  )
    fail(
      'Completed matches need both scores. Other fixtures must not have a result.',
    );
  const kickoff = text(b.kickoff, 'kick-off', 8);
  if (kickoff && !/^([01]\d|2[0-3]):[0-5]\d(:00)?$/.test(kickoff))
    fail('Enter a valid kick-off time.');
  if (typeof b.counts_for_log !== 'boolean')
    fail('Choose whether this match counts towards the log.');
  return {
    group_id: uuid(b.group_id, 'Competition'),
    home_team_id: home,
    away_team_id: away,
    match_date: date(b.match_date),
    kickoff: kickoff || null,
    match_status: status,
    home_score: hs,
    away_score: as,
    counts_for_log: b.counts_for_log,
    home_bonus: integer(b.home_bonus ?? 0, 'home bonus points', 0, 10),
    away_bonus: integer(b.away_bonus ?? 0, 'away bonus points', 0, 10),
    venue: text(b.venue, 'venue'),
    round: text(b.round, 'round'),
    decision_note: text(b.decision_note, 'notes', 2000),
    source_url: url(b.source_url),
    source_label: text(b.source_label, 'source', 200, true),
  };
}
export type LogRow = {
  team_id: string;
  position: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  points_for: number;
  points_against: number;
  difference: number;
  bonus: number;
  adjustment: number;
  points: number;
  note: string;
};
export function calculateStandings(
  teams: any[],
  fixtures: any[],
  rules: any,
): LogRow[] {
  if (!rules?.confirmed)
    fail('Confirm the competition points rules before calculating standings.');
  const map = new Map<string, LogRow>(
    teams.map((t) => [
      t.id,
      {
        team_id: t.id,
        position: 0,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        points_for: 0,
        points_against: 0,
        difference: 0,
        bonus: 0,
        adjustment: 0,
        points: 0,
        note: '',
      },
    ]),
  );
  for (const f of fixtures) {
    if (f.match_status !== 'completed' || !f.counts_for_log) continue;
    const h = map.get(f.home_team_id),
      a = map.get(f.away_team_id);
    if (!h || !a)
      fail('A published fixture has a team outside this competition.');
    if (f.home_score == null || f.away_score == null)
      fail('A completed fixture is missing scores.');
    for (const [row, scored, against, bonus] of [
      [h, f.home_score, f.away_score, f.home_bonus],
      [a, f.away_score, f.home_score, f.away_bonus],
    ] as const) {
      row.played++;
      row.points_for += scored;
      row.points_against += against;
      row.bonus += bonus || 0;
      if (scored > against) {
        row.won++;
        row.points += rules.win;
      } else if (scored === against) {
        row.drawn++;
        row.points += rules.draw;
      } else {
        row.lost++;
        row.points += rules.loss;
      }
      row.points += bonus || 0;
      row.difference = row.points_for - row.points_against;
    }
  }
  const rows = [...map.values()].sort(
    (a, b) =>
      b.points - a.points ||
      b.difference - a.difference ||
      b.points_for - a.points_for ||
      a.team_id.localeCompare(b.team_id),
  );
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    r.position =
      prev &&
      r.points === prev.points &&
      r.difference === prev.difference &&
      r.points_for === prev.points_for
        ? prev.position
        : i + 1;
  });
  return rows;
}
export function standingsInput(b: any, teamIds: string[]): any {
  if (!b || !['official', 'provisional'].includes(b.basis))
    fail('Choose official or provisional standings.');
  if (
    !Array.isArray(b.rows) ||
    b.rows.length !== teamIds.length ||
    !teamIds.length ||
    b.rows.length > 150
  )
    fail('Include every team once in the standings.');
  const seen = new Set<string>();
  const rows = b.rows
    .map((r: any) => {
      const id = uuid(r.team_id, 'Team');
      if (!teamIds.includes(id) || seen.has(id))
        fail('Include every competition team exactly once.');
      seen.add(id);
      const result: LogRow = {
        team_id: id,
        position: integer(r.position, 'position', 1, teamIds.length),
        played: integer(r.played, 'played'),
        won: integer(r.won, 'won'),
        drawn: integer(r.drawn, 'drawn'),
        lost: integer(r.lost, 'lost'),
        points_for: integer(r.points_for, 'points for', 0, 100000),
        points_against: integer(r.points_against, 'points against', 0, 100000),
        difference: 0,
        bonus: integer(r.bonus ?? 0, 'bonus', 0, 1000),
        adjustment: integer(r.adjustment ?? 0, 'adjustment', -1000, 1000),
        points: integer(r.points, 'points', -1000, 10000),
        note: text(r.note, 'team note', 500),
      };
      if (result.played !== result.won + result.drawn + result.lost)
        fail('Played must equal wins, draws and losses.');
      if (result.adjustment && !result.note)
        fail('Explain points adjustments in the team note.');
      result.difference = result.points_for - result.points_against;
      return result;
    })
    .sort((a: LogRow, b: LogRow) => a.position - b.position);
  const source_url = url(b.source_url),
    source_label = text(b.source_label, 'standings source', 200, true);
  if (b.basis === 'official' && !source_url)
    fail('Official standings require a source URL.');
  return {
    basis: b.basis,
    source_url,
    source_label,
    note: text(b.note, 'standings notes', 2000),
    rows,
  };
}
