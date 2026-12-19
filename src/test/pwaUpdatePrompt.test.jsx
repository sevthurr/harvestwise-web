/**
 * Global PWA update prompt (client/src/app/global/components/shared/PwaUpdatePrompt.jsx).
 *
 * The service worker is registered with `registerType: 'prompt'`, so a deployed
 * build waits until something calls `applyUpdate()`. This prompt is the global
 * affordance that does so, for every workspace.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

const { subscribeUpdateAvailable, applyUpdate, state } = vi.hoisted(() => ({
  subscribeUpdateAvailable: vi.fn(),
  applyUpdate: vi.fn(),
  state: {
    user: { role: { role_name: 'Farmer' } },
    langCode: 'ceb',
    activeRole: 'farmer',
    authLang: 'en',
  },
}));

vi.mock('../app/global/lib/pwaUpdate', () => ({
  subscribeUpdateAvailable,
  applyUpdate,
}));

vi.mock('../app/global/contexts/AuthContext', () => ({
  useAuth: () => ({ user: state.user }),
}));

vi.mock('../app/global/contexts/LanguageContext', () => ({
  useLanguage: () => ({ langCode: state.langCode, activeRole: state.activeRole }),
}));

vi.mock('../app/auth/usePublicAuthLanguage', () => ({
  usePublicAuthLanguage: () => ({ authLang: state.authLang }),
}));

import { PwaUpdatePrompt } from '../app/global/components/shared/PwaUpdatePrompt';

describe('PwaUpdatePrompt', () => {
  let signal;

  beforeEach(() => {
    vi.clearAllMocks();
    state.user = { role: { role_name: 'Farmer' } };
    state.langCode = 'ceb';
    state.activeRole = 'farmer';
    state.authLang = 'en';
    subscribeUpdateAvailable.mockImplementation((listener) => {
      signal = listener;
      return vi.fn();
    });
  });

  it('renders nothing until an update is waiting', () => {
    render(<PwaUpdatePrompt />);
    expect(screen.queryByText('Adunay bag-ong update sa app')).toBeNull();
  });

  it('shows the prompt when a new build is waiting', () => {
    render(<PwaUpdatePrompt />);
    act(() => signal(true));

    expect(screen.getByText('Adunay bag-ong update sa app')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'I-update karon' })).toBeInTheDocument();
  });

  it('activates the waiting worker when Update now is clicked', () => {
    render(<PwaUpdatePrompt />);
    act(() => signal(true));

    fireEvent.click(screen.getByRole('button', { name: 'I-update karon' }));
    expect(applyUpdate).toHaveBeenCalledTimes(1);
  });

  it('hides again when the signal clears', () => {
    render(<PwaUpdatePrompt />);
    act(() => signal(true));
    act(() => signal(false));

    expect(screen.queryByText('Adunay bag-ong update sa app')).toBeNull();
  });

  it('unsubscribes on unmount', () => {
    const unsubscribe = vi.fn();
    subscribeUpdateAvailable.mockReturnValue(unsubscribe);

    const { unmount } = render(<PwaUpdatePrompt />);
    unmount();

    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('uses the language selected on the login page on public pages', () => {
    state.user = null;
    state.langCode = 'en';
    state.activeRole = null;
    state.authLang = 'tl';

    render(<PwaUpdatePrompt />);
    act(() => signal(true));

    expect(screen.getByText('May available na update sa app')).toBeInTheDocument();
    expect(screen.getByText('Handa nang i-install ang bagong bersyon ng HarvestWise.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'I-update ngayon' })).toBeInTheDocument();
  });

  it('uses the farmer language for an authenticated farmer', () => {
    state.user = { role: { role_name: 'Farmer' } };
    state.langCode = 'tl';
    state.activeRole = 'farmer';
    state.authLang = 'en';

    render(<PwaUpdatePrompt />);
    act(() => signal(true));

    expect(screen.getByText('May available na update sa app')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'I-update ngayon' })).toBeInTheDocument();
  });

  it.each(['dftc', 'admin', 'superadmin'])(
    'forces English for the %s role even when the language context is Cebuano',
    (role) => {
      state.user = { role: { role_name: role } };
      state.langCode = 'ceb';
      state.activeRole = role;
      state.authLang = 'ceb';

      render(<PwaUpdatePrompt />);
      act(() => signal(true));

      expect(screen.getByText('App update available')).toBeInTheDocument();
      expect(screen.getByText('A new version of HarvestWise is ready to install.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Update now' })).toBeInTheDocument();
      expect(screen.queryByText('Adunay bag-ong update sa app')).toBeNull();
    },
  );
});
