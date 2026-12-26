import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LoginPage from '../page';
import { AuthService } from '@/lib/services/auth-service';
import { TotpAuthService } from '@/lib/services/totp-auth-service';
import { WebauthnAuthService } from '@/lib/services/webauthn-auth-service';
import { LOGIN_AVATAR_CACHE_KEY } from '@/components/rhine-login/avatar-cache';
import { UnlockTransitionProvider } from '@/contexts/UnlockTransitionContext';

const mockPush = vi.fn();
const mockReplace = vi.fn();
const mockPrefetch = vi.fn();
const mockLogin = vi.fn();
const mockSetLanguage = vi.fn();

let mockPasskeySupported = false;

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace, prefetch: mockPrefetch }),
  useSearchParams: () => new URLSearchParams(),
}));

function renderLogin() {
  return render(
    <UnlockTransitionProvider>
      <LoginPage />
    </UnlockTransitionProvider>
  );
}

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: false,
    login: mockLogin,
  }),
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    language: 'en',
    setLanguage: mockSetLanguage,
    t: (key: string) => key,
  }),
}));

vi.mock('@/contexts/ServerInfoContext', () => ({
  useServerInfo: () => ({
    serverName: 'Lanlu',
    serverInfo: {
      name: 'Lanlu',
      motd: '',
      total_archives: 5353,
      total_pages_read: 192,
      version: '1.0.0',
      version_desc: 'test',
      version_name: 'Cangjie',
    },
  }),
}));

vi.mock('@/lib/services/auth-service', () => ({
  AuthService: {
    login: vi.fn(),
  },
}));

vi.mock('@/lib/services/totp-auth-service', () => ({
  TotpAuthService: {
    verifyLogin: vi.fn(),
  },
}));

vi.mock('@/lib/services/webauthn-auth-service', () => ({
  WebauthnAuthService: {
    isSupported: () => mockPasskeySupported,
    loginWithPasskey: vi.fn(),
  },
}));

