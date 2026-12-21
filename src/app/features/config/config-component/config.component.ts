import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

import { I18nService } from '../../../core/i18n.service';
import { MIN_STEPS_GOAL } from '../../../core/models';
import { RoutineStore } from '../../../core/routine-store';
import { StepCounterService } from '../../../core/step-counter.service';
import { ModalComponent } from '../../../shared/modal-component/modal.component';
import { StickyHeaderDirective } from '../../../shared/sticky-header.directive';
import { CloudAccountComponent } from '../cloud-account-component/cloud-account.component';
import { ImageModelSelectorComponent } from '../image-model-selector-component/image-model-selector.component';
import { LanguageSelectorComponent } from '../language-selector-component/language-selector.component';
import { ThemeSelectorComponent } from '../theme-selector-component/theme-selector.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-config',
  imports: [
    RouterLink,
    CloudAccountComponent,
    ModalComponent,
    ImageModelSelectorComponent,
    LanguageSelectorComponent,
    ThemeSelectorComponent,
    StickyHeaderDirective,
  ],
  templateUrl: './config.component.html',
  styleUrl: './config.component.scss',
})
export class ConfigComponent {
  protected readonly store = inject(RoutineStore);
  private readonly stepsCounter = inject(StepCounterService);
  protected readonly i18n = inject(I18nService);
  protected readonly minStepsGoal = MIN_STEPS_GOAL;
  protected readonly confirmingDelete = signal(false);
  protected readonly selections = computed(() => this.store.daySelections());

  protected readonly message = signal<{ kind: 'ok' | 'error'; text: string } | null>(null);

  protected clearPlan(): void {
    this.store.clearPlan();
    this.confirmingDelete.set(false);
  }

  protected updateStepsGoal(event: Event): void {
    const input = event.target as HTMLInputElement;
    const parsed = Number(input.value);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      input.value = String(this.store.stepsGoal());
      return;
    }
    this.store.setStepsGoal(parsed);
    input.value = String(this.store.stepsGoal());
  }

  /** Guarda la copia como `mi-plan.json`, descargándola o compartiéndola. */
  protected async exportFile(): Promise<void> {
    const json = this.store.exportBackup();
    const fileName = 'mi-plan.json';

    if (Capacitor.isNativePlatform()) {
      try {
        const { uri } = await Filesystem.writeFile({
          path: fileName,
          data: json,
          directory: Directory.Cache,
          encoding: Encoding.UTF8,
        });
        await Share.share({
          title: fileName,
          url: uri,
          dialogTitle: this.i18n.t('Guardar mi-plan.json'),
        });
        this.message.set({ kind: 'ok', text: this.i18n.t('Archivo listo: elige dónde guardarlo.') });
      } catch {
        this.message.set({ kind: 'error', text: this.i18n.t('No se pudo generar el archivo.') });
      }
      return;
    }

    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
    this.message.set({ kind: 'ok', text: this.i18n.t('Descargado mi-plan.json.') });
  }

  /** Importa el archivo elegido en el selector del sistema. */
  protected async importFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }

    this.message.set(null);
    const result = await this.store.importBackup(await file.text());
    if (!result.ok) {
      this.message.set({ kind: 'error', text: this.errorText(result.error) });
      return;
    }
    // Si Health Connect es la fuente, sus pasos mandan sobre los del JSON.
    await this.stepsCounter.resyncHistory();

    this.message.set({
      kind: 'ok',
      text: this.i18n.t('Plan importado: {d} días y {e} ejercicios.', {
        d: result.days,
        e: result.exercises,
      }),
    });
  }

  private errorText(error: string): string {
    const version = /^Versión de copia no soportada: (.+)\.$/.exec(error);
    if (version) {
      return this.i18n.t('Versión de copia no soportada: {version}.', { version: version[1] });
    }
    return this.i18n.t(error);
  }
}
