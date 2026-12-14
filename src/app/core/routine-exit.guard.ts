import { inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';

import { DAY_ORDER, DayKey } from './models';
import { RoutineStore } from './routine-store';
import type { TrainDayComponent } from '../features/train/train-day-component/train-day.component';

/** Al volver a «Elige tu día» (también con el atrás del sistema) se guarda el avance. */
export const routineExitGuard: CanDeactivateFn<TrainDayComponent> = (
  component,
  _currentRoute,
  _currentState,
  nextState,
) => {
  if (nextState.url === '/entrenar') {
    const day = component.day() as DayKey;
    if (DAY_ORDER.includes(day)) {
      inject(RoutineStore).leaveRoutine(day);
    }
  }
  return true;
};
