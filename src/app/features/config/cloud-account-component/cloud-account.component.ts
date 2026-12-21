import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';

import { AuthErrorCode, AuthService } from '../../../core/auth/auth.service';
import { I18nService } from '../../../core/i18n.service';
import { SyncService } from '../../../core/sync/sync.service';
import { ModalComponent } from '../../../shared/modal-component/modal.component';

type Step = 'email' | 'code';
type Busy = 'send' | 'verify' | 'signout' | 'reset' | null;

interface Feedback {
  readonly kind: 'ok' | 'error';
  readonly text: string;
}

const RESEND_COOLDOWN_SECONDS = 30;

/** Optional cloud account: email + one-time code, requested again on every new device. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-cloud-account',
  imports: [ModalComponent],
  templateUrl: './cloud-account.component.html',
  styleUrl: './cloud-account.component.scss',
})
export class CloudAccountComponent {
  protected readonly auth = inject(AuthService);
  protected readonly i18n = inject(I18nService);
  protected readonly sync = inject(SyncService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly step = signal<Step>('email');
  protected readonly email = signal('');
  protected readonly code = signal('');
  protected readonly busy = signal<Busy>(null);
  protected readonly cooldown = signal(0);
  protected readonly feedback = signal<Feedback | null>(null);
  protected readonly confirmingReset = signal(false);
  private cooldownTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    void this.auth.init();
    this.destroyRef.onDestroy(() => this.stopCooldown());
  }

  protected syncStatus(): string {
    const error = this.sync.error();
    if (error === 'offline') {
      return this.i18n.t('Sin conexión. Se sincronizará cuando vuelva.');
    }
    if (error !== null) {
      return this.i18n.t('No se pudo sincronizar. Inténtalo de nuevo.');
    }
    if (this.sync.syncing()) {
      return this.i18n.t('Sincronizando…');
    }
    const pending = this.sync.pending();
    if (pending > 0) {
      return this.i18n.t(pending === 1 ? '{n} cambio pendiente' : '{n} cambios pendientes', {
        n: pending,
      });
    }
    const last = this.sync.lastSyncAt();
    if (last) {
      const date = new Date(last);
      const text = Number.isNaN(date.getTime())
        ? last
        : date.toLocaleString(this.i18n.locale(), { dateStyle: 'short', timeStyle: 'short' });
      return this.i18n.t('Última sincronización: {date}', { date: text });
    }
    return this.i18n.t('Sin sincronizar todavía.');
  }

  protected async syncNow(): Promise<void> {
    await this.sync.syncNow();
  }

  protected onEmailInput(event: Event): void {
    this.email.set((event.target as HTMLInputElement).value);
  }

  protected onCodeInput(event: Event): void {
    this.code.set((event.target as HTMLInputElement).value);
  }

  protected async sendCode(event: Event): Promise<void> {
    event.preventDefault();
    if (this.busy()) {
      return;
    }
    this.busy.set('send');
    this.feedback.set(null);
    const result = await this.auth.sendCode(this.email());
    this.busy.set(null);
    if (!result.ok) {
      this.showError(result.code);
      return;
    }
    this.email.set(this.email().trim());
    this.step.set('code');
    this.code.set('');
    this.feedback.set({
      kind: 'ok',
      text: this.i18n.t('Te enviamos el código a {email}.', { email: this.email() }),
    });
    this.startCooldown();
  }

  protected async resendCode(): Promise<void> {
    if (this.busy() || this.cooldown() > 0) {
      return;
    }
    this.busy.set('send');
    this.feedback.set(null);
    const result = await this.auth.sendCode(this.email());
    this.busy.set(null);
    if (!result.ok) {
      this.showError(result.code);
      return;
    }
    this.feedback.set({
      kind: 'ok',
      text: this.i18n.t('Te enviamos el código a {email}.', { email: this.email() }),
    });
    this.startCooldown();
  }

  protected async verifyCode(event: Event): Promise<void> {
    event.preventDefault();
    if (this.busy()) {
      return;
    }
    this.busy.set('verify');
    this.feedback.set(null);
    const result = await this.auth.verifyCode(this.email(), this.code());
    this.busy.set(null);
    if (!result.ok) {
      this.showError(result.code);
      return;
    }
    this.stopCooldown();
    this.cooldown.set(0);
    this.code.set('');
    this.step.set('email');
    this.feedback.set(null);
  }

  protected changeEmail(): void {
    this.step.set('email');
    this.code.set('');
    this.feedback.set(null);
    this.stopCooldown();
    this.cooldown.set(0);
  }

  protected async signOut(): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set('signout');
    await this.auth.signOut();
    this.busy.set(null);
    this.step.set('email');
    this.code.set('');
    this.email.set('');
    this.feedback.set(null);
    this.stopCooldown();
    this.cooldown.set(0);
  }

  protected async resetApp(): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set('reset');
    await this.sync.resetDevice();
    this.busy.set(null);
    this.confirmingReset.set(false);
    this.step.set('email');
    this.code.set('');
    this.email.set('');
    this.cooldown.set(0);
    this.feedback.set({
      kind: 'ok',
      text: this.i18n.t('App restablecida. Iniciá sesión para recuperar tus datos.'),
    });
  }

  private showError(code: AuthErrorCode): void {
    let key = 'No se pudo completar la operación. Inténtalo de nuevo.';
    switch (code) {
      case 'invalid_email':
        key = 'El email no es válido.';
        break;
      case 'invalid_code':
      case 'expired_code':
        key = 'El código no es válido o expiró. Pide uno nuevo.';
        break;
      case 'rate_limited':
        key = 'Demasiados intentos. Espera unos minutos.';
        break;
      case 'network':
        key = 'Sin conexión. Inténtalo de nuevo.';
        break;
      case 'unavailable':
        key = 'El registro no está disponible en este momento.';
        break;
    }
    this.feedback.set({ kind: 'error', text: this.i18n.t(key) });
  }

  private startCooldown(): void {
    this.stopCooldown();
    this.cooldown.set(RESEND_COOLDOWN_SECONDS);
    this.cooldownTimer = setInterval(() => {
      const next = this.cooldown() - 1;
      this.cooldown.set(Math.max(0, next));
      if (next <= 0) {
        this.stopCooldown();
      }
    }, 1000);
  }

  private stopCooldown(): void {
    if (this.cooldownTimer !== null) {
      clearInterval(this.cooldownTimer);
      this.cooldownTimer = null;
    }
  }
}
