import { TestBed } from '@angular/core/testing';

import { MemoryRoutineRepository } from './data/memory-routine.repository';
import { ROUTINE_REPOSITORY } from './data/routine.repository';
import { RoutineStore } from './routine-store';

function ids(entries: readonly { exerciseId: string }[]): string[] {
  return entries.map((entry) => entry.exerciseId);
}

describe('RoutineStore', () => {
  let store: RoutineStore;

  beforeEach(async () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [{ provide: ROUTINE_REPOSITORY, useClass: MemoryRoutineRepository }],
    });
    store = TestBed.inject(RoutineStore);
    await store.init();
  });

  afterEach(() => localStorage.clear());

  it('labels the configured days as LUNES, MIÉRCOLES y VIERNES', () => {
    store.savePlan(['mon', 'wed', 'fri']);

    expect(store.hasPlan()).toBeTrue();
    expect(store.daysLabel()).toBe('LUNES, MIÉRCOLES y VIERNES');
  });

  it('records the steps of each day and keeps them after a reload', async () => {
    store.saveTodaySteps(9500, new Date(2026, 10, 17, 10, 0, 0));
    store.saveTodaySteps(12480, new Date(2026, 10, 18, 10, 0, 0));

    const reloaded = TestBed.runInInjectionContext(() => new RoutineStore());
    await reloaded.init();

    expect(store.stepsOn('2026-11-17')).toBe(9500);
    expect(reloaded.stepsOn('2026-11-17')).toBe(9500);
    expect(reloaded.stepsOn('2026-11-18')).toBe(12480);
    expect(reloaded.stepsOn('2026-11-19')).toBeNull();
  });

  it('defaults to the blue theme and persists the selected theme', async () => {
    expect(store.theme()).toBe('blue');

    store.setTheme('green');

    const reloaded = TestBed.runInInjectionContext(() => new RoutineStore());
    await reloaded.init();
    expect(reloaded.theme()).toBe('green');
  });

  it('uses the system step history over what was stored or imported', async () => {
    store.saveTodaySteps(4000, new Date(2026, 10, 10, 20, 0, 0));

    store.mergeStepsFromSystem({ '2026-11-10': 3000, '2026-11-11': 7000 });

    expect(store.stepsOn('2026-11-10')).toBe(3000);
    expect(store.stepsOn('2026-11-11')).toBe(7000);

    const reloaded = TestBed.runInInjectionContext(() => new RoutineStore());
    await reloaded.init();
    expect(reloaded.stepsOn('2026-11-10')).toBe(3000);
    expect(reloaded.stepsOn('2026-11-11')).toBe(7000);
  });

  it('merges closed sensor days without lowering stored steps', async () => {
    store.saveTodaySteps(4000, new Date(2026, 10, 10, 20, 0, 0));

    store.mergeStepsFromSensor({ '2026-11-10': 3000, '2026-11-11': 7000 });

    expect(store.stepsOn('2026-11-10')).toBe(4000);
    expect(store.stepsOn('2026-11-11')).toBe(7000);

    const reloaded = TestBed.runInInjectionContext(() => new RoutineStore());
    await reloaded.init();
    expect(reloaded.stepsOn('2026-11-11')).toBe(7000);
  });

  it('starts every configured day with an empty routine', () => {
    store.savePlan(['mon', 'wed']);

    expect(store.routinesFor('mon')).toEqual([]);
    expect(store.routinesFor('wed')).toEqual([]);
    expect(store.totalExercises()).toBe(0);
  });

  it('keeps the routine of each day independent', () => {
    store.savePlan(['mon', 'wed']);
    store.addExercise('mon', 'piernas-sentadilla');
    store.addExercise('mon', 'core-plancha');
    store.addExercise('wed', 'brazos-curl-barra');

    expect(ids(store.routinesFor('mon'))).toEqual(['piernas-sentadilla', 'core-plancha']);
    expect(ids(store.routinesFor('wed'))).toEqual(['brazos-curl-barra']);
  });

  it('adds an exercise only once, with the default series', () => {
    store.savePlan(['mon']);
    store.addExercise('mon', 'core-plancha');
    store.addExercise('mon', 'core-plancha');

    expect(ids(store.routinesFor('mon'))).toEqual(['core-plancha']);
    expect(store.seriesFor('mon', 'core-plancha')).toBe(3);
    expect(store.isPlanned('mon', 'core-plancha')).toBeTrue();
  });

  it('reorders the exercises of a day and keeps the new order', async () => {
    store.savePlan(['mon']);
    store.addExercise('mon', 'core-plancha', 2);
    store.addExercise('mon', 'piernas-prensa', 3);

    store.moveExercise('mon', 'core-plancha', 1);
    expect(store.routinesFor('mon').map((item) => item.exerciseId)).toEqual([
      'piernas-prensa',
      'core-plancha',
    ]);
    expect(store.seriesFor('mon', 'piernas-prensa')).toBe(3);

    const reloaded = TestBed.runInInjectionContext(() => new RoutineStore());
    await reloaded.init();
    expect(reloaded.routinesFor('mon').map((item) => item.exerciseId)).toEqual([
      'piernas-prensa',
      'core-plancha',
    ]);
  });

  it('updates the series and removes a planned exercise', () => {
    store.savePlan(['mon']);
    store.addExercise('mon', 'core-plancha');

    store.setSeries('mon', 'core-plancha', 5);
    expect(store.seriesFor('mon', 'core-plancha')).toBe(5);

    store.removeExercise('mon', 'core-plancha');
    expect(store.isPlanned('mon', 'core-plancha')).toBeFalse();
    expect(store.routinesFor('mon')).toEqual([]);
  });

  it('persists the routines of every day across store instances', async () => {
    store.savePlan(['mon', 'fri']);
    store.addExercise('mon', 'core-plancha', 4);
    store.addExercise('fri', 'piernas-prensa', 2);

    const reloaded = TestBed.runInInjectionContext(() => new RoutineStore());
    await reloaded.init();

    expect(reloaded.days()).toEqual(['mon', 'fri']);
    expect(ids(reloaded.routinesFor('mon'))).toEqual(['core-plancha']);
    expect(reloaded.seriesFor('mon', 'core-plancha')).toBe(4);
    expect(ids(reloaded.routinesFor('fri'))).toEqual(['piernas-prensa']);
  });

  it('names each routine after its day and lets it be renamed', () => {
    store.savePlan(['mon']);
    store.addExercise('mon', 'core-plancha');

    expect(store.routineName('mon')).toBe('RUTINA LUNES');

    store.setRoutineName('mon', '  Pecho y tríceps ');
    expect(store.routineName('mon')).toBe('Pecho y tríceps');
    expect(store.customRoutineName('mon')).toBe('Pecho y tríceps');

    store.setRoutineName('mon', '   ');
    expect(store.routineName('mon')).toBe('RUTINA LUNES');
    expect(store.customRoutineName('mon')).toBeNull();
  });

  it('keeps the routine name across store instances', async () => {
    store.savePlan(['mon']);
    store.setRoutineName('mon', 'Empuje');

    const reloaded = TestBed.runInInjectionContext(() => new RoutineStore());
    await reloaded.init();

    expect(reloaded.routineName('mon')).toBe('Empuje');
  });

  it('deduces the routine type and lets it be edited', () => {
    store.savePlan(['mon']);
    store.addExercise('mon', 'core-plancha');

    expect(store.routineType('mon')).toBe('CORE');

    store.setRoutineType('mon', '  Empuje ');
    expect(store.routineType('mon')).toBe('Empuje');
    expect(store.weekOverview(new Date(2026, 10, 16))[0].label).toBe('Empuje');

    store.setRoutineType('mon', '');
    expect(store.routineType('mon')).toBe('CORE');
    expect(store.customRoutineType('mon')).toBeNull();
  });

  it('shows FULL BODY when the routine mixes groups and Descanso outside the plan', () => {
    store.savePlan(['mon', 'wed']);
    store.addExercise('mon', 'core-plancha');
    store.addExercise('mon', 'piernas-prensa');

    const week = store.weekOverview(new Date(2026, 10, 16)); // lunes 16

    expect(week[0].label).toBe('FULL BODY');
    expect(week[1].label).toBe('Descanso');
  });

  it('seeds a never-trained exercise with 10 reps and 20 kg', () => {
    store.savePlan(['tue']);
    store.addExercise('tue', 'piernas-sentadilla', 4);

    const sets = store.setsFor('tue', 'piernas-sentadilla');

    expect(sets.length).toBe(4);
    expect(sets.every((entry) => entry.reps === 10 && entry.kg === 20 && !entry.done)).toBeTrue();
  });

  it('seeds every series with the values of the same series in the last recorded session', () => {
    store.savePlan(['mon', 'wed']);
    store.addExercise('mon', 'core-plancha', 2);
    store.addExercise('wed', 'core-plancha', 2);
    store.saveSets('mon', 'core-plancha', [
      { reps: 14, kg: 32.5, done: true },
      { reps: 12, kg: 30, done: true },
    ]);

    const sets = store.setsFor('wed', 'core-plancha');

    expect(sets.map((entry) => ({ reps: entry.reps, kg: entry.kg }))).toEqual([
      { reps: 14, kg: 32.5 },
      { reps: 12, kg: 30 },
    ]);
    expect(sets.every((entry) => !entry.done)).toBeTrue();
  });

  it('keeps a routine across days of the week and saves one weekly session on exit', async () => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 10, 25, 20, 0, 0)); // miércoles 25

    const fresh = TestBed.runInInjectionContext(() => new RoutineStore());
    await fresh.init();
    fresh.savePlan(['wed']);
    fresh.addExercise('wed', 'piernas-prensa', 2);
    fresh.saveSets('wed', 'piernas-prensa', [
      { reps: 12, kg: 80, done: true },
      { reps: 10, kg: 80, done: false },
    ]);

    // Dos días después, en la misma semana, continúa la rutina y vuelve a «Elige tu día».
    jasmine.clock().mockDate(new Date(2026, 10, 27, 9, 0, 0));
    fresh.saveSets('wed', 'piernas-prensa', [
      { reps: 12, kg: 80, done: true },
      { reps: 10, kg: 85, done: true },
    ]);
    fresh.leaveRoutine('wed');

    const sessions = fresh.sessions();
    const after = fresh.setsFor('wed', 'piernas-prensa');
    jasmine.clock().uninstall();

    expect(sessions.length).toBe(1);
    // La rutina del miércoles se fecha el miércoles de esa semana, no el día real.
    expect(sessions[0].date).toBe('2026-11-25');
    expect(sessions[0].exercises[0].sets.every((set) => set.done)).toBeTrue();
    // Salir no vacía el registro activo.
    expect(after.every((set) => set.done)).toBeTrue();
  });

  it('seeds a new workout with the series of the last finished session', () => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 10, 11, 10, 0, 0));
    store.syncWeek();
    store.savePlan(['wed']);
    store.addExercise('wed', 'piernas-prensa', 3);
    store.saveSets('wed', 'piernas-prensa', [
      { reps: 12, kg: 80, done: true },
      { reps: 10, kg: 85, done: true },
      { reps: 8, kg: 90, done: true },
    ]);
    store.leaveRoutine('wed');

    // Al lunes siguiente se vacía el registro activo y se siembra con esa sesión.
    jasmine.clock().mockDate(new Date(2026, 10, 16, 9, 0, 0));
    store.syncWeek();

    const sets = store.setsFor('wed', 'piernas-prensa');
    jasmine.clock().uninstall();

    expect(sets.map((entry) => ({ reps: entry.reps, kg: entry.kg, done: entry.done }))).toEqual([
      { reps: 12, kg: 80, done: false },
      { reps: 10, kg: 85, done: false },
      { reps: 8, kg: 90, done: false },
    ]);
  });

  it('seeds from the newest session that recorded the exercise', () => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 10, 4, 10, 0, 0));
    store.syncWeek();
    store.savePlan(['wed']);
    store.addExercise('wed', 'piernas-prensa', 1);
    store.saveSets('wed', 'piernas-prensa', [{ reps: 12, kg: 70, done: true }]);
    store.leaveRoutine('wed');

    jasmine.clock().mockDate(new Date(2026, 10, 11, 10, 0, 0));
    store.syncWeek();
    store.saveSets('wed', 'piernas-prensa', [{ reps: 10, kg: 90, done: true }]);
    store.leaveRoutine('wed');

    jasmine.clock().mockDate(new Date(2026, 10, 18, 10, 0, 0));
    store.syncWeek();
    const sets = store.setsFor('wed', 'piernas-prensa');
    jasmine.clock().uninstall();

    expect(sets[0]).toEqual({ reps: 10, kg: 90, done: false });
  });

  it('repeats the last recorded series when the plan asks for more series', () => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 10, 11, 10, 0, 0));
    store.syncWeek();
    store.savePlan(['wed']);
    store.addExercise('wed', 'piernas-prensa', 2);
    store.saveSets('wed', 'piernas-prensa', [
      { reps: 12, kg: 80, done: true },
      { reps: 10, kg: 85, done: true },
    ]);
    store.leaveRoutine('wed');

    jasmine.clock().mockDate(new Date(2026, 10, 16, 9, 0, 0));
    store.syncWeek();
    store.setSeries('wed', 'piernas-prensa', 4);

    const sets = store
      .setsFor('wed', 'piernas-prensa')
      .map((entry) => ({ reps: entry.reps, kg: entry.kg }));
    jasmine.clock().uninstall();

    expect(sets).toEqual([
      { reps: 12, kg: 80 },
      { reps: 10, kg: 85 },
      { reps: 10, kg: 85 },
      { reps: 10, kg: 85 },
    ]);
  });

  it('copies the weight of a series to the following pending series', () => {
    store.savePlan(['mon']);
    store.addExercise('mon', 'core-plancha', 3);

    store.updateSet('mon', 'core-plancha', 0, { kg: 30 });

    expect(store.setsFor('mon', 'core-plancha').map((entry) => entry.kg)).toEqual([30, 30, 30]);
  });

  it('copies the reps of a series to the following pending series', () => {
    store.savePlan(['mon']);
    store.addExercise('mon', 'core-plancha', 3);

    store.updateSet('mon', 'core-plancha', 0, { reps: 12 });

    expect(store.setsFor('mon', 'core-plancha').map((entry) => entry.reps)).toEqual([12, 12, 12]);
  });

  it('only copies the values that changed', () => {
    store.savePlan(['mon']);
    store.addExercise('mon', 'core-plancha', 2);
    store.saveSets('mon', 'core-plancha', [
      { reps: 8, kg: 20, done: false },
      { reps: 12, kg: 20, done: false },
    ]);

    store.updateSet('mon', 'core-plancha', 0, { kg: 30 });

    expect(
      store.setsFor('mon', 'core-plancha').map((entry) => ({ reps: entry.reps, kg: entry.kg })),
    ).toEqual([
      { reps: 8, kg: 30 },
      { reps: 12, kg: 30 },
    ]);
  });

  it('keeps a completed series with the values it was logged with', () => {
    store.savePlan(['mon']);
    store.addExercise('mon', 'core-plancha', 3);
    store.saveSets('mon', 'core-plancha', [
      { reps: 10, kg: 30, done: true },
      { reps: 10, kg: 20, done: true },
      { reps: 10, kg: 20, done: false },
    ]);

    store.updateSet('mon', 'core-plancha', 0, { kg: 25 });

    expect(store.setsFor('mon', 'core-plancha').map((entry) => entry.kg)).toEqual([25, 20, 25]);
  });

  it('does not copy a change to the series before it', () => {
    store.savePlan(['mon']);
    store.addExercise('mon', 'core-plancha', 3);

    store.updateSet('mon', 'core-plancha', 2, { kg: 40 });

    expect(store.setsFor('mon', 'core-plancha').map((entry) => entry.kg)).toEqual([20, 20, 40]);
  });

  it('ignores the demo history when seeding a real workout', () => {
    store.ensureDemoHistory(new Date(2026, 10, 11));
    store.savePlan(['wed']);
    store.addExercise('wed', 'piernas-prensa', 3);

    const sets = store.setsFor('wed', 'piernas-prensa');

    expect(sets.every((entry) => entry.reps === 10 && entry.kg === 20)).toBeTrue();
  });

  it('allows extra series beyond the configured ones and keeps them', async () => {
    store.savePlan(['mon']);
    store.addExercise('mon', 'core-plancha', 2);

    store.addSeries('mon', 'core-plancha');
    store.addSeries('mon', 'core-plancha');

    expect(store.setsFor('mon', 'core-plancha').length).toBe(4);
    expect(store.seriesFor('mon', 'core-plancha')).toBe(2);
    expect(store.progressFor('mon', 'core-plancha')).toEqual({ done: 0, total: 4 });

    store.saveSets('mon', 'core-plancha', [
      { reps: 10, kg: 20, done: true },
      { reps: 10, kg: 20, done: true },
      { reps: 10, kg: 20, done: true },
      { reps: 10, kg: 20, done: true },
    ]);

    const reloaded = TestBed.runInInjectionContext(() => new RoutineStore());
    await reloaded.init();
    expect(reloaded.setsFor('mon', 'core-plancha').length).toBe(4);
    expect(reloaded.progressFor('mon', 'core-plancha')).toEqual({ done: 4, total: 4 });
  });

  it('reports progress per exercise and across the day routine', () => {
    store.savePlan(['mon']);
    store.addExercise('mon', 'core-plancha', 3);
    store.addExercise('mon', 'piernas-prensa', 2);
    store.saveSets('mon', 'core-plancha', [
      { reps: 12, kg: 0, done: true },
      { reps: 12, kg: 0, done: true },
      { reps: 10, kg: 0, done: false },
    ]);

    expect(store.progressFor('mon', 'core-plancha')).toEqual({ done: 2, total: 3 });
    expect(store.dayProgressFor('mon')).toEqual({ done: 2, total: 5 });
  });

  it('clears one day routine without touching the other days', () => {
    store.savePlan(['mon', 'wed']);
    store.addExercise('mon', 'core-plancha');
    store.addExercise('wed', 'brazos-curl-barra');

    store.clearDayRoutine('mon');

    expect(store.routinesFor('mon')).toEqual([]);
    expect(ids(store.routinesFor('wed'))).toEqual(['brazos-curl-barra']);
    expect(store.hasPlan()).toBeTrue();
  });

  it('clears the configured plan but keeps the logged history', () => {
    store.savePlan(['fri']);
    store.addExercise('fri', 'piernas-prensa', 3);
    store.saveSets('fri', 'piernas-prensa', [{ reps: 10, kg: 80, done: true }]);

    store.clearPlan();

    expect(store.hasPlan()).toBeFalse();
    expect(store.daysLabel()).toBe('');
    expect(store.totalExercises()).toBe(0);
    expect(store.setsFor('fri', 'piernas-prensa')[0]).toEqual({ reps: 10, kg: 80, done: true });
  });

  it('keeps the stored routine when a day leaves the plan and comes back', () => {
    store.savePlan(['mon', 'wed']);
    store.addExercise('wed', 'piernas-prensa', 4);

    store.savePlan(['mon']);
    expect(store.days()).toEqual(['mon']);

    store.savePlan(['mon', 'wed']);
    expect(ids(store.routinesFor('wed'))).toEqual(['piernas-prensa']);
    expect(store.seriesFor('wed', 'piernas-prensa')).toBe(4);
  });

  describe('workout history', () => {
    const wednesday = new Date(2026, 10, 11);

    it('records a session dated on the routine day of that week', () => {
      jasmine.clock().install();
      jasmine.clock().mockDate(wednesday);
      store.syncWeek();
      store.savePlan(['wed']);
      store.addExercise('wed', 'piernas-prensa', 2);
      store.saveSets('wed', 'piernas-prensa', [
        { reps: 12, kg: 80, done: true },
        { reps: 10, kg: 85, done: false },
      ]);

      store.leaveRoutine('wed');
      const sessions = store.sessions();
      jasmine.clock().uninstall();

      expect(sessions.length).toBe(1);
      expect(sessions[0].date).toBe('2026-11-11');
      expect(sessions[0].day).toBe('wed');
      expect(sessions[0].exercises).toEqual([
        {
          exerciseId: 'piernas-prensa',
          sets: [
            { reps: 12, kg: 80, done: true },
            { reps: 10, kg: 85, done: false },
          ],
        },
      ]);
    });

    it('annotates the routine on its day even when trained on another day', () => {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date(2026, 10, 18, 10, 0, 0)); // miércoles 18
      store.syncWeek();
      store.savePlan(['mon']);
      store.addExercise('mon', 'core-plancha', 1);
      store.saveSets('mon', 'core-plancha', [{ reps: 12, kg: 0, done: true }]);

      store.leaveRoutine('mon');
      const sessions = store.sessions();
      jasmine.clock().uninstall();

      expect(sessions.length).toBe(1);
      expect(sessions[0].date).toBe('2026-11-16'); // lunes de esa semana
      expect(sessions[0].day).toBe('mon');
    });

    it('does not record a session when nothing was completed', () => {
      store.savePlan(['wed']);
      store.addExercise('wed', 'piernas-prensa', 2);

      store.leaveRoutine('wed');

      expect(store.sessions()).toEqual([]);
    });

    it('keeps the active log on exit and updates the same weekly session on re-entry', () => {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date(2026, 10, 16, 10, 0, 0)); // lunes 16
      store.syncWeek();
      store.savePlan(['mon']);
      store.addExercise('mon', 'core-plancha', 2);
      store.saveSets('mon', 'core-plancha', [
        { reps: 10, kg: 20, done: true },
        { reps: 10, kg: 20, done: false },
      ]);
      store.leaveRoutine('mon');

      expect(store.setsFor('mon', 'core-plancha')[0].done).toBeTrue();
      expect(store.sessions().length).toBe(1);

      // Reentra otro día de la misma semana, completa y vuelve a salir.
      jasmine.clock().mockDate(new Date(2026, 10, 18, 10, 0, 0));
      store.saveSets('mon', 'core-plancha', [
        { reps: 10, kg: 20, done: true },
        { reps: 10, kg: 25, done: true },
      ]);
      store.leaveRoutine('mon');
      const sessions = store.sessions();
      jasmine.clock().uninstall();

      expect(sessions.length).toBe(1);
      expect(sessions[0].id).toBe('2026-11-16-mon');
      expect(sessions[0].exercises[0].sets.every((set) => set.done)).toBeTrue();
    });

    it('removes the weekly session when no series remain done', () => {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date(2026, 10, 16, 10, 0, 0));
      store.syncWeek();
      store.savePlan(['mon']);
      store.addExercise('mon', 'core-plancha', 1);
      store.saveSets('mon', 'core-plancha', [{ reps: 10, kg: 20, done: true }]);
      store.leaveRoutine('mon');
      expect(store.sessions().length).toBe(1);

      store.saveSets('mon', 'core-plancha', [{ reps: 10, kg: 20, done: false }]);
      store.leaveRoutine('mon');
      jasmine.clock().uninstall();

      expect(store.sessions()).toEqual([]);
    });

    it('keeps every active log after leaving and clears them on the weekly reset', () => {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date(2026, 10, 11, 10, 0, 0)); // miércoles 11
      store.syncWeek();
      store.savePlan(['mon', 'wed']);
      store.addExercise('mon', 'core-plancha', 1);
      store.addExercise('wed', 'piernas-prensa', 1);
      store.saveSets('mon', 'core-plancha', [{ reps: 12, kg: 0, done: true }]);
      store.saveSets('wed', 'piernas-prensa', [{ reps: 10, kg: 70, done: true }]);
      store.leaveRoutine('wed');

      expect(store.setsFor('wed', 'piernas-prensa')[0].done).toBeTrue();
      expect(store.setsFor('mon', 'core-plancha')[0].done).toBeTrue();

      jasmine.clock().mockDate(new Date(2026, 10, 16, 9, 0, 0)); // lunes siguiente
      store.syncWeek();
      const mon = store.setsFor('mon', 'core-plancha')[0];
      const wed = store.setsFor('wed', 'piernas-prensa')[0];
      const sessions = store.sessions();
      jasmine.clock().uninstall();

      expect(mon.done).toBeFalse();
      expect(wed.done).toBeFalse();
      expect(sessions.some((session) => session.date === '2026-11-11' && session.day === 'wed')).toBeTrue();
      expect(sessions.some((session) => session.date === '2026-11-09' && session.day === 'mon')).toBeTrue();
    });

    it('keeps a half-done routine across days of the same week', async () => {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date(2026, 10, 25, 20, 0, 0));

      const fresh = TestBed.runInInjectionContext(() => new RoutineStore());
      await fresh.init();
      fresh.savePlan(['wed']);
      fresh.addExercise('wed', 'piernas-prensa', 3);
      fresh.saveSets('wed', 'piernas-prensa', [
        { reps: 12, kg: 80, done: true },
        { reps: 10, kg: 80, done: false },
        { reps: 10, kg: 80, done: false },
      ]);

      jasmine.clock().mockDate(new Date(2026, 10, 27, 9, 0, 0));

      const reloaded = TestBed.runInInjectionContext(() => new RoutineStore());
      await reloaded.init();
      const sets = reloaded.setsFor('wed', 'piernas-prensa');
      jasmine.clock().uninstall();

      expect(sets[0].done).toBeTrue();
      expect(sets[1].done).toBeFalse();
      expect(reloaded.sessions().length).toBe(0);
    });

    it('resets the active logs the next Monday and keeps the session', async () => {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date(2026, 10, 25, 20, 0, 0));

      const fresh = TestBed.runInInjectionContext(() => new RoutineStore());
      await fresh.init();
      fresh.savePlan(['wed']);
      fresh.addExercise('wed', 'piernas-prensa', 1);
      fresh.saveSets('wed', 'piernas-prensa', [{ reps: 10, kg: 80, done: true }]);
      fresh.leaveRoutine('wed');

      jasmine.clock().mockDate(new Date(2026, 10, 30, 9, 0, 0)); // lunes siguiente
      const reloaded = TestBed.runInInjectionContext(() => new RoutineStore());
      await reloaded.init();
      const sets = reloaded.setsFor('wed', 'piernas-prensa');
      const progress = reloaded.dayProgressFor('wed');
      const sessions = reloaded.sessions();
      jasmine.clock().uninstall();

      expect(sets.every((set) => !set.done)).toBeTrue();
      expect(progress.done).toBe(0);
      expect(sessions.length).toBe(1);
      expect(sessions[0].date).toBe('2026-11-25');
    });

    it('saves to the opened week and resets when leaving after Sunday midnight', () => {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date(2026, 10, 29, 23, 50, 0)); // domingo 29
      store.syncWeek();
      store.savePlan(['wed']);
      store.addExercise('wed', 'piernas-prensa', 1);
      store.saveSets('wed', 'piernas-prensa', [{ reps: 10, kg: 80, done: true }]);

      jasmine.clock().mockDate(new Date(2026, 10, 30, 0, 5, 0)); // lunes 30
      store.leaveRoutine('wed');
      const sessions = store.sessions();
      const after = store.setsFor('wed', 'piernas-prensa');
      const progress = store.dayProgressFor('wed');
      jasmine.clock().uninstall();

      expect(sessions.length).toBe(1);
      expect(sessions[0].date).toBe('2026-11-25');
      expect(after.every((set) => !set.done)).toBeTrue();
      expect(progress.done).toBe(0);
    });

    it('marks completed, planned and rest days of the current week', () => {
      store.savePlan(['mon', 'wed', 'fri']);
      store.ensureDemoHistory(wednesday);

      const week = store.weekOverview(wednesday);

      expect(week.map((day) => day.letter)).toEqual(['L', 'M', 'X', 'J', 'V', 'S', 'D']);
      expect(week[0].state).toBe('done');
      expect(week[1].state).toBe('rest');
      expect(week[2].state).toBe('done');
      expect(week[4].state).toBe('planned');
      expect(week[5].state).toBe('rest');
      expect(week[0].label).toBeTruthy();
    });

    it('seeds a demo week only when there is no history', () => {
      store.ensureDemoHistory(wednesday);
      const seeded = store.sessions();

      expect(seeded.length).toBe(5);
      expect(seeded.every((session) => session.demo)).toBeTrue();

      store.ensureDemoHistory(wednesday);
      expect(store.sessions().length).toBe(5);
    });

    it('removes the demo sessions but keeps real ones', () => {
      store.ensureDemoHistory(wednesday);
      store.savePlan(['wed']);
      store.addExercise('wed', 'piernas-prensa', 1);
      store.saveSets('wed', 'piernas-prensa', [{ reps: 10, kg: 70, done: true }]);
      store.leaveRoutine('wed');

      store.clearDemoSessions();

      expect(store.sessions().length).toBe(1);
      expect(store.sessions()[0].demo).toBeFalsy();

      store.ensureDemoHistory(wednesday);
      expect(store.sessions().length).toBe(1);
    });
  });

  describe('backup', () => {
    const backup = {
      app: 'rutigym',
      version: 1,
      exportedAt: '2026-11-12T10:00:00.000Z',
      days: ['tue'],
      routines: { tue: [{ exerciseId: 'espalda-dominadas', series: 5 }] },
      logs: { tue: { 'espalda-dominadas': [{ reps: 8, kg: 10, done: true }] } },
      lastValues: { 'espalda-dominadas': { reps: 8, kg: 10 } },
      sessions: [],
    };

    it('replaces the plan with an imported copy', async () => {
      store.savePlan(['mon']);

      const result = await store.importBackup(JSON.stringify(backup));

      expect(result.ok).toBeTrue();
      expect(store.days()).toEqual(['tue']);
      expect(ids(store.routinesFor('tue'))).toEqual(['espalda-dominadas']);
      expect(store.setsFor('tue', 'espalda-dominadas').length).toBe(5);
      expect(store.setsFor('tue', 'espalda-dominadas')[0].done).toBeTrue();
    });

    it('keeps the current plan when the copy is invalid', async () => {
      store.savePlan(['mon']);

      const result = await store.importBackup('{ roto');

      expect(result.ok).toBeFalse();
      expect(store.days()).toEqual(['mon']);
    });

    it('exports the steps and keeps the highest value of each date', async () => {
      store.saveTodaySteps(4000, new Date(2026, 10, 10, 20, 0, 0));

      const exported = JSON.parse(store.exportBackup());
      expect(exported.steps['2026-11-10']).toBe(4000);

      const withSteps = {
        ...backup,
        steps: { '2026-11-10': 3000, '2026-11-11': 7000 },
      };
      const result = await store.importBackup(JSON.stringify(withSteps));

      expect(result.ok).toBeTrue();
      expect(store.stepsOn('2026-11-10')).toBe(4000);
      expect(store.stepsOn('2026-11-11')).toBe(7000);
    });

    it('exports what it imported', async () => {
      await store.importBackup(JSON.stringify(backup));

      const exported = JSON.parse(store.exportBackup());

      expect(exported.app).toBe('rutigym');
      expect(exported.days).toEqual(['tue']);
      expect(exported.routines.tue).toEqual([{ exerciseId: 'espalda-dominadas', series: 5 }]);
    });
  });
});
