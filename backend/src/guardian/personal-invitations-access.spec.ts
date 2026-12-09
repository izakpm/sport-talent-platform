import { guardianContext } from './guardian-context';
const parent = {
    sub: '11111111-1111-1111-1111-111111111111',
    role: 'GUARDIAN',
  },
  child = '22222222-2222-2222-2222-222222222222';
it('allows managed parents to read and answer personal invitations, never view-only parents', async () => {
  for (const [method, path] of [
    ['GET', '/team-hub/personal-sessions/invitations'],
    [
      'POST',
      '/team-hub/personal-sessions/33333333-3333-3333-3333-333333333333/respond',
    ],
  ]) {
    const req = { method, path, headers: { 'x-athlete-id': child } },
      db = { query: jest.fn().mockResolvedValue([{ mode: 'managed' }]) };
    expect((await guardianContext(db as any, req, parent)).userId).toBe(child);
    db.query.mockResolvedValue([{ mode: 'view' }]);
    await expect(guardianContext(db as any, req, parent)).rejects.toThrow(
      'approved parent link',
    );
    db.query.mockResolvedValue([]);
    await expect(guardianContext(db as any, req, parent)).rejects.toThrow(
      'not linked',
    );
  }
});
