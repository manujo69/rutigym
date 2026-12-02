import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { DAY_LABELS, todayKey } from '../../../core/models';
import { RoutineStore } from '../../../core/routine-store';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-train',
  imports: [RouterLink],
  templateUrl: './train.component.html',
  styleUrl: './train.component.scss',
})
export class TrainComponent implements OnInit {
  protected readonly store = inject(RoutineStore);
  private readonly router = inject(Router);

  protected readonly labels = DAY_LABELS;
  protected readonly today = todayKey();
  protected readonly selections = computed(() => this.store.daySelections());
  /** Único día entrenable hoy: el propio o, si hoy no hay rutina, el que toca. */
  protected readonly available = computed(() => this.store.availableDay());
  protected readonly hint = computed(() => {
    const day = this.available();
    if (!day) {
      return this.store.trainedToday() ? 'Ya entrenaste hoy.' : 'Hoy es día de descanso.';
    }
    const label = this.labels[day].long;
    return day === this.today
      ? `Hoy entrenas ${label}.`
      : `Hoy no tienes rutina: puedes hacer la de ${label}.`;
  });

  ngOnInit(): void {
    // Si la app quedó abierta de un día para otro, los registros de ayer se cierran aquí.
    this.store.syncToday();
  }

  protected start(): void {
    const day = this.available();
    if (day) {
      void this.router.navigate(['/entrenar', day]);
    }
  }
}
