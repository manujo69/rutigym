import { Directive, ElementRef, OnDestroy, OnInit, inject } from '@angular/core';

/** Distance scrolled until the header reaches its compact form. */
const COLLAPSE_DISTANCE = 64;

/**
 * Makes a page header stick to the top and exposes its collapse progress as
 * `--header-progress` (0 at the top, 1 once fully compact). Shared styles in
 * `styles.scss` use that value to scale the header down with a transform.
 */
@Directive({
  selector: '[appStickyHeader]',
})
export class StickyHeaderDirective implements OnInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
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

  private update(): void {
    const element = this.host.nativeElement;
    const raw = typeof window === 'undefined' ? 0 : window.scrollY;
    const progress = Math.min(1, Math.max(0, raw / COLLAPSE_DISTANCE));
    element.style.setProperty('--header-progress', progress.toFixed(3));
    element.classList.toggle('is-compact', progress >= 0.98);
  }
}
