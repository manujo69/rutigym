import { Injectable, inject, signal } from '@angular/core';
import { Capacitor, PluginListenerHandle, registerPlugin } from '@capacitor/core';

import { RoutineStore } from './routine-store';
import { toIsoDate } from './models';

interface StepCounterPlugin {
  getToday(): Promise<{ available: boolean; steps: number }>;
  addListener(
    eventName: 'steps',
    listener: (data: { steps: number }) => void,
  ): Promise<PluginListenerHandle>;
}

const StepCounter = registerPlugin<StepCounterPlugin>('StepCounter');

/** Como mucho se escribe en SQLite cada 20 s; el número en pantalla sigue en vivo. */
const SAVE_INTERVAL_MS = 20_000;

/**
 * Pasos del día según el sensor del teléfono. En el navegador no hay sensor:
 * `steps()` se queda en null y la pantalla no muestra el contador.
 *
 * Cada lectura se guarda en el histórico del día, aunque no se entrene, para
 * que Progreso pueda pintar la semana entera.
 */
@Injectable({ providedIn: 'root' })
export class StepCounterService {
  private readonly store = inject(RoutineStore);
  private readonly stepsState = signal<number | null>(null);
  private readonly deniedState = signal(false);
  private listener: PluginListenerHandle | null = null;
  private lastSavedAt = 0;

  readonly steps = this.stepsState.asReadonly();
  readonly denied = this.deniedState.asReadonly();

  get supported(): boolean {
    return Capacitor.isNativePlatform();
  }

  async start(): Promise<void> {
    if (!this.supported || this.listener) {
      return;
    }

    // Lo último guardado se ve al instante; el sensor manda en cuanto llega.
    const stored = this.store.stepsOn(toIsoDate(new Date()));
    if (stored !== null) {
      this.stepsState.set(stored);
    }

    try {
      const { available, steps } = await StepCounter.getToday();
      if (!available) {
        this.deniedState.set(true);
        return;
      }
      // -1 significa que el sensor aún no ha dado la primera lectura.
      if (steps >= 0) {
        this.record(steps);
      }

      this.listener = await StepCounter.addListener('steps', (data) => {
        if (data.steps >= 0) {
          this.record(data.steps);
        }
      });

      // La primera lectura del sensor puede llegar antes de este listener;
      // se pide otra vez para no quedarse sin número hasta el siguiente paso.
      const current = await StepCounter.getToday();
      if (current.available && current.steps >= 0) {
        this.record(current.steps);
      }
    } catch {
      this.deniedState.set(true);
    }
  }

  async stop(): Promise<void> {
    const steps = this.stepsState();
    if (steps !== null) {
      this.store.saveTodaySteps(steps);
    }
    await this.listener?.remove();
    this.listener = null;
  }

  private record(steps: number): void {
    this.stepsState.set(steps);
    const now = Date.now();
    if (now - this.lastSavedAt < SAVE_INTERVAL_MS) {
      return;
    }
    this.lastSavedAt = now;
    this.store.saveTodaySteps(steps);
  }
}
