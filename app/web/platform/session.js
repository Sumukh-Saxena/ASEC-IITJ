import { ApiError } from '../../src/api/errors';

export const signedOutKey = 'asec.signed-out';
const signInStartedKey = 'asec.sign-in-started';
let returningFromSignIn = false;

export function readSignInResult() {
  const url = new URL(location.href);
  const result = url.searchParams.get('login');
  returningFromSignIn = result === 'ok' && sessionStorage.getItem(signInStartedKey) === '1';
  if (result !== null) {
    sessionStorage.removeItem(signInStartedKey);
    url.searchParams.delete('login');
    history.replaceState(history.state, '', url);
  }
  return {
    unknown: 'Ask your AH to add you',
    failed: 'Google sign-in could not be completed. Please try again.',
    rate: 'Too many sign-in attempts. Please try again later.',
  }[result];
}

export function createBrowserSession(base) {
  let binding;
  return {
    async load() {
      if (binding !== undefined) return binding;
      const blocked = localStorage.getItem(signedOutKey);
      if (blocked && !returningFromSignIn) return null;
      // /me returns a public account binding. The credential itself stays in the cookie.
      try {
        const response = await fetch(`${base}/me`, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
        if (response.status === 401) return (binding = null);
        if (response.ok) {
          const value = response.headers.get('X-ASEC-Session');
          if (value) {
            if (blocked?.replace(/^revoked:/, '') === value) return (binding = null);
            if (blocked && returningFromSignIn) localStorage.removeItem(signedOutKey);
            return (binding = value);
          }
        }
      } catch {
        // Let the common client obtain a failure for the restore-error screen.
      }
      return 'browser-restore-pending';
    },
    async save(value) {
      binding = value;
    },
    async clear() {
      binding = null;
    },
    markSignedOut(value) {
      localStorage.setItem(signedOutKey, value || 'revoked:');
    },
  };
}

export async function revokeBrowserSession(base) {
  const pending = localStorage.getItem(signedOutKey);
  if (!pending || pending.startsWith('revoked:')) return;
  const response = await fetch(`${base}/auth/logout`, {
    method: 'POST', headers: { 'X-ASEC-Web': '1', 'X-ASEC-Session': pending },
    signal: AbortSignal.timeout(8000),
  });
  if ((response.ok || response.status === 401) && localStorage.getItem(signedOutKey) === pending) {
    localStorage.setItem(signedOutKey, `revoked:${pending}`);
  }
}

export async function startBrowserSignIn(base) {
  let response;
  try {
    response = await fetch(`${base}/app/auth/google/start`, {
      method: 'POST', headers: { 'X-ASEC-Web': '1' },
    });
  } catch {
    throw new ApiError('network');
  }
  if (!response.ok) throw new ApiError('server', response.status);
  const { authorize_url: url } = await response.json();
  const target = new URL(url);
  if (target.origin !== 'https://accounts.google.com') throw new ApiError('unexpected_body');
  sessionStorage.setItem(signInStartedKey, '1');
  location.assign(target.href);
}
