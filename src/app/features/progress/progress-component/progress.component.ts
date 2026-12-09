import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import {
  DAY_LABELS,
  WeekDay,
  WorkoutSession,
  dayKeyFromJsDay,
  parseIsoDate,
  startOfWeek,
  toIsoDate,
} from '../../../core/models';
import { RoutineStore } from '../../../core/routine-store';
import { SessionDetailComponent } from '../session-detail-component/session-detail.component';
import { WeekCalendarComponent } from '../week-calendar-component/week-calendar.component';

type StepTone = 'record' | 'best' | null;

interface WeekStepDay extends WeekDay {
  readonly steps: number | null;
  readonly tone: StepTone;
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-progress',
  imports: [RouterLink, SessionDetailComponent, WeekCalendarComponent],
  templateUrl: './progress.component.html',
  styleUrl: './progress.component.scss',
})
export class ProgressComponent implements OnDestroy {
  private readonly store = inject(RoutineStore);

  protected readonly labels = DAY_LABELS;
  /** Objetivo diario de pasos; la barra se llena al alcanzarlo. */
  protected readonly stepsGoal = 10_000;
  /** Semana mostrada; cambia con el calendario. */
  private readonly reference = signal(new Date());
  protected readonly week = computed<WeekDay[]>(() => this.store.weekOverview(this.reference()));
  protected readonly hasDemo = computed(() => this.store.sessions().some((session) => session.demo));
  protected readonly weekRange = computed(() => {
    const days = this.week();
    return `${this.shortDate(days[0].date)} – ${this.shortDate(days[days.length - 1].date)}`;
  });

  /**
   * Pasos de cada día de la semana mostrada, haya entrenado o no. El día con
   * más pasos se marca; si además es el mejor del mes, el tono es naranja.
   */
  protected readonly weekSteps = computed<WeekStepDay[]>(() => {
    const days = this.week().map((day) => ({ ...day, steps: this.store.stepsOn(day.date) }));
    const max = days.reduce((top, day) => Math.max(top, day.steps ?? 0), 0);

    return days.map((day) => {
      const isBest = day.steps !== null && day.steps > 0 && day.steps === max;
      return {
        ...day,
        tone: isBest ? (this.isMonthlyRecord(day.date, day.steps as number) ? 'record' : 'best') : null,
      };
    });
  });

  /** Sesiones guardadas dentro de la semana que muestra la tira. */
  private readonly weekSessions = computed<WorkoutSession[]>(() => {
    const dates = new Set(this.week().map((day) => day.date));
    // `sessions()` ya viene ordenado por fecha y día; no hace falta reordenar.
    return this.store.sessions().filter((session) => dates.has(session.date));
  });

  /** Día elegido en la tira; sin elección, el último con sesión. */
  private readonly selectedDate = signal<string | null>(null);
  /** Fecha mostrada en el detalle: la elegida o la última con sesión. */
  protected readonly detailDay = computed<string | null>(() => {
    const sessions = this.weekSessions();
    if (sessions.length === 0) {
      return null;
    }
    const chosen = this.selectedDate();
    if (chosen && sessions.some((session) => session.date === chosen)) {
      return chosen;
    }
    return sessions[0].date;
  });
  /** Todas las rutinas terminadas ese día, ordenadas por día de la semana. */
  protected readonly detailSessions = computed<WorkoutSession[]>(() => {
    const day = this.detailDay();
    return day ? this.weekSessions().filter((session) => session.date === day) : [];
  });
  /** Título con el día de la fecha en que se registró: "JUEVES, 19 NOV". */
  protected readonly detailTitle = computed(() => {
    const day = this.detailDay();
    return day ? this.dateTitle(day) : '';
  });
  /**
   * Etiqueta de la rutina. Se omite cuando coincide con el día de la fecha,
   * salvo que ese día haya varias rutinas: ahí hace falta para distinguirlas.
   */
  protected routineLabel(session: WorkoutSession, always = false): string {
    const weekday = dayKeyFromJsDay(parseIsoDate(session.date).getDay());
    if (!always && weekday === session.day) {
      return '';
    }
    const custom = this.store.customRoutineName(session.day);
    if (custom) {
      return custom;
    }
    const label = this.labels[session.day].long;
    return `Rutina del ${label.charAt(0) + label.slice(1).toLowerCase()}`;
  }

