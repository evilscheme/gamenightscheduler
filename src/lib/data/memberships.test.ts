import { describe, it, expect } from 'vitest';
import { fetchMyGamesLite } from './memberships';

type Result = { data: unknown[] | null; error: { message: string } | null };

/** Minimal client: `.from(table).select().eq()` resolves to that table's result. */
function fakeClient(results: Record<string, Result>) {
  return {
    from: (table: string) => ({ select: () => ({ eq: async () => results[table] }) }),
  } as never;
}

describe('fetchMyGamesLite', () => {
  it('merges games the user runs and games they joined', async () => {
    const client = fakeClient({
      games: { data: [{ id: 'g1', name: 'Mine' }], error: null },
      game_memberships: { data: [{ game_id: 'g2', games: { id: 'g2', name: 'Joined' } }], error: null },
    });
    expect(await fetchMyGamesLite(client, 'u1')).toEqual([
      { id: 'g1', name: 'Mine' },
      { id: 'g2', name: 'Joined' },
    ]);
  });

  it.each(['games', 'game_memberships'])('throws when the %s read fails', async (failing) => {
    const ok: Result = { data: [], error: null };
    const client = fakeClient({
      games: ok,
      game_memberships: ok,
      [failing]: { data: null, error: { message: 'permission denied' } },
    });
    await expect(fetchMyGamesLite(client, 'u1')).rejects.toThrow('permission denied');
  });
});
