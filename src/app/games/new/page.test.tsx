import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createGame } from '@/lib/data';
import NewGamePage from './page';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ authStatus: 'authenticated', user: { id: 'gm-1' }, profile: { id: 'gm-1' } }),
}));
vi.mock('@/hooks/useAuthRedirect', () => ({ useAuthRedirect: () => {} }));
vi.mock('@/hooks/useUserPreferences', () => ({
  useUserPreferences: () => ({ weekStartDay: 0, timezone: null, use24h: false }),
}));
vi.mock('@/lib/supabase/client', () => ({ getSupabaseClient: () => ({}) }));
vi.mock('@/lib/data', () => ({
  fetchUserGameCount: vi.fn().mockResolvedValue({ count: 0 }),
  createGame: vi.fn().mockResolvedValue({ data: { id: 'game-1' }, error: null }),
}));

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NewGamePage />
    </QueryClientProvider>
  );
  fireEvent.change(screen.getByLabelText('Game Name'), { target: { value: 'Game Night' } });
  fireEvent.click(screen.getByRole('button', { name: 'Friday' }));
}

describe('NewGamePage default session times', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    ['Start Time', 'Please enter a default start time'],
    ['End Time', 'Please enter a default end time'],
  ])('names a blank %s instead of sending it', (label, message) => {
    renderPage();

    fireEvent.change(screen.getByLabelText(label), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Game' }));

    expect(screen.getByText(message)).toBeInTheDocument();
    expect(createGame).not.toHaveBeenCalled();
  });

  it('creates the game with the times that were entered', async () => {
    renderPage();

    fireEvent.change(screen.getByLabelText('Start Time'), { target: { value: '17:30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Game' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/games/game-1'));
    expect(createGame).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ default_start_time: '17:30', default_end_time: '22:00' })
    );
  });
});
