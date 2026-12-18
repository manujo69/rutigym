import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { exerciseById } from '../../../core/exercise-catalog';
import { parseIsoDate } from '../../../core/models';
import { I18nService } from '../../../core/i18n.service';
import {
  ExerciseHistoryEntry,
  exerciseHistory,
  oneRepMax,
  setVolume,
} from '../../../core/session-stats';
import { RoutineStore } from '../../../core/routine-store';

interface ChartBar {
  readonly x: number;
  readonly path: string;
  readonly badgeX: number;
  readonly badgeY: number;
  readonly badgeWidth: number;
  readonly reps: number;
  readonly best: boolean;
}

interface ChartGroup {
  readonly label: string;
  readonly center: number;
  readonly bars: readonly ChartBar[];
}

const WIDTH = 380;
const LEFT = 18;
const RIGHT = 380;
const TOP = 12;
const BOTTOM = 150;
const BAR_W = 14;
const GAP = 12;
const GROUP_GAP = 18;
/** Margen desde el eje hasta la primera barra y desde la última barra al borde. */
const GROUP_LEFT_INSET = 8;
const GROUP_RIGHT_INSET = 5.5;
/** Radio del círculo con las repeticiones: el mismo `r` del SVG. */
const BADGE_R = 9.4;
/** Ancho mínimo y por dígito de la pastilla de repeticiones. */
const BADGE_PADDING = 15;
const BADGE_DIGIT_WIDTH = 5;
/** Repeticiones que tocan la base de la escala vertical. */
const REP_MIN = 5;

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-exercise-stats',
  templateUrl: './exercise-stats.component.html',
  styleUrl: './exercise-stats.component.scss',
})
export class ExerciseStatsComponent {
  private readonly store = inject(RoutineStore);
  protected readonly i18n = inject(I18nService);

  readonly exerciseId = input.required<string>();
  readonly closed = output<void>();

  protected readonly exercise = computed(() => exerciseById(this.exerciseId()));
  protected readonly history = computed<ExerciseHistoryEntry[]>(() =>
    exerciseHistory(this.store.sessions(), this.exerciseId()),
  );
  protected readonly bestRm = computed(() =>
    this.history().reduce((max, entry) => Math.max(max, entry.bestRm), 0),
  );
  protected readonly totalVolume = computed(() =>
    this.history().reduce((total, entry) => total + entry.volume, 0),
  );
  protected readonly sessions = computed(() => this.history().length);
  protected readonly axisMax = computed(() => {
    const max = this.history().reduce(
      (value, entry) => Math.max(value, ...entry.sets.map((set) => set.kg)),
      0,
    );
    return Math.max(10, Math.ceil(max / 10) * 10);
  });
  protected readonly gridLines = computed(() =>
    Array.from({ length: this.axisMax() / 10 }, (_, index) => {
      const kg = (index + 1) * 10;
      return { kg, y: this.yFor(kg) };
    }),
  );
  /** Cuántas sesiones entran manteniendo el ancho de columna. */
  protected readonly visible = computed(() => {
    const slot = BAR_W * 3 + GAP * 2 + GROUP_GAP;
    const fit = Math.max(1, Math.floor((RIGHT - LEFT) / slot));
    return this.history().slice(-fit);
  });
  protected readonly chart = computed<ChartGroup[]>(() => {
    const entries = this.visible();
    const groupWidth = BAR_W * 3 + GAP * 2;
    const firstGroupStart = LEFT + GROUP_LEFT_INSET;
    const lastGroupEnd = RIGHT - GROUP_RIGHT_INSET;
    const span = lastGroupEnd - firstGroupStart - entries.length * groupWidth;
    const groupGap = entries.length > 1 ? Math.max(0, span / (entries.length - 1)) : 0;
    // Escala de repeticiones: el mínimo toca la base y el máximo de la
    // gráfica queda arriba. El peso sigue mandando en el alto de las barras.
    const maxReps = Math.max(
      REP_MIN,
      ...entries.flatMap((entry) => entry.sets.slice(0, 3).map((set) => set.reps)),
    );
    return entries.map((entry, position) => {
      const start = firstGroupStart + position * (groupWidth + groupGap);
      const center = start + groupWidth / 2;
      const best = entry.sets.reduce(
        (index, set, setIndex) => (set.rm > (entry.sets[index]?.rm ?? 0) ? setIndex : index),
        0,
      );
      return {
        label: this.shortDate(entry.date),
        center,
        bars: entry.sets.slice(0, 3).map((set, index) => {
          const x = start + index * (BAR_W + GAP);
          const y = this.yFor(set.kg);
          const radius = BAR_W / 2;
          return {
            x,
            path:
              `M${x.toFixed(1)},${BOTTOM} L${x.toFixed(1)},${(y + radius).toFixed(1)} ` +
              `A${radius},${radius} 0 0 1 ${(x + BAR_W).toFixed(1)},${(y + radius).toFixed(1)} ` +
              `L${(x + BAR_W).toFixed(1)},${BOTTOM} Z`,
            badgeX: x + BAR_W / 2,
            badgeY: this.badgeYFor(set.reps, maxReps),
            badgeWidth: Math.max(
              BADGE_R * 2,
              BADGE_PADDING + String(set.reps).length * BADGE_DIGIT_WIDTH,
            ),
            reps: set.reps,
            best: index === best,
          };
        }),
      };
    });
  });
  protected readonly rows = computed(() =>
    [...this.history()]
      .reverse()
      .slice(0, 6)
      .map((entry, index, all) => {
        const previous = all[index + 1];
        const best = entry.sets[entry.bestIndex - 1];
        return {
          date: this.shortDate(entry.date),
          set: best ? `${this.i18n.formatKg(best.kg)} kg × ${best.reps}` : '—',
          rm: entry.bestRm,
          delta: previous ? entry.bestRm - previous.bestRm : 0,
        };
      }),
  );

  protected readonly width = WIDTH;
  protected readonly bottom = BOTTOM;
  protected readonly left = LEFT;
  protected readonly right = RIGHT;
  protected readonly barWidth = BAR_W;

  protected format(value: number): string {
    return this.i18n.formatKg(value);
  }

  protected close(): void {
    this.closed.emit();
  }

  private yFor(kg: number): number {
    return BOTTOM - (kg / this.axisMax()) * (BOTTOM - TOP);
  }

  /** Altura del círculo de repeticiones, dentro del área de dibujo. */
  private badgeYFor(reps: number, maxReps: number): number {
    const top = TOP + BADGE_R;
    const bottom = BOTTOM - BADGE_R;
    if (maxReps <= REP_MIN) {
      return bottom;
    }
    const clamped = Math.min(Math.max(reps, REP_MIN), maxReps);
    return bottom - ((clamped - REP_MIN) / (maxReps - REP_MIN)) * (bottom - top);
  }

  private shortDate(iso: string): string {
    return this.i18n.formatDayMonth(parseIsoDate(iso), false);
  }
}
