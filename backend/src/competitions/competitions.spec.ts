import {
  fixtureInput,
  calculateStandings,
  standingsInput,
} from './competitions.validation';
import { CompetitionsService } from './competitions.service';
const h = '11111111-1111-1111-1111-111111111111',
  a = '22222222-2222-2222-2222-222222222222',
  g = '33333333-3333-3333-3333-333333333333';
const match = {
  group_id: g,
  home_team_id: h,
  away_team_id: a,
  match_date: '2026-06-01',
  match_status: 'completed',
  home_score: 20,
  away_score: 14,
  home_bonus: 1,
  away_bonus: 1,
  counts_for_log: true,
  source_label: 'Organiser',
  source_url: 'https://example.com',
};
const rules = { win: 4, draw: 2, loss: 0, confirmed: true };
it('requires complete valid results, real dates and different opponents', () => {
  expect(fixtureInput(match).home_score).toBe(20);
  for (const patch of [
    { away_team_id: h },
    { match_date: '2026-02-30' },
    { home_score: -1 },
    { away_score: null },
    { match_status: 'scheduled' },
    { kickoff: '25:60' },
    { source_url: 'javascript:alert(1)' },
  ])
    expect(() => fixtureInput({ ...match, ...patch })).toThrow();
});
it('calculates bonuses and excludes knockout, incomplete and cancelled fixtures', () => {
  const rows = calculateStandings(
    [{ id: h }, { id: a }],
    [
      match,
      { ...match, counts_for_log: false },
      { ...match, match_status: 'cancelled' },
      { ...match, match_status: 'scheduled' },
    ],
    rules,
  );
  expect(rows[0]).toMatchObject({
    team_id: h,
    played: 1,
    won: 1,
    points: 5,
    points_for: 20,
    points_against: 14,
    difference: 6,
    bonus: 1,
  });
  expect(rows[1]).toMatchObject({ lost: 1, points: 1 });
});
it('handles draws and shared ranks without inventing an alphabetical tie-break', () => {
  const rows = calculateStandings(
    [{ id: h }, { id: a }],
    [
      {
        ...match,
        home_score: 12,
        away_score: 12,
        home_bonus: 0,
        away_bonus: 0,
      },
    ],
    rules,
  );
  expect(rows.map((r) => [r.position, r.drawn, r.points])).toEqual([
    [1, 1, 2],
    [1, 1, 2],
  ]);
});
it('will not calculate unconfirmed points rules', () => {
  expect(() =>
    calculateStandings([], [], { ...rules, confirmed: false }),
  ).toThrow(/Confirm/);
});
it('validates official sources, full team coverage, totals and adjustment explanations', () => {
  const rows = calculateStandings([{ id: h }, { id: a }], [match], rules);
  const b = {
    basis: 'official',
    source_label: 'Organiser',
    source_url: 'https://example.com',
    rows,
  };
  expect(standingsInput(b, [h, a]).rows).toHaveLength(2);
  expect(() => standingsInput({ ...b, source_url: '' }, [h, a])).toThrow();
  expect(() =>
    standingsInput({ ...b, rows: [rows[0], rows[0]] }, [h, a]),
  ).toThrow();
  expect(() =>
    standingsInput({ ...b, rows: [{ ...rows[0], played: 3 }, rows[1]] }, [
      h,
      a,
    ]),
  ).toThrow();
  expect(() =>
    standingsInput({ ...b, rows: [{ ...rows[0], adjustment: -1 }, rows[1]] }, [
      h,
      a,
    ]),
  ).toThrow();
});
it('denies management to ordinary or suspended users before any mutation', async () => {
  for (const user of [
    { status: 'ACTIVE', can_manage: false },
    { status: 'SUSPENDED', can_manage: true },
  ]) {
    const db: any = {
      query: jest.fn().mockResolvedValue([user]),
      transaction: jest.fn(),
    };
    const service = new CompetitionsService(db);
    await expect(service.saveFixture(h, match)).rejects.toThrow();
    await expect(service.saveGroup(h, {})).rejects.toThrow();
    await expect(service.publishFixture(h, g, {})).rejects.toThrow();
    await expect(service.standings(h, g, {})).rejects.toThrow();
    expect(db.transaction).not.toHaveBeenCalled();
  }
});
