import { HubService } from './hub.service';
const player = '11111111-1111-1111-1111-111111111111';
it('validates month before loading attendance and scopes history to owned records', async () => {
  const db = { query: jest.fn().mockResolvedValue([]) };
  const service = new HubService(db as any);
  for (const month of ['2026-00', '2026-13', '2026-01 OR true', ''])
    await expect(service.sessions('athlete', month)).rejects.toThrow(
      'valid attendance',
    );
  expect(db.query).not.toHaveBeenCalled();
  jest.spyOn(service, 'authorize').mockResolvedValue('ATHLETE');
  jest.spyOn(service, 'teams').mockResolvedValue([]);
  await service.sessions('athlete', '2025-02');
  expect(db.query).toHaveBeenCalledWith(
    expect.stringContaining('OR a.user_id=$2'),
    [[], 'athlete', '2025-02-01'],
  );
  expect(db.query.mock.calls[0][0]).not.toContain('LIMIT 500');
});
it('rejects malformed or duplicated bulk selections', async () => {
  const service = new HubService({} as any);
  jest.spyOn(service, 'authorize').mockResolvedValue('COACH');
  for (const b of [
    { status: 'verified', player_ids: [] },
    { status: 'verified', player_ids: [player, player] },
    { status: 'verified', player_ids: ['bad'] },
    { status: 'verified', player_ids: [player], user_id: 'other' },
    { status: 'declined', player_ids: [player] },
  ])
    await expect(service.batchAttendance('coach', 'event', b)).rejects.toThrow(
      'Select',
    );
});
it('does not overwrite a QR check-in or partially save a changed selection', async () => {
  const query = jest
    .fn()
    .mockResolvedValue([{ id: player, status: 'verified' }]);
  const db = { query, transaction: async (fn: any) => fn(db) };
  const service = new HubService(db as any);
  jest.spyOn(service, 'authorize').mockResolvedValue('COACH');
  jest
    .spyOn(service, 'ownedEvent')
    .mockResolvedValue({
      team_id: 'team',
      cancelled: false,
      starts_at: '2020-01-01T00:00:00Z',
    });
  await expect(
    service.batchAttendance('coach', 'event', {
      status: 'absent',
      player_ids: [player],
    }),
  ).rejects.toThrow('Attendance has changed');
  expect(query).toHaveBeenCalledTimes(1);
  query.mockResolvedValue([]);
  await expect(
    service.batchAttendance('coach', 'event', {
      status: 'verified',
      player_ids: [player],
    }),
  ).rejects.toThrow('roster has changed');
});
it('rejects future or cancelled session batches before touching the roster', async () => {
  const query = jest.fn();
  const db = { query, transaction: async (fn: any) => fn(db) };
  const service = new HubService(db as any);
  jest.spyOn(service, 'authorize').mockResolvedValue('COACH');
  for (const event of [
    { cancelled: true, starts_at: '2020-01-01' },
    { cancelled: false, starts_at: '2099-01-01' },
  ]) {
    jest.spyOn(service, 'ownedEvent').mockResolvedValue(event);
    await expect(
      service.batchAttendance('coach', 'event', {
        status: 'verified',
        player_ids: [player],
      }),
    ).rejects.toThrow('after a session starts');
  }
  expect(query).not.toHaveBeenCalled();
});
