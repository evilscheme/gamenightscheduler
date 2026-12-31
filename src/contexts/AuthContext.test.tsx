import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';

type AuthCallback = (event: string, session: unknown) => Promise<void>;
const auth = vi.hoisted(() => ({ emit: null as unknown as AuthCallback }));

vi.mock('@/lib/supabase/client', () => ({
  getSupabaseClient: () => client,
  onSupabaseStatus: () => () => {},
}));
vi.mock('@/lib/data/users', () => ({
  fetchUserProfile: vi.fn(async () => ({ data: { id: 'u1' }, error: null })),
}));

const client = {
  auth: {
    onAuthStateChange: (callback: AuthCallback) => {
      auth.emit = callback;
      return { data: { subscription: { unsubscribe: () => {} } } };
    },
  },
};

import { AuthProvider } from './AuthContext';

const session = { user: { id: 'u1' } };

function Reader({ name, read }: { name: string; read: () => Promise<string> }) {
  const query = useQuery({ queryKey: [name], queryFn: read });
  return <p>{`${name}: ${query.data ?? query.status}`}</p>;
}

describe('AuthProvider after a token refresh', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}')));
  });

  it('reloads reads that failed and leaves the rest alone', async () => {
    const failing = vi.fn<() => Promise<string>>().mockRejectedValueOnce(new Error('held back')).mockResolvedValue('loaded');
    const working = vi.fn(async () => 'loaded');
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <Reader name="failing" read={failing} />
          <Reader name="working" read={working} />
        </AuthProvider>
      </QueryClientProvider>,
    );
    await act(() => auth.emit('INITIAL_SESSION', session));
    await screen.findByText('failing: error');
    await screen.findByText('working: loaded');

    await act(() => auth.emit('TOKEN_REFRESHED', session));

    await waitFor(() => expect(screen.getByText('failing: loaded')).toBeInTheDocument());
    expect(failing).toHaveBeenCalledTimes(2);
    expect(working).toHaveBeenCalledTimes(1);
  });
});
