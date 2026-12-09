import { AvailabilityService } from './availability.service';
import { guardianContext } from '../guardian/guardian-context';
const child = '22222222-2222-2222-2222-222222222222',
  event = '33333333-3333-3333-3333-333333333333';
const parent = {
  sub: '11111111-1111-1111-1111-111111111111',
  role: 'GUARDIAN',
};
it('allows a managing parent to respond but keeps older linked athletes read-only', async () => {
  const req = {
    method: 'POST',
    path: `/team-hub/sessions/${event}/availability`,
    headers: { 'x-athlete-id': child },
  };
  const db = { query: jest.fn().mockResolvedValue([{ mode: 'managed' }]) };
  expect((await guardianContext(db as any, req, parent)).actorId).toBe(
    parent.sub,
  );
  db.query.mockResolvedValue([{ mode: 'view' }]);
  await expect(guardianContext(db as any, req, parent)).rejects.toThrow(
    'read-only',
  );
  expect(
    (await guardianContext(db as any, { ...req, method: 'GET' }, parent))
      .userId,
  ).toBe(child);
  db.query.mockResolvedValue([]);
  await expect(guardianContext(db as any, req, parent)).rejects.toThrow(
    'not linked',
  );
});
it('does not accept arbitrary response states or extra trusted fields', async () => {
  const service = new AvailabilityService({} as any);
  for (const body of [
    { status: 'verified', note: '' },
    { status: 'going', note: '', actor_id: 'other' },
    { status: 'going', note: 'x'.repeat(301) },
  ])
    await expect(service.save(child, event, body, child)).rejects.toThrow(
      'Choose',
    );
});
it('rejects unrelated athletes and coaches before returning availability', async () => {
  const query = jest
    .fn()
    .mockResolvedValueOnce([{ role: 'ATHLETE' }])
    .mockResolvedValueOnce([{ team_id: 't', coach_id: 'c' }])
    .mockResolvedValueOnce([]);
  const service = new AvailabilityService({ query } as any);
  await expect(service.list(child, event)).rejects.toThrow('active member');
  query
    .mockResolvedValueOnce([{ role: 'COACH' }])
    .mockResolvedValueOnce([{ team_id: 't', coach_id: 'other' }]);
  await expect(service.list(child, event)).rejects.toThrow('another coach');
});
it('never writes responses for a closed session or on behalf of an unlinked child', async () => {
  const query = jest.fn().mockResolvedValue([]),
    db = { query, transaction: async (fn: any) => fn(db) };
  const service = new AvailabilityService(db as any);
  jest
    .spyOn(service, 'access')
    .mockResolvedValue({ event: {}, role: 'ATHLETE', can_respond: false });
  await expect(
    service.save(child, event, { status: 'going', note: '' }, child),
  ).rejects.toThrow('closed');
  expect(query).not.toHaveBeenCalled();
  jest
    .spyOn(service, 'access')
    .mockResolvedValue({ event: {}, role: 'ATHLETE', can_respond: true });
  await expect(
    service.save(child, event, { status: 'going', note: '' }, parent.sub),
  ).rejects.toThrow('managed-child');
  expect(query).not.toHaveBeenCalledWith(
    expect.stringContaining('INSERT'),
    expect.anything(),
  );
});
