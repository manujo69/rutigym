import type { Session } from '@supabase/supabase-js';

import { AuthService } from './auth.service';
import { SupabaseClientService } from './supabase-client.service';

interface FakeResponse {
  data?: unknown;
  error?: { code?: string; status?: number; message?: string } | null;
}

class FakeAuth {
  getSession = jasmine.createSpy('getSession').and.resolveTo({ data: { session: null }, error: null });
  onAuthStateChange = jasmine
    .createSpy('onAuthStateChange')
    .and.returnValue({ data: { subscription: { unsubscribe: () => undefined } } });
  signInWithOtp = jasmine
    .createSpy('signInWithOtp')
    .and.resolveTo({ data: { user: null, session: null }, error: null } as FakeResponse);
  verifyOtp = jasmine
    .createSpy('verifyOtp')
    .and.resolveTo({ data: { user: null, session: null }, error: null } as FakeResponse);
  signOut = jasmine.createSpy('signOut').and.resolveTo({ error: null } as FakeResponse);
}

function sessionFor(email: string): Session {
  return { user: { email } } as unknown as Session;
}

function serviceWith(auth: FakeAuth): AuthService {
  return new AuthService({ client: { auth } } as unknown as SupabaseClientService);
}

describe('AuthService', () => {
  let auth: FakeAuth;

  beforeEach(() => {
    auth = new FakeAuth();
  });

  it('restores the persisted session and follows auth state changes', async () => {
    const session = sessionFor('ana@example.com');
    auth.getSession.and.resolveTo({ data: { session }, error: null });
    let listener: ((event: string, value: Session | null) => void) | undefined;
    auth.onAuthStateChange.and.callFake((callback: (event: string, value: Session | null) => void) => {
      listener = callback;
      return { data: { subscription: { unsubscribe: () => undefined } } };
    });
    const service = serviceWith(auth);

    await service.init();

    expect(service.signedIn()).toBeTrue();
    expect(service.email()).toBe('ana@example.com');
    listener?.('SIGNED_OUT', null);
    expect(service.signedIn()).toBeFalse();
    expect(service.email()).toBeNull();
  });

  it('validates the email before asking for a code', async () => {
    const service = serviceWith(auth);

    const result = await service.sendCode('  no-es-un-email ');

    expect(result).toEqual({ ok: false, code: 'invalid_email' });
    expect(auth.signInWithOtp).not.toHaveBeenCalled();
  });

  it('sends the one-time code to the trimmed email', async () => {
    const service = serviceWith(auth);

    const result = await service.sendCode('  ana@example.com ');

    expect(result).toEqual({ ok: true });
    expect(auth.signInWithOtp).toHaveBeenCalledWith({
      email: 'ana@example.com',
      options: { shouldCreateUser: true },
    });
  });

  it('maps rate limits and network failures', async () => {
    const service = serviceWith(auth);
    auth.signInWithOtp.and.resolveTo({
      data: {},
      error: { code: 'over_email_send_rate_limit', status: 429, message: 'rate limit' },
    });
    expect(await service.sendCode('ana@example.com')).toEqual({ ok: false, code: 'rate_limited' });

    auth.signInWithOtp.and.rejectWith(new Error('Failed to fetch'));
    expect(await service.sendCode('ana@example.com')).toEqual({ ok: false, code: 'network' });
  });

  it('validates the code shape and verifies the email OTP', async () => {
    const session = sessionFor('ana@example.com');
    auth.verifyOtp.and.resolveTo({ data: { user: session.user, session }, error: null } as FakeResponse);
    const service = serviceWith(auth);

    expect(await service.verifyCode('ana@example.com', '12ab')).toEqual({
      ok: false,
      code: 'invalid_code',
    });
    expect(auth.verifyOtp).not.toHaveBeenCalled();

    expect(await service.verifyCode('ana@example.com', ' 123 456 ')).toEqual({ ok: true });
    expect(auth.verifyOtp).toHaveBeenCalledWith({
      email: 'ana@example.com',
      token: '123456',
      type: 'email',
    });
    expect(service.signedIn()).toBeTrue();
    expect(service.email()).toBe('ana@example.com');
  });

  it('reports expired or wrong codes', async () => {
    const service = serviceWith(auth);
    auth.verifyOtp.and.resolveTo({
      data: {},
      error: { code: 'otp_expired', status: 403, message: 'Token has expired or is invalid' },
    });
    expect(await service.verifyCode('ana@example.com', '123456')).toEqual({
      ok: false,
      code: 'expired_code',
    });

    auth.verifyOtp.and.resolveTo({
      data: {},
      error: { code: 'invalid_credentials', status: 400, message: 'Invalid token' },
    });
    expect(await service.verifyCode('ana@example.com', '123456')).toEqual({
      ok: false,
      code: 'invalid_code',
    });
  });

  it('signs out and falls back to a local sign out when offline', async () => {
    const session = sessionFor('ana@example.com');
    auth.getSession.and.resolveTo({ data: { session }, error: null });
    const service = serviceWith(auth);
    await service.init();
    auth.signOut.and.resolveTo({ error: { message: 'offline' } });

    await service.signOut();

    expect(service.signedIn()).toBeFalse();
    expect(auth.signOut).toHaveBeenCalledWith();
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
});
