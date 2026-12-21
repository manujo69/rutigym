import { Injectable, computed, signal } from '@angular/core';
import type { Session } from '@supabase/supabase-js';

import { SupabaseClientService } from './supabase-client.service';

export type AuthErrorCode =
  | 'invalid_email'
  | 'invalid_code'
  | 'expired_code'
  | 'rate_limited'
  | 'network'
  | 'unavailable'
  | 'unknown';

export type AuthOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly code: AuthErrorCode };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CODE_PATTERN = /^\d{6}$/;

interface AuthErrorLike {
  readonly code?: string;
  readonly status?: number;
  readonly message?: string;
}

function mapAuthError(error: AuthErrorLike): AuthErrorCode {
  const code = (error.code ?? '').toLowerCase();
  const message = (error.message ?? '').toLowerCase();
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || error.status === 429) {
    return 'rate_limited';
  }
  if (code === 'otp_expired' || message.includes('expired')) {
    return 'expired_code';
  }
  if (code === 'otp_disabled' || message.includes('signups not allowed')) {
    return 'unavailable';
  }
  if (code === 'email_address_invalid' || code === 'validation_failed' || message.includes('invalid email')) {
    return 'invalid_email';
  }
  if (
    code === 'invalid_credentials' ||
    code === 'verify_otp' ||
    message.includes('invalid') ||
    message.includes('token')
  ) {
    return 'invalid_code';
  }
  if (error.status === 0 || message.includes('fetch') || message.includes('network')) {
    return 'network';
  }
  return 'unknown';
}

/**
 * Optional email account with a one-time code. The app stays fully usable without a session;
 * the code is requested again on every new device (it is the activation step).
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private initPromise: Promise<void> | null = null;

  readonly session = signal<Session | null>(null);
  readonly email = computed(() => this.session()?.user.email ?? null);
  readonly signedIn = computed(() => this.session() !== null);

  constructor(private readonly supabase: SupabaseClientService) {}

  /** Restores a persisted session and keeps the signal in sync with Supabase Auth. */
  init(): Promise<void> {
    this.initPromise ??= this.restore();
    return this.initPromise;
  }

  async sendCode(rawEmail: string): Promise<AuthOutcome> {
    const email = rawEmail.trim();
    if (!EMAIL_PATTERN.test(email)) {
      return { ok: false, code: 'invalid_email' };
    }
    try {
      const { error } = await this.supabase.client.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: true },
      });
      return error ? { ok: false, code: mapAuthError(error) } : { ok: true };
    } catch {
      return { ok: false, code: 'network' };
    }
  }

  async verifyCode(rawEmail: string, rawToken: string): Promise<AuthOutcome> {
    const email = rawEmail.trim();
    const token = rawToken.replace(/\s+/g, '');
    if (!EMAIL_PATTERN.test(email)) {
      return { ok: false, code: 'invalid_email' };
    }
    if (!CODE_PATTERN.test(token)) {
      return { ok: false, code: 'invalid_code' };
    }
    try {
      const { data, error } = await this.supabase.client.auth.verifyOtp({
        email,
        token,
        type: 'email',
      });
      if (error) {
        return { ok: false, code: mapAuthError(error) };
      }
      if (!data.session) {
        return { ok: false, code: 'unknown' };
      }
      this.session.set(data.session);
      return { ok: true };
    } catch {
      return { ok: false, code: 'network' };
    }
  }

  async signOut(): Promise<void> {
    try {
      const { error } = await this.supabase.client.auth.signOut();
      if (error) {
        await this.supabase.client.auth.signOut({ scope: 'local' });
      }
    } catch {
      // Offline: still drop the local session below.
    } finally {
      this.session.set(null);
    }
  }

  private async restore(): Promise<void> {
    try {
      const { data } = await this.supabase.client.auth.getSession();
      this.session.set(data.session ?? null);
      this.supabase.client.auth.onAuthStateChange((_event, session) => {
        this.session.set(session);
      });
    } catch {
      this.session.set(null);
    }
  }
}
