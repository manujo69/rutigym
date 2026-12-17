import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';

import { I18nService } from '../../../core/i18n.service';
import { ImageModel } from '../../../core/models';
import { RoutineStore } from '../../../core/routine-store';

interface ModelOption {
  readonly id: ImageModel;
  readonly label: string;
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-image-model-selector',
  templateUrl: './image-model-selector.component.html',
  styles: [':host { display: block; }'],
})
export class ImageModelSelectorComponent {
  protected readonly store = inject(RoutineStore);
  protected readonly i18n = inject(I18nService);
  protected readonly models: readonly ModelOption[] = [
    { id: 'man', label: 'Masculino' },
    { id: 'woman', label: 'Femenino' },
  ];
  readonly picked = output<ImageModel>();

  protected pick(model: ImageModel): void {
    this.store.setImageModel(model);
    this.picked.emit(model);
  }
}
