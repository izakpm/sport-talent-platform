import { DataSource } from 'typeorm';
import { PlanningService } from './planning.service';

function setup(rows: any[][]) {
  const query = jest.fn();
  rows.forEach((row) => query.mockResolvedValueOnce(row));
  const service = new PlanningService({
    query: jest.fn().mockResolvedValue([{ role: 'COACH', status: 'ACTIVE' }]),
    transaction: (fn) => fn({ query }),
  } as unknown as DataSource);
  return { service, query };
}
describe('team sport catalog', () => {
  it('stores the canonical database sport on new teams', async () => {
    const { service, query } = setup([
      [{ name: 'Hockey' }],
      [{ id: 'team', sport: 'Hockey' }],
    ]);
    await expect(
      service.saveTeam('coach', {
        name: 'U16 A',
        age_group: 'U16',
        sport: 'hockey',
      }),
    ).resolves.toMatchObject({ sport: 'Hockey' });
    expect(query.mock.calls[1][1]).toEqual([
      'U16 A',
      'U16',
      '',
      'coach',
      'Hockey',
    ]);
  });
  it('rejects an unknown sport without inserting a team', async () => {
    const { service, query } = setup([[]]);
    await expect(
      service.saveTeam('coach', {
        name: 'A',
        age_group: 'U16',
        sport: 'made up',
      }),
    ).rejects.toThrow('Choose a sport');
    expect(query).toHaveBeenCalledTimes(1);
  });
  it('does not change the sport underneath existing players or sessions', async () => {
    const { service, query } = setup([
      [{ id: 'team', sport: 'Rugby' }],
      [{ name: 'Hockey' }],
      [{ exists: 1 }],
    ]);
    await expect(
      service.saveTeam(
        'coach',
        { name: 'A', age_group: 'U16', sport: 'Hockey' },
        'team',
      ),
    ).rejects.toThrow('already has players');
    expect(query).toHaveBeenCalledTimes(3);
  });
  it('rejects positions from another sport before writing', async () => {
    const { service, query } = setup([
      [{ id: 'team', sport: 'Hockey' }],
      [{ name: 'Goalkeeper' }],
    ]);
    await expect(
      service.savePlayer('coach', 'team', {
        first_name: 'A',
        last_name: 'B',
        position: 'Flanker',
      }),
    ).rejects.toThrow('Choose a position');
    expect(query).toHaveBeenCalledTimes(2);
  });
});
