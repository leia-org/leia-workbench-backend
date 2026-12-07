import { afterEach, describe, expect, test, vi } from 'vitest';

vi.mock('../src/models/Replication.js', () => ({
  default: { find: vi.fn() },
}));

import Replication from '../src/models/Replication.js';
import repository from '../src/repositories/v1/ReplicationRepository.js';

afterEach(() => vi.clearAllMocks());

function mockResults(rows) {
  const query = {
    sort: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue(rows),
  };
  Replication.find.mockReturnValue(query);
  return query;
}

describe('replication pagination and filters', () => {
  test('sorts by the requested field and returns a value cursor', async () => {
    const rows = Array.from({ length: 11 }, (_, index) => ({
      id: `replication-${index}`,
      name: `Replication ${index}`,
      updatedAt: new Date(`2026-01-${String(index + 1).padStart(2, '0')}T00:00:00Z`),
    }));
    const query = mockResults(rows);

    const page = await repository.findAll({
      orderBy: 'updated,desc',
      active: true,
    });

    expect(query.sort).toHaveBeenCalledWith({ updatedAt: -1, _id: -1 });
    expect(Replication.find.mock.calls[0][0].$and).toContainEqual({ isActive: true });
    expect(page.replications).toHaveLength(10);
    expect(page.nextCursor).toBe('replication-9');
    expect(page.nextValue).toEqual(rows[9].updatedAt);
  });

  test('applies compound cursor, repeatable and duration filters', async () => {
    const query = mockResults([]);
    const lastId = '65a1f0000000000000000001';

    await repository.findAll({
      lastReplicationId: lastId,
      lastValue: 'Some Replication',
      orderBy: 'name,asc',
      repeatable: false,
      timed: false,
    });

    const conditions = Replication.find.mock.calls[0][0].$and;
    expect(query.sort).toHaveBeenCalledWith({ name: 1, _id: 1 });
    expect(conditions).toContainEqual({ isRepeatable: false });
    expect(conditions).toContainEqual({
      $or: [{ duration: null }, { duration: { $lte: 0 } }],
    });
    expect(conditions.at(-1).$or[1]._id.$gt.toString()).toBe(lastId);
  });
});
