import { guardianContext } from '../guardian/guardian-context';
const parent = {
  sub: '11111111-1111-1111-1111-111111111111',
  role: 'GUARDIAN',
  email: 'parent@test.com',
};
it.each([
  ['GET', '/notifications'],
  ['POST', '/notifications/read'],
])('allows parent-owned notifications %s %s', async (method, path) => {
  const db = { query: jest.fn() };
  expect(
    await guardianContext(db as any, { method, path, headers: {} }, parent),
  ).toEqual({ userId: parent.sub, role: 'GUARDIAN', email: parent.email });
  expect(db.query).not.toHaveBeenCalled();
});
it('does not allow notification access under delegated child identity', async () => {
  await expect(
    guardianContext(
      {} as any,
      {
        method: 'GET',
        path: '/notifications',
        headers: { 'x-athlete-id': '22222222-2222-2222-2222-222222222222' },
      },
      parent,
    ),
  ).rejects.toThrow('child workspace');
});
it('does not allow unrelated endpoints through the exception', async () => {
  await expect(
    guardianContext(
      {} as any,
      { method: 'POST', path: '/notifications/admin', headers: {} },
      parent,
    ),
  ).rejects.toThrow('Select a linked child');
});
