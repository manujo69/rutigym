import { ComponentFixture, TestBed } from '@angular/core/testing';
import { computed, signal } from '@angular/core';
import type { Session } from '@supabase/supabase-js';

import { AuthService } from '../../../core/auth/auth.service';
import { I18nService } from '../../../core/i18n.service';
import { SyncService } from '../../../core/sync/sync.service';
import { CloudAccountComponent } from './cloud-account.component';

class FakeSyncService {
  readonly syncing = signal(false);
  readonly pending = signal(0);
  readonly lastSyncAt = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  syncNow = jasmine.createSpy('syncNow').and.resolveTo();
  resetDevice = jasmine.createSpy('resetDevice').and.resolveTo();
}

class FakeAuthService {
  readonly session = signal<Session | null>(null);
  readonly email = computed(() => this.session()?.user.email ?? null);
  readonly signedIn = computed(() => this.session() !== null);
  init = jasmine.createSpy('init').and.resolveTo();
  sendCode = jasmine.createSpy('sendCode').and.resolveTo({ ok: true });
  verifyCode = jasmine.createSpy('verifyCode').and.resolveTo({ ok: true });
  signOut = jasmine.createSpy('signOut').and.callFake(async () => {
    this.session.set(null);
  });
}

describe('CloudAccountComponent', () => {
  let fixture: ComponentFixture<CloudAccountComponent>;
  let auth: FakeAuthService;
  let sync: FakeSyncService;
  let element: HTMLElement;

  beforeEach(async () => {
    auth = new FakeAuthService();
    sync = new FakeSyncService();
    await TestBed.configureTestingModule({
      imports: [CloudAccountComponent],
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: SyncService, useValue: sync },
        { provide: I18nService, useValue: { t: (key: string) => key, locale: () => 'es' } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(CloudAccountComponent);
    fixture.detectChanges();
    element = fixture.nativeElement as HTMLElement;
  });

  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  }

  function write(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  it('requests a one-time code and moves to the code step', async () => {
    const email = element.querySelector('input[type="email"]') as HTMLInputElement;
    write(email, ' ana@example.com ');

    const form = element.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    await settle();

    expect(auth.sendCode).toHaveBeenCalledWith('ana@example.com');
    expect(element.querySelector('.cloud__code')).not.toBeNull();
    expect(element.textContent).toContain('Te enviamos el código a {email}.');
    const resend = element.querySelector('.btn--dash') as HTMLButtonElement;
    expect(resend.disabled).toBeTrue();
  });

  it('shows the mapped error when sending fails', async () => {
    auth.sendCode.and.resolveTo({ ok: false, code: 'invalid_email' });
    const email = element.querySelector('input[type="email"]') as HTMLInputElement;
    write(email, 'nope');
    (element.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await settle();

    expect(element.textContent).toContain('El email no es válido.');
    expect(element.querySelector('.cloud__code')).toBeNull();
  });

  it('asks for confirmation before resetting the app', async () => {
    auth.verifyCode.and.callFake(async () => {
      auth.session.set({ user: { email: 'ana@example.com' } } as unknown as Session);
      return { ok: true };
    });
    const email = element.querySelector('input[type="email"]') as HTMLInputElement;
    write(email, 'ana@example.com');
    (element.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await settle();
    const code = element.querySelector('.cloud__code') as HTMLInputElement;
    write(code, '123456');
    (element.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await settle();

    sync.resetDevice.and.callFake(async () => {
      auth.session.set(null);
    });
    const resetButton = element.querySelector('.btn--dash') as HTMLButtonElement;
    resetButton.click();
    fixture.detectChanges();
    expect(element.querySelector('.cloud__reset-confirm')).not.toBeNull();
    expect(sync.resetDevice).not.toHaveBeenCalled();

    (element.querySelector('.cloud__reset-confirm .btn--danger') as HTMLButtonElement).click();
    await settle();

    expect(sync.resetDevice).toHaveBeenCalled();
    expect(element.querySelector('input[type="email"]')).not.toBeNull();
    expect(element.textContent).toContain('App restablecida. Iniciá sesión para recuperar tus datos.');
  });

  it('verifies the code, shows the signed-in state and signs out', async () => {
    auth.verifyCode.and.callFake(async () => {
      auth.session.set({ user: { email: 'ana@example.com' } } as unknown as Session);
      return { ok: true };
    });
    const email = element.querySelector('input[type="email"]') as HTMLInputElement;
    write(email, 'ana@example.com');
    (element.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await settle();

    const code = element.querySelector('.cloud__code') as HTMLInputElement;
    write(code, '123456');
    (element.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await settle();

    expect(auth.verifyCode).toHaveBeenCalledWith('ana@example.com', '123456');
    expect(element.textContent).toContain('Sesión iniciada como {email}');
    expect(element.textContent).toContain('Sin sincronizar todavía.');

    sync.pending.set(2);
    fixture.detectChanges();
    expect(element.textContent).toContain('{n} cambios pendientes');
    await (element.querySelector('.cloud__sync-actions .btn--primary') as HTMLButtonElement).click();
    expect(sync.syncNow).toHaveBeenCalled();

    (element.querySelector('.cloud__sync-actions .btn--outline') as HTMLButtonElement).click();
    await settle();

    expect(auth.signOut).toHaveBeenCalled();
    expect(element.querySelector('input[type="email"]')).not.toBeNull();
  });
});