describe('Rhine Lab LoginPage', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockPasskeySupported = false;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1280 });
    Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: 800 });
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('renders Paper Lab White theme by default with independent palette toggle and left-aligned password placeholder', () => {
    const { container } = renderLogin();
    const root = container.querySelector('.rhine-login-root');
    expect(root).toHaveAttribute('data-phase', 'ready');
    expect(root).toHaveAttribute('data-dark-palette', 'false');
    expect(screen.getByTestId('rhine-sculpture-fallback')).toBeInTheDocument();
    expect(screen.getByTestId('operator-default-avatar')).toBeInTheDocument();
    expect(screen.queryByTestId('operator-avatar-image')).not.toBeInTheDocument();
    expect(screen.getByText('SYNTHESIZE INFORMATION')).toBeInTheDocument();
    expect(screen.getByTestId('rhine-callouts')).toBeInTheDocument();
    expect(screen.getByText('TERMINAL NODE')).toBeInTheDocument();
    expect(screen.getByText('SESSION SEAL')).toBeInTheDocument();
    expect(screen.getByTestId('rhine-subtitle')).toHaveTextContent('您的会话已锁定');
    expect(screen.getByTestId('rhine-intro-logo')).toBeInTheDocument();
    expect(screen.queryByTestId('rhine-auth-ring')).not.toBeInTheDocument();

    // Password placeholder is absolutely positioned so the left-side caret does not sit after it
    const pwPlaceholder = screen.getByTestId('password-placeholder');
    expect(pwPlaceholder.className).toContain('absolute');
    expect(pwPlaceholder.style.left).toBe('0px');

    // Independent login palette toggle writes lanlu.rhine-login.palette, not lanlu-ui-theme
    fireEvent.click(screen.getByRole('button', { name: /MODE · LAB/i }));
    expect(root).toHaveAttribute('data-dark-palette', 'true');
    expect(window.localStorage.getItem('lanlu.rhine-login.palette')).toBe('night');
    expect(window.localStorage.getItem('lanlu-ui-theme')).toBeNull();
  });

  it('resolves cached avatar with Canvas RGB-split glitch burst when typing matching username', async () => {
    const sampleDataUrl = 'data:image/png;base64,iVBORw0KGgo=';
    window.localStorage.setItem(
      LOGIN_AVATAR_CACHE_KEY,
      JSON.stringify({
        saria: { assetId: 42, dataUrl: sampleDataUrl, updatedAt: Date.now() },
      })
    );

    renderLogin();
    fireEvent.change(screen.getByLabelText(/auth\.username/i), {
      target: { value: 'Saria' },
    });

    await waitFor(() => {
      expect(screen.getByTestId('operator-avatar-image')).toHaveAttribute('src', sampleDataUrl);
    });
    expect(screen.getByTestId('avatar-glitch-overlay')).toBeInTheDocument();
    expect(screen.getByTestId('avatar-glitch-canvas')).toBeInTheDocument();
    expect(screen.getByText('BIO-IMG SYNCED')).toBeInTheDocument();
  });

  it('shows verifying reticle and bilingual cross-checking subtitle while request is pending', async () => {
    let resolveLogin!: (v: never) => void;
    vi.mocked(AuthService.login).mockImplementationOnce(
      () => new Promise((resolve) => { resolveLogin = resolve as (v: never) => void; })
    );

    const { container } = renderLogin();
    fireEvent.change(screen.getByLabelText(/auth\.username/i), { target: { value: 'doctor' } });
    fireEvent.change(screen.getByLabelText('auth.password'), { target: { value: 'secret' } });
    fireEvent.click(screen.getByRole('button', { name: /REQUEST/i }));

    expect(container.querySelector('.rhine-login-root')).toHaveAttribute('data-phase', 'verifying');
    expect(screen.getByTestId('rhine-auth-ring')).toHaveAttribute('data-variant', 'verifying');
    expect(screen.getByTestId('rhine-subtitle')).toHaveTextContent('正在比对授权口令……');
    expect(screen.getByTestId('rhine-subtitle')).toHaveTextContent('CROSS-CHECKING AUTHORIZATION KEY.');

    resolveLogin({
      success: true,
      data: {
        user: { id: 1, username: 'doctor', isAdmin: true },
        token: { id: 1, name: 'web', token: 'tok', prefix: 'tok', createdAt: '' },
      },
    } as never);
    await waitFor(() => {
      expect(container.querySelector('.rhine-login-root')).toHaveAttribute('data-phase', 'granted');
    });
  });

  it('plays success exit choreography (anchored ring -> shockwave -> layered welcome under parting ∞ -> veil handoff -> preloaded route) on account auth', async () => {
    vi.useFakeTimers();
    window.localStorage.setItem('lanlu.login.username', 'stale-user');
    vi.mocked(AuthService.login).mockResolvedValueOnce({
      success: true,
      data: {
        user: { id: 1, username: 'doctor', isAdmin: true },
        token: { id: 1, name: 'web', token: 'tok', prefix: 'tok', createdAt: '' },
      },
    } as never);

    const { container } = renderLogin();
    const root = container.querySelector('.rhine-login-root');

    fireEvent.change(screen.getByLabelText(/auth\.username/i), {
      target: { value: '  doctor  ' },
    });
    fireEvent.change(screen.getByLabelText('auth.password'), {
      target: { value: 'rhine-secret' },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /REQUEST/i }));
      await Promise.resolve();
    });

    expect(AuthService.login).toHaveBeenCalledWith({
      username: 'doctor',
      password: 'rhine-secret',
      tokenName: 'web',
    });
    expect(window.localStorage.getItem('lanlu.login.username')).toBeNull();
    expect(mockPrefetch).toHaveBeenCalledWith('/');
    expect(root).toHaveAttribute('data-phase', 'granted');
    expect(root).toHaveAttribute('data-exit-stage', 'ring');
    const lockRing = screen.getByTestId('rhine-auth-ring');
    expect(lockRing).toHaveAttribute('data-variant', 'granted');
    expect(lockRing).toHaveAttribute('data-expanding', 'false');
    expect(mockLogin).not.toHaveBeenCalled();

    // t = 620ms: outer-to-inner shockwave + HUD retraction + 3D ∞ dispersion
    await act(async () => {
      vi.advanceTimersByTime(620);
    });
    expect(root).toHaveAttribute('data-exit-stage', 'shockwave');
    expect(screen.getByTestId('rhine-auth-ring')).toHaveAttribute('data-expanding', 'true');

    // t = 900ms: Rhine welcome logo rises beneath transparent 3D ∞ canvas while fins disperse
    // Center auth ring stays mounted with expanding="true" so all tiers finish staggered alpha fadeout
    await act(async () => {
      vi.advanceTimersByTime(280);
    });
    expect(root).toHaveAttribute('data-exit-stage', 'welcome');
    expect(screen.getByTestId('rhine-auth-ring')).toHaveAttribute('data-expanding', 'true');
    expect(screen.getByTestId('rhine-under-logo')).toBeInTheDocument();
    expect(screen.queryByTestId('rhine-unlock-veil')).not.toBeInTheDocument();

    // t = 2300ms: Root-level Rhine unlock veil takes over seamlessly (skipIntro=true)
    await act(async () => {
      vi.advanceTimersByTime(1400);
    });
    const veil = screen.getByTestId('rhine-unlock-veil');
    expect(veil).toHaveAttribute('data-veil-stage', 'holding');
    expect(veil).toHaveAttribute('data-skip-intro', 'true');
    expect(mockLogin).not.toHaveBeenCalled();

    // t = 2360ms: Silently log in and replace route behind the still-opaque unlock veil
    await act(async () => {
      vi.advanceTimersByTime(60);
    });
    expect(mockLogin).toHaveBeenCalledWith('tok', { id: 1, username: 'doctor', isAdmin: true });
    expect(mockReplace).toHaveBeenCalledWith('/');
    expect(screen.getByTestId('rhine-unlock-veil')).toHaveAttribute('data-veil-stage', 'holding');

    // After 560ms hold, veil fades opacity smoothly with bell-shaped cubic-bezier curve
    await act(async () => {
      vi.advanceTimersByTime(580);
    });
    expect(screen.getByTestId('rhine-unlock-veil')).toHaveAttribute('data-veil-stage', 'revealing');

    // Veil unmounts after cubic-bezier fadeout finishes
    await act(async () => {
      vi.advanceTimersByTime(1100);
    });
    expect(screen.queryByTestId('rhine-unlock-veil')).not.toBeInTheDocument();
  });

  it('enters black/orange WARNING denied state on login error and recovers on input or Escape', async () => {
    vi.mocked(AuthService.login).mockRejectedValueOnce(new Error('Invalid credentials'));

    const { container } = renderLogin();
    const root = container.querySelector('.rhine-login-root');

    fireEvent.change(screen.getByLabelText(/auth\.username/i), {
      target: { value: 'saria' },
    });
    fireEvent.change(screen.getByLabelText('auth.password'), {
      target: { value: 'wrong' },
    });
    fireEvent.click(screen.getByRole('button', { name: /REQUEST/i }));

    await waitFor(() => {
      expect(root).toHaveAttribute('data-phase', 'denied');
    });

    expect(screen.getByTestId('rhine-warning-plate')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Invalid credentials');
    expect(window.localStorage.getItem('lanlu.login.username')).toBe('saria');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(root).toHaveAttribute('data-phase', 'ready');
    expect(screen.queryByTestId('rhine-warning-plate')).not.toBeInTheDocument();
  });

  it('supports full TOTP and recovery code flow', async () => {
    vi.useFakeTimers();
    vi.mocked(AuthService.login).mockResolvedValueOnce({
      success: true,
      data: {
        requiresTotp: true,
        challengeId: 'chal-42',
      },
    } as never);
    vi.mocked(TotpAuthService.verifyLogin).mockResolvedValueOnce({
      success: true,
      data: {
        user: { id: 2, username: 'silence', isAdmin: false },
        token: { id: 2, name: 'web', token: 'tok2', prefix: 'tok2', createdAt: '' },
      },
    } as never);

    renderLogin();

    fireEvent.change(screen.getByLabelText(/auth\.username/i), {
      target: { value: 'silence' },
    });
    fireEvent.change(screen.getByLabelText('auth.password'), {
      target: { value: 'pass123' },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /REQUEST/i }));
      await Promise.resolve();
    });

    expect(screen.getByLabelText('auth.totpCode')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'auth.recoveryCode' }));
    expect(screen.getByLabelText('auth.recoveryCode')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'auth.totpCode' }));

    fireEvent.change(screen.getByLabelText('auth.totpCode'), {
      target: { value: '654321' },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /auth\.verifyTotp/i }));
      await Promise.resolve();
    });

    expect(TotpAuthService.verifyLogin).toHaveBeenCalledWith({
      challengeId: 'chal-42',
      code: '654321',
      recoveryCode: '',
    });

    await act(async () => {
      vi.advanceTimersByTime(2400);
    });
    expect(mockLogin).toHaveBeenCalledWith('tok2', { id: 2, username: 'silence', isAdmin: false });
    expect(mockReplace).toHaveBeenCalledWith('/');
  });

  it('shows Passkey login tab when WebAuthn is supported and invokes loginWithPasskey', async () => {
    vi.useFakeTimers();
    mockPasskeySupported = true;
    vi.mocked(WebauthnAuthService.loginWithPasskey).mockResolvedValueOnce({
      success: true,
      data: {
        user: { id: 3, username: 'ifrit', isAdmin: false },
        token: { id: 3, name: 'web', token: 'tok3', prefix: 'tok3', createdAt: '' },
      },
    } as never);

    renderLogin();

    const passkeyTab = screen.getByRole('button', { name: /auth\.passkeyLogin/i });
    fireEvent.click(passkeyTab);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /auth\.passkeyLogin.*REQUEST/i }));
      await Promise.resolve();
    });

    expect(WebauthnAuthService.loginWithPasskey).toHaveBeenCalledTimes(1);

    await act(async () => {
      vi.advanceTimersByTime(2400);
    });
    expect(mockLogin).toHaveBeenCalledWith('tok3', { id: 3, username: 'ifrit', isAdmin: false });
    expect(mockReplace).toHaveBeenCalledWith('/');
  });

  it('detects CapsLock modifier state and shows case-sensitivity warning', () => {
    renderLogin();
    const usernameInput = screen.getByLabelText(/auth\.username/i);

    fireEvent.keyDown(usernameInput, {
      key: 'A',
      modifierCapsLock: true,
    });

    expect(screen.getByText(/CAPS LOCK ENGAGED/i)).toBeInTheDocument();
  });

  it('fetches live avatar from /api/auth/avatar/{username} and falls back cleanly on 404', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(new Blob(['fake-avif'], { type: 'image/avif' }), {
        status: 200,
        headers: { 'content-type': 'image/avif' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    renderLogin();
    const usernameInput = screen.getByLabelText(/auth\.username/i);
    fireEvent.change(usernameInput, { target: { value: '沐白' } });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/auth/avatar/%E6%B2%90%E7%99%BD',
        expect.objectContaining({ method: 'GET' })
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId('operator-avatar-image')).toBeInTheDocument();
    });

    fetchMock.mockResolvedValueOnce(new Response('not found', { status: 404 }));
    fireEvent.change(usernameInput, { target: { value: 'unknown' } });

    await waitFor(() => {
      expect(screen.queryByTestId('operator-avatar-image')).not.toBeInTheDocument();
      expect(screen.getByTestId('operator-default-avatar')).toBeInTheDocument();
    });
  });

  it('on mobile (< 1024px): shows large avatar header, floating auto-dismissing warning popup, and slides panel right before revealing ring', async () => {
    vi.useFakeTimers();
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 390 });
    Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: 844 });

    vi.mocked(AuthService.login).mockRejectedValueOnce(new Error('Wrong pass'));

    renderLogin();
    expect(screen.getByTestId('mobile-dossier-header')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/auth\.username/i), { target: { value: 'doctor' } });
    fireEvent.change(screen.getByLabelText('auth.password'), { target: { value: 'bad' } });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /REQUEST/i }));
      await Promise.resolve();
    });

    expect(screen.getByTestId('mobile-warning-popup')).toBeInTheDocument();
    await act(async () => {
      vi.advanceTimersByTime(2700);
    });
    expect(screen.queryByTestId('mobile-warning-popup')).not.toBeInTheDocument();

    let resolveLogin!: (v: never) => void;
    vi.mocked(AuthService.login).mockImplementationOnce(
      () => new Promise((resolve) => { resolveLogin = resolve as (v: never) => void; })
    );

    fireEvent.change(screen.getByLabelText('auth.password'), { target: { value: 'good' } });
    fireEvent.click(screen.getByRole('button', { name: /REQUEST/i }));

    // Immediately on submit: panel begins sliding right, ring NOT yet mounted
    expect(screen.getByTestId('mobile-panel-wrapper').className).toContain('rl-mobile-panel-exit');
    expect(screen.queryByTestId('rhine-auth-ring')).not.toBeInTheDocument();

    // After 260ms bezier exit clears center: centered auth ring reveals
    await act(async () => {
      vi.advanceTimersByTime(280);
    });
    expect(screen.getByTestId('rhine-auth-ring')).toHaveAttribute('data-variant', 'verifying');

    resolveLogin({
      success: true,
      data: { user: { id: 1, username: 'doctor', isAdmin: true }, token: { id: 1, name: 'web', token: 't', prefix: 't', createdAt: '' } },
    } as never);
  });
});
