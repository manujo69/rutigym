import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

import { DAY_LABELS } from '../../../core/models';
import { RoutineStore } from '../../../core/routine-store';
import { StepCounterService } from '../../../core/step-counter.service';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-config',
  imports: [RouterLink],
  templateUrl: './config.component.html',
  styleUrl: './config.component.scss',
})
export class ConfigComponent {
  protected readonly store = inject(RoutineStore);
  private readonly stepsCounter = inject(StepCounterService);
  protected readonly labels = DAY_LABELS;
  protected readonly confirmingDelete = signal(false);
  protected readonly selections = computed(() => this.store.daySelections());

  protected readonly message = signal<{ kind: 'ok' | 'error'; text: string } | null>(null);

  protected clearPlan(): void {
    this.store.clearPlan();
    this.confirmingDelete.set(false);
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
        await Share.share({ title: fileName, url: uri, dialogTitle: 'Guardar mi-plan.json' });
        this.message.set({ kind: 'ok', text: 'Archivo listo: elige dónde guardarlo.' });
      } catch {
        this.message.set({ kind: 'error', text: 'No se pudo generar el archivo.' });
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
    this.message.set({ kind: 'ok', text: 'Descargado mi-plan.json.' });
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
      this.message.set({ kind: 'error', text: result.error });
      return;
    }
    // Si Health Connect es la fuente, sus pasos mandan sobre los del JSON.
    await this.stepsCounter.resyncHistory();

    this.message.set({
      kind: 'ok',
      text: `Plan importado: ${result.days} días y ${result.exercises} ejercicios.`,
    });
  }
}
