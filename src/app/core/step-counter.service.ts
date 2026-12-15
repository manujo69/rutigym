import { Injectable, inject, signal } from '@angular/core';
import { Capacitor, PluginListenerHandle, registerPlugin } from '@capacitor/core';

import { toIsoDate } from './models';
import { RoutineStore } from './routine-store';

type StepSource = 'health' | 'sensor' | 'none';

interface StepCounterPlugin {
  getToday(): Promise<{ available: boolean; steps: number; source?: StepSource }>;
  history(options: {
    days: number;
  }): Promise<{ source?: StepSource | ''; steps: Record<string, number> }>;
  addListener(
    eventName: 'steps',
    listener: (data: { steps: number }) => void,
  ): Promise<PluginListenerHandle>;
}

const StepCounter = registerPlugin<StepCounterPlugin>('StepCounter');

/** Como mucho se escribe en SQLite cada 20 s; el número en pantalla sigue en vivo. */
const SAVE_INTERVAL_MS = 20_000;
/** Con Health Connect no hay eventos: se consulta el agregado de hoy cada medio minuto. */
const HEALTH_POLL_MS = 30_000;
const HISTORY_DAYS = 365;

/**
 * Pasos del día. La fuente la decide el plugin nativo: Health Connect si está
 * disponible, hay permiso y tiene datos; si no, el sensor con un servicio en
 * primer plano. En el navegador no hay ninguna de las dos: `steps()` queda en
 * null y la pantalla no muestra el contador.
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
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private lastSavedAt = 0;
  private started = false;
  private source: StepSource | null = null;
  private knownDay = toIsoDate(new Date());

  readonly steps = this.stepsState.asReadonly();
  readonly denied = this.deniedState.asReadonly();

  get supported(): boolean {
    return Capacitor.isNativePlatform();
  }

  async start(): Promise<void> {
    if (!this.supported || this.started) {
      return;
    }
    this.started = true;

    // Lo último guardado se ve al instante; la fuente manda en cuanto llega.
    const stored = this.store.stepsOn(toIsoDate(new Date()));
    if (stored !== null) {
      this.stepsState.set(stored);
    }

    try {
      const first = await StepCounter.getToday();
      if (!first.available) {
        this.deniedState.set(true);
        return;
      }
      this.source = first.source ?? null;
      if (first.steps >= 0) {
        this.record(first.steps);
      }

      if (first.source === 'health') {
        this.startHealthMode();
        return;
      }

      this.listener = await StepCounter.addListener('steps', (data) => {
        if (data.steps < 0) {
          return;
        }
        const today = toIsoDate(new Date());
        if (today !== this.knownDay) {
          this.knownDay = today;
          // El servicio acaba de cerrar el día anterior: se vuelca en SQLite.
          void this.importHistory();
        }
        this.record(data.steps);
      });

      // La primera lectura del sensor puede llegar antes de este listener;
      // se pide otra vez para no quedarse sin número hasta el siguiente paso.
      const current = await StepCounter.getToday();
      if (current.available && current.steps >= 0) {
        this.record(current.steps);
      }
      if (current.source === 'health') {
        this.source = 'health';
        await this.listener?.remove();
        this.listener = null;
        this.startHealthMode();
      } else {
        void this.importHistory();
      }
    } catch {
      this.deniedState.set(true);
    }
  }

  async stop(): Promise<void> {
    this.started = false;
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    const steps = this.stepsState();
    if (steps !== null) {
      this.store.saveTodaySteps(steps);
    }
    await this.listener?.remove();
    this.listener = null;
  }

  /**
   * Si la fuente es Health Connect, vuelve a aplicar su histórico. Se llama tras
   * importar un JSON para que los pasos del sistema manden sobre los del fichero.
   */
  async resyncHistory(): Promise<void> {
    if (this.source === 'health') {
      await this.importHistory();
    }
  }

  private startHealthMode(): void {
    if (this.pollTimer === null) {
      this.pollTimer = setInterval(() => {
        void this.refreshFromHealth();
      }, HEALTH_POLL_MS);
    }
    void this.importHistory();
  }

  private async refreshFromHealth(): Promise<void> {
    try {
      const current = await StepCounter.getToday();
      if (current.available && current.source === 'health' && current.steps >= 0) {
        this.record(current.steps);
      }
    } catch {
      // Un fallo puntual de Health Connect no para el contador.
    }
  }

  private async importHistory(): Promise<void> {
    try {
      const history = await StepCounter.history({ days: HISTORY_DAYS });
      if (history.source === 'health') {
        this.store.mergeStepsFromSystem(history.steps);
      } else if (history.source === 'sensor') {
        this.store.mergeStepsFromSensor(history.steps);
      }
    } catch {
      // El histórico es opcional; el contador de hoy sigue funcionando.
    }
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
