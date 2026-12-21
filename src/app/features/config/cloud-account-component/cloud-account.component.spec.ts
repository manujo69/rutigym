import { ComponentFixture, TestBed } from '@angular/core/testing';
import { computed, signal } from '@angular/core';
import type { Session } from '@supabase/supabase-js';

import { AuthService } from '../../../core/auth/auth.service';
import { I18nService } from '../../../core/i18n.service';
import { CloudAccountComponent } from './cloud-account.component';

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
  let element: HTMLElement;

  beforeEach(async () => {
    auth = new FakeAuthService();
    await TestBed.configureTestingModule({
      imports: [CloudAccountComponent],
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: I18nService, useValue: { t: (key: string) => key } },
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

    (element.querySelector('.btn--outline') as HTMLButtonElement).click();
    await settle();

    expect(auth.signOut).toHaveBeenCalled();
    expect(element.querySelector('input[type="email"]')).not.toBeNull();
  });
});
