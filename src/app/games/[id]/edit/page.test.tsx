import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@/components/ui';
import { fetchFutureSessions, updateGame, upsertPlayDate } from '@/lib/data';
import EditGamePage from './page';

const push = vi.fn();
const router = { push };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useParams: () => ({ id: 'game-1' }),
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ authStatus: 'authenticated', profile: { id: 'gm-1' } }),
}));
vi.mock('@/hooks/useAuthRedirect', () => ({ useAuthRedirect: () => {} }));
vi.mock('@/hooks/useUserPreferences', () => ({
  useUserPreferences: () => ({ weekStartDay: 0, timezone: null, use24h: false }),
}));
vi.mock('@/lib/supabase/client', () => ({ getSupabaseClient: () => ({}) }));
vi.mock('@/hooks/useGameMeta', () => ({
  useGameMeta: () => ({
    loading: false,
    game: {
      id: 'game-1',
      gm_id: 'gm-1',
      name: 'Game Night',
      play_days: [5],
      ad_hoc_only: false,
      scheduling_window_months: 2,
      default_start_time: '18:00:00',
      default_end_time: '22:00:00',
      invite_code: 'invite',
      members: [],
    },
  }),
}));
vi.mock('@/lib/data', () => ({
  fetchFutureSessions: vi.fn().mockResolvedValue({ data: [{ date: '2099-01-02' }] }),
  upsertPlayDate: vi.fn(),
  updateGame: vi.fn().mockResolvedValue({ error: null }),
  regenerateInviteCode: vi.fn(),
  deleteGame: vi.fn(),
}));

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <EditGamePage />
      </ToastProvider>
    </QueryClientProvider>
  );
}

describe('EditGamePage default session times', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    ['Start Time', 'Please enter a default start time'],
    ['End Time', 'Please enter a default end time'],
  ])('names a blank %s instead of sending it', (label, message) => {
    renderPage();

    fireEvent.change(screen.getByLabelText(label), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    expect(screen.getByText(message)).toBeInTheDocument();
    expect(updateGame).not.toHaveBeenCalled();
  });

  // Switching to ad-hoc writes play dates before the game itself is saved.
  it('writes no play dates when a blank time blocks an ad-hoc conversion', () => {
    renderPage();

    fireEvent.click(screen.getByRole('switch', { name: /ad-hoc scheduling/i }));
    fireEvent.change(screen.getByLabelText('End Time'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    expect(screen.getByText('Please enter a default end time')).toBeInTheDocument();
    expect(fetchFutureSessions).not.toHaveBeenCalled();
    expect(upsertPlayDate).not.toHaveBeenCalled();
  });

  it('saves the times that were entered', async () => {
    renderPage();

    fireEvent.change(screen.getByLabelText('End Time'), { target: { value: '23:15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/games/game-1'));
    expect(updateGame).toHaveBeenCalledWith(
      expect.anything(),
      'game-1',
      expect.objectContaining({ default_start_time: '18:00', default_end_time: '23:15' })
    );
  });
});
