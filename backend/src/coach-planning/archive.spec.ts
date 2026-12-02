import { PlanningService } from './planning.service';
function setup(rows: any[][]) {
  const query = jest.fn();
  rows.forEach((r) => query.mockResolvedValueOnce(r));
  const db = {
    query: jest.fn().mockResolvedValue([{ role: 'COACH', status: 'ACTIVE' }]),
    transaction: (fn) => fn({ query }),
  };
  return { service: new PlanningService(db as any), query, db };
}
it('archives and restores only an owned team, without deleting history', async () => {
  const { service, query } = setup([
    [{ id: 't' }],
    [],
    [{ id: 't', archived_at: 'date' }],
    [{ id: 't', archived_at: 'date' }],
    [{ id: 't', archived_at: null }],
  ]);
  expect((await service.archiveTeam('c', 't', true)).archived_at).toBe('date');
  expect((await service.archiveTeam('c', 't', false)).archived_at).toBeNull();
  expect(query.mock.calls.some(([sql]) => /DELETE/i.test(sql))).toBe(false);
});
it('blocks archive while upcoming sessions exist', async () => {
  const { service, query } = setup([[{ id: 't' }], [{ id: 'future' }]]);
  await expect(service.archiveTeam('c', 't', true)).rejects.toThrow(
    'upcoming sessions',
  );
  expect(query).toHaveBeenCalledTimes(2);
});
it('rejects another coach’s team', async () => {
  const { service, query } = setup([[]]);
  await expect(service.archiveTeam('c', 'other', true)).rejects.toThrow(
    'Team not found',
  );
  expect(query.mock.calls[0][1]).toEqual(['other', 'c']);
});
it.each(['player', 'session', 'team'])(
  'blocks %s changes on an archive',
  async (kind) => {
    const { service } = setup([[{ id: 't', archived_at: 'date' }]]);
    const call =
      kind === 'player'
        ? service.savePlayer('c', 't', {})
        : kind === 'team'
          ? service.saveTeam('c', {}, 't')
          : service.saveEvents('c', 't', {
              title: 'Practice',
              kind: 'practice',
              date: '2026-01-01',
              start_time: '10:00',
              end_time: '11:00',
            });
    await expect(call).rejects.toThrow('archived');
  },
);
it('excludes archived teams by default but supports history views', async () => {
  const { service, db } = setup([]);
  await service.teams('c');
  expect(db.query.mock.calls.at(-1)[1]).toEqual(['c', false]);
  await service.teams('c', true);
  expect(db.query.mock.calls.at(-1)[1]).toEqual(['c', true]);
});
