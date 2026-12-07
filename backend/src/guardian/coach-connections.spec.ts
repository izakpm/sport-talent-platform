import { TeamInvitationsService } from './team-invitations.service';
const athlete = '11111111-1111-1111-1111-111111111111';
function setup(connected = true, duplicate = false) {
  const query = jest.fn(async (sql: string) => {
    if (sql.includes('SELECT u.id FROM coach_player_accounts'))
      return connected ? [{ id: athlete }] : [];
    if (sql.includes('UNION ALL')) return duplicate ? [{ exists: 1 }] : [];
    if (sql.includes('count(*)')) return [{ count: 0 }];
    if (sql.startsWith('INSERT INTO team_invitations'))
      return [{ id: 'invite' }];
    return [];
  });
  const svc = new TeamInvitationsService({
    query,
    transaction: (fn: any) => fn({ query }),
  } as any);
  jest.spyOn(svc, 'authorize').mockResolvedValue();
  jest.spyOn(svc, 'ownedTeam').mockResolvedValue({ id: 'team' });
  return { svc, query };
}
it('binds a connected-player invitation without granting membership', async () => {
  const { svc, query } = setup();
  const invite = await svc.create('coach', 'team', athlete);
  expect(invite.token).toHaveLength(43);
  expect(
    query.mock.calls.find(([sql]) =>
      sql.startsWith('INSERT INTO team_invitations'),
    ),
  ).toEqual(
    expect.arrayContaining([
      expect.stringContaining('child_id'),
      expect.arrayContaining([athlete]),
    ]),
  );
  expect(
    query.mock.calls.some(([sql]) =>
      sql.includes('INSERT INTO coach_player_accounts'),
    ),
  ).toBe(false);
});
it('rejects people not connected to the coach', async () => {
  await expect(
    setup(false).svc.create('coach', 'team', athlete),
  ).rejects.toThrow('already connected');
});
it('rejects duplicate memberships and invitations', async () => {
  await expect(
    setup(true, true).svc.create('coach', 'team', athlete),
  ).rejects.toThrow('outstanding');
});
it('rejects malformed athlete identifiers', async () => {
  await expect(setup().svc.create('coach', 'team', 'bad')).rejects.toThrow(
    'Choose',
  );
});
it('rejects a targeted link claimed by a different athlete', async () => {
  const { svc, query } = setup();
  query.mockResolvedValue([
    {
      id: 'invite',
      child_id: athlete,
      status: 'open',
      expires_at: new Date(Date.now() + 60000),
      coach_id: 'coach',
    },
  ] as any);
  await expect(
    svc.acceptAthlete('someone-else', { token: 'a'.repeat(43), consent: true }),
  ).rejects.toThrow('different athlete');
});
it('rejects a targeted link claimed for a different managed child', async () => {
  const { svc, query } = setup();
  query.mockResolvedValue([
    {
      id: 'invite',
      child_id: athlete,
      status: 'open',
      expires_at: new Date(Date.now() + 60000),
      coach_id: 'coach',
    },
  ] as any);
  jest.spyOn(svc, 'managed').mockResolvedValue({ id: 'other' });
  await expect(
    svc.accept('parent', {
      token: 'a'.repeat(43),
      consent: true,
      child_id: '22222222-2222-2222-2222-222222222222',
    }),
  ).rejects.toThrow('different athlete');
});
it('blocks confirmation into an archived team', async () => {
  const { svc } = setup();
  jest.spyOn(svc, 'ownedTeam').mockResolvedValue({ archived_at: new Date() });
  await expect(
    svc.decide('coach', 'team', 'invite', { status: 'confirmed' }),
  ).rejects.toThrow('archived');
});
