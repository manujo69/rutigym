import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { DAY_LABELS, DayKey, todayKey } from '../../../core/models';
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
  protected readonly selected = signal<DayKey | null>(this.store.defaultDay());

  ngOnInit(): void {
    // Si la app quedó abierta de un día para otro, los registros de ayer se cierran aquí.
    this.store.syncToday();
  }

  protected pick(day: DayKey): void {
    this.selected.set(day);
  }

  protected start(): void {
    const day = this.selected();
    if (day) {
      void this.router.navigate(['/entrenar', day]);
    }
  }
}
