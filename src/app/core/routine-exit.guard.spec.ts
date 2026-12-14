import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';

import { MemoryRoutineRepository } from './data/memory-routine.repository';
import { ROUTINE_REPOSITORY } from './data/routine.repository';
import { routineExitGuard } from './routine-exit.guard';
import { RoutineStore } from './routine-store';
import type { TrainDayComponent } from '../features/train/train-day-component/train-day.component';

describe('routineExitGuard', () => {
  let store: RoutineStore;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: ROUTINE_REPOSITORY, useClass: MemoryRoutineRepository }],
    });
    store = TestBed.inject(RoutineStore);
    await store.init();
    store.savePlan(['mon']);
    store.addExercise('mon', 'core-plancha', 1);
    store.saveSets('mon', 'core-plancha', [{ reps: 10, kg: 20, done: true }]);
  });

  function component(): TrainDayComponent {
    return { day: () => 'mon' } as unknown as TrainDayComponent;
  }

  function check(url: string): boolean {
    const next = { url } as RouterStateSnapshot;
    const result = TestBed.runInInjectionContext(() =>
      routineExitGuard(
        component(),
        {} as ActivatedRouteSnapshot,
        {} as RouterStateSnapshot,
        next,
      ),
    );
    return result === true;
  }

  it('saves the routine when leaving for Elige tu día', () => {
    expect(check('/entrenar')).toBeTrue();
    expect(store.sessions().length).toBe(1);
    expect(store.setsFor('mon', 'core-plancha')[0].done).toBeTrue();
  });

  it('does not save when entering an exercise of the same routine', () => {
    expect(check('/entrenar/mon/core-plancha')).toBeTrue();
    expect(store.sessions().length).toBe(0);
  });
});