  protected readonly calendarOpen = signal(false);
  /** Leyenda del día destacado: verde (mejor de la semana) o naranja (récord del mes). */
  protected readonly stepLegend = signal<StepTone>(null);
  private legendTimer: ReturnType<typeof setTimeout> | null = null;
  /** Primer día con entrenamiento: todo lo anterior queda deshabilitado en el calendario. */
  protected readonly firstLogged = computed(() => {
    const dates = this.store.sessions().map((session) => session.date).sort();
    return dates[0] ?? null;
  });
  protected readonly loggedDates = computed(() =>
    this.store.sessions().map((session) => session.date),
  );
  protected readonly isCurrentWeek = computed(
    () =>
      toIsoDate(startOfWeek(this.reference())) === toIsoDate(startOfWeek(new Date())),
  );
  protected readonly selectedIso = computed(
    () => this.detailDay() ?? toIsoDate(this.reference()),
  );

  constructor() {
    this.store.ensureDemoHistory();
  }

  /** Altura de la barra: proporcional a la meta, con un mínimo visible. */
  protected stepBar(steps: number | null): number {
    if (steps === null || steps <= 0) {
      return 0;
    }
    return Math.max(4, Math.min(100, (steps / this.stepsGoal) * 100));
  }

  protected formatSteps(value: number | null): string {
    return value === null ? '—' : new Intl.NumberFormat('es-ES').format(value);
  }

  /** ¿Ese día es el mejor del mes, contando todos los días guardados? */
  private isMonthlyRecord(date: string, steps: number): boolean {
    const parsed = parseIsoDate(date);
    const year = parsed.getFullYear();
    const month = parsed.getMonth();
    const lastDay = new Date(year, month + 1, 0).getDate();

    for (let day = 1; day <= lastDay; day += 1) {
      const iso = toIsoDate(new Date(year, month, day));
      if (iso === date) {
        continue;
      }
      const other = this.store.stepsOn(iso);
      if (other !== null && other >= steps) {
        return false;
      }
    }
    return true;
  }

  protected pickWeek(iso: string): void {
    this.reference.set(parseIsoDate(iso));
    const hasSession = this.store.sessions().some((session) => session.date === iso);
    this.selectedDate.set(hasSession ? iso : null);
    this.calendarOpen.set(false);
    this.clearLegend();
  }

  protected goToday(): void {
    this.reference.set(new Date());
    this.selectedDate.set(null);
    this.clearLegend();
  }

  /**
   * Muestra la leyenda del color pulsado durante 3 s. Mientras siga visible,
   * una pulsación nueva no hace nada y no se propaga.
   */
  protected showStepLegend(tone: StepTone, event: Event): void {
    event.stopPropagation();
    if (!tone || this.stepLegend() !== null) {
      return;
    }
    this.stepLegend.set(tone);
    this.legendTimer = setTimeout(() => this.clearLegend(), 3000);
  }

  ngOnDestroy(): void {
    this.stopLegendTimer();
  }

  private clearLegend(): void {
    this.stopLegendTimer();
    this.stepLegend.set(null);
  }

  private stopLegendTimer(): void {
    if (this.legendTimer !== null) {
      clearTimeout(this.legendTimer);
      this.legendTimer = null;
    }
  }

  protected isSelected(day: WeekDay): boolean {
    return this.detailDay() === day.date;
  }

  protected select(day: WeekDay): void {
    if (day.state === 'done') {
      this.selectedDate.set(day.date);
    }
  }

  protected clearDemo(): void {
    this.store.clearDemoSessions();
    this.selectedDate.set(null);
  }

  private dateTitle(iso: string): string {
    const date = parseIsoDate(iso);
    const weekday = new Intl.DateTimeFormat('es-ES', { weekday: 'long' })
      .format(date)
      .toUpperCase();
    const month = new Intl.DateTimeFormat('es-ES', { month: 'short' })
      .format(date)
      .replace('.', '')
      .toUpperCase();
    return `${weekday}, ${date.getDate()} ${month}`;
  }

  private shortDate(iso: string): string {
    const formatted = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' }).format(
      parseIsoDate(iso),
    );
    return formatted.replace('.', '').toUpperCase();
  }

}
