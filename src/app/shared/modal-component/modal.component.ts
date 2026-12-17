import { ChangeDetectionStrategy, Component, HostListener, input, output } from '@angular/core';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-modal',
  template: `
    <div class="modal__veil" (click)="closed.emit()"></div>
    <div class="modal__content" [style.padding-top.px]="top()">
      <section class="modal__dialog" role="dialog" aria-modal="true" [attr.aria-label]="label()">
        <ng-content />
      </section>
    </div>
  `,
  styleUrl: './modal.component.scss',
})
export class ModalComponent {
  readonly label = input.required<string>();
  /** Top offset in px; the dialog aligns its top edge to this position. */
  readonly top = input<number>(20);
  readonly closed = output<void>();

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    this.closed.emit();
  }
}
