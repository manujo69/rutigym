import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, signal } from '@angular/core';

import { I18nService } from '../core/i18n.service';

/** Floating button that returns to the top and only shows once the page scrolls. */
@Component({
  selector: 'app-scroll-top-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="scroll-top"
      [class.scroll-top--visible]="visible()"
      [attr.tabindex]="visible() ? null : -1"
      [attr.aria-hidden]="visible() ? null : 'true'"
      [attr.aria-label]="i18n.t('Volver arriba')"
      [style.bottom]="bottomStyle()"
      (click)="scrollToTop()"
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"
        stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M6 15l6-6 6 6" />
      </svg>
    </button>
  `,
  styleUrl: './scroll-top-button.component.scss',
})
export class ScrollTopButtonComponent implements OnInit, OnDestroy {
  protected readonly i18n = inject(I18nService);
  protected readonly visible = signal(false);
  /** Distance from the bottom when fixed action buttons are present. */
  private readonly bottomOffset = signal<number | null>(null);
  private readonly onScroll = (): void => this.update();

  ngOnInit(): void {
    if (typeof window === 'undefined') {
      return;
    }
    this.update();
    window.addEventListener('scroll', this.onScroll, { passive: true });
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('scroll', this.onScroll);
    }
  }

  protected bottomStyle(): string | null {
    const offset = this.bottomOffset();
    return offset === null ? null : `${offset}px`;
  }

  protected scrollToTop(): void {
    if (typeof window === 'undefined') {
      return;
    }
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  }

  private update(): void {
    const y = window.scrollY;
    this.visible.set(y > 0);
    const firstAction = document.querySelector<HTMLElement>('.sticky-actions button, .sticky-actions a');
    if (!firstAction) {
      this.bottomOffset.set(null);
      return;
    }
    const top = firstAction.getBoundingClientRect().top;
    // 12px above the topmost action button; the measurement already includes any safe area.
    this.bottomOffset.set(Math.round(window.innerHeight - top) + 12);
  }
}
