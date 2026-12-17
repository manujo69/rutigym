import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { I18nService } from '../../../core/i18n.service';
import { RoutineStore } from '../../../core/routine-store';
import { ImageModelSelectorComponent } from '../../config/image-model-selector-component/image-model-selector.component';
import { LanguageSelectorComponent } from '../../config/language-selector-component/language-selector.component';
import { ModalComponent } from '../../../shared/modal-component/modal.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-home',
  imports: [RouterLink, ModalComponent, ImageModelSelectorComponent, LanguageSelectorComponent],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class HomeComponent {
  protected readonly store = inject(RoutineStore);
  protected readonly i18n = inject(I18nService);
  protected readonly imageModelOpen = signal(false);
  protected readonly languageOpen = signal(false);
  protected readonly modalTop = signal(20);
  private readonly hero = viewChild<ElementRef<HTMLElement>>('hero');
  protected readonly languageLabel = computed(
    () => this.i18n.languages.find((item) => item.id === this.store.language())?.label ?? '',
  );

  protected openImageModel(): void {
    this.modalTop.set(this.heroTop());
    this.imageModelOpen.set(true);
  }

  protected openLanguage(): void {
    this.modalTop.set(this.heroTop());
    this.languageOpen.set(true);
  }

  private heroTop(): number {
    const element = this.hero()?.nativeElement;
    return element ? Math.max(20, Math.round(element.getBoundingClientRect().top)) : 20;
  }
}
