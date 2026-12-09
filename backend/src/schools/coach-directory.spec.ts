import { CoachDirectoryService } from './coach-directory.service';
it('refuses demo-viewer membership management', async () => {
  const query = jest
    .fn()
    .mockResolvedValueOnce([{ role: 'SCHOOL' }])
    .mockResolvedValueOnce([{ id: 'school', can_manage: false }]);
  const service = new CoachDirectoryService({ query } as any);
  await expect(service.school('demo', { query } as any, true)).rejects.toThrow(
    'Demo viewing',
  );
  expect(query).toHaveBeenCalledTimes(2);
});
it('does not accept arbitrary membership roles or another coach invitation', async () => {
  const query = jest
    .fn()
    .mockResolvedValueOnce([{ role: 'COACH' }])
    .mockResolvedValueOnce([]);
  const db = { query, transaction: async (fn: any) => fn(db) };
  const service = new CoachDirectoryService(db as any);
  await expect(
    service.respond('coach', 'invite', { status: 'accepted', role: 'OWNER' }),
  ).rejects.toThrow('Accept or decline');
  await expect(
    service.respond('coach', 'invite', { status: 'accepted' }),
  ).rejects.toThrow('not found');
  expect(query).not.toHaveBeenCalledWith(
    expect.stringContaining('INSERT'),
    expect.anything(),
  );
});
it('rejects suspended or athlete accounts', async () => {
  for (const u of [
    { role: 'COACH', status: 'SUSPENDED' },
    { role: 'ATHLETE' },
  ]) {
    const service = new CoachDirectoryService({
      query: jest.fn().mockResolvedValue([u]),
    } as any);
    await expect(service.list('id')).rejects.toThrow('account is required');
  }
});
