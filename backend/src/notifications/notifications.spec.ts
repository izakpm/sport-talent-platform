import { NotificationsService } from './notifications.service';
it('cannot dismiss an approval or mark another account notification read', async () => {
  const query = jest.fn();
  const service = new NotificationsService({ query } as any, {} as any);
  jest.spyOn(service, 'list').mockResolvedValue({
    count: 2,
    items: [
      {
        id: 'action',
        title: 'Approve',
        detail: '',
        href: '/',
        action: true,
        count: 1,
        read: false,
      },
      {
        id: 'own-post',
        title: 'Update',
        detail: '',
        href: '/',
        action: false,
        count: 1,
        read: false,
      },
    ],
  });
  await service.read('parent', {
    ids: ['action', 'another-account-post', 'own-post'],
  });
  expect(query).toHaveBeenCalledWith(
    expect.stringContaining('INSERT INTO notification_receipts'),
    ['parent', ['own-post']],
  );
});
it('rejects suspended accounts before reading any notifications', async () => {
  const query = jest
    .fn()
    .mockResolvedValue([{ role: 'GUARDIAN', status: 'SUSPENDED' }]);
  const service = new NotificationsService({ query } as any, {} as any);
  await expect(service.list('parent')).rejects.toThrow('unavailable');
  expect(query).toHaveBeenCalledTimes(1);
});
it('rejects malformed read requests', async () => {
  const service = new NotificationsService({} as any, {} as any);
  await expect(service.read('parent', { ids: 'all' })).rejects.toThrow(
    'Choose',
  );
});
