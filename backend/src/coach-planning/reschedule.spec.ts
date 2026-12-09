import { PlanningService } from './planning.service';
const original = {
  title: 'Practice',
  kind: 'practice',
  date: '2026-12-10',
  start_time: '16:00',
  end_time: '17:00',
  venue: 'Field A',
  notes: '',
};
function setup() {
  let current = { ...original };
  const posts: unknown[][] = [];
  const query = jest.fn(async (sql: string, values: any[] = []) => {
    if (sql.includes('FROM coach_teams'))
      return [{ id: 'team', timezone: 'Africa/Johannesburg' }];
    if (sql.includes('SELECT id FROM coach_schedule_events'))
      return [{ id: 'event' }];
    if (sql.includes('SELECT cancelled'))
      return [{ ...current, cancelled: false }];
    if (sql.includes('UPDATE coach_schedule_events')) {
      current = {
        ...current,
        title: values[1],
        kind: values[2],
        date: values[3],
        start_time: values[4],
        end_time: values[5],
        venue: values[6],
        notes: values[7],
      };
      return [{ id: 'event' }];
    }
    if (sql.includes('INSERT INTO coach_team_posts')) posts.push(values);
    return [];
  });
  const db = { query, transaction: async (fn: any) => fn({ query }) };
  const service = new PlanningService(db as any);
  jest.spyOn(service, 'authorize').mockResolvedValue(undefined);
  return { service, posts, query };
}
it.each(['date', 'start_time', 'end_time', 'venue'] as const)(
  'publishes a session update when %s changes, but not on an unchanged retry',
  async (field) => {
    const { service, posts } = setup();
    const values = {
      date: '2026-12-11',
      start_time: '16:15',
      end_time: '18:00',
      venue: 'Indoor court B',
    };
    const changed = { ...original, [field]: values[field] };
    await service.saveEvents('coach', 'team', changed, 'event');
    expect(posts).toHaveLength(1);
    expect(posts[0]).toEqual(
      expect.arrayContaining(['team', 'coach', 'event']),
    );
    expect(posts[0][3]).toEqual(expect.stringContaining(original[field]));
    expect(posts[0][3]).toEqual(expect.stringContaining(values[field]));
    await service.saveEvents('coach', 'team', changed, 'event');
    expect(posts).toHaveLength(1);
  },
);
it('does not announce unchanged schedule details or a notes-only edit', async () => {
  const { service, posts } = setup();
  await service.saveEvents('coach', 'team', original, 'event');
  await service.saveEvents(
    'coach',
    'team',
    { ...original, notes: 'Bring boots' },
    'event',
  );
  expect(posts).toHaveLength(0);
});
it('fails the transaction if the update announcement cannot be saved', async () => {
  const { service, query } = setup();
  const normal = query.getMockImplementation()!;
  query.mockImplementation(async (sql, values) => {
    if (sql.includes('INSERT INTO coach_team_posts'))
      throw Error('Feed unavailable');
    return normal(sql, values);
  });
  await expect(
    service.saveEvents(
      'coach',
      'team',
      { ...original, venue: 'Court B' },
      'event',
    ),
  ).rejects.toThrow('Feed unavailable');
});
