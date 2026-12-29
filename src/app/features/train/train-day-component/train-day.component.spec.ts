import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { MemoryRoutineRepository } from '../../../core/data/memory-routine.repository';
import { ROUTINE_REPOSITORY } from '../../../core/data/routine.repository';
import { RoutineStore } from '../../../core/routine-store';
import { TrainDayComponent } from './train-day.component';

describe('TrainDayComponent', () => {
  let fixture: ComponentFixture<TrainDayComponent>;
  let store: RoutineStore;
  let navigate: jasmine.Spy;

  async function setup(day: string): Promise<void> {
    fixture = TestBed.createComponent(TrainDayComponent);
    fixture.componentRef.setInput('day', day);
    fixture.detectChanges();
  }

  beforeEach(() => {
    // Lunes: es el día que el plan de estos tests tiene habilitado.
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 10, 16, 10, 0, 0));
  });

  afterEach(() => jasmine.clock().uninstall());

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [TrainDayComponent],
      providers: [
        provideRouter([]),
        { provide: ROUTINE_REPOSITORY, useClass: MemoryRoutineRepository },
      ],
    });

    store = TestBed.inject(RoutineStore);
    await store.init();
    store.savePlan(['mon', 'wed']);
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  it('warns when the day has no exercises', async () => {
    await setup('mon');

    expect(fixture.nativeElement.textContent).toContain('Sin ejercicios para este día');
  });

  it('lists the routine in configured order and shows the progress of each exercise', async () => {
    store.addExercise('mon', 'piernas-prensa', 3);
    store.addExercise('mon', 'core-plancha', 2);
    store.saveSets('mon', 'core-plancha', [
      { reps: 12, kg: 0, done: true },
      { reps: 12, kg: 0, done: false },
    ]);
    await setup('mon');

    const rows = [...fixture.nativeElement.querySelectorAll('.list-row')].map(
      (element: HTMLElement) => element.querySelector('.list-row__title')?.textContent?.trim(),
    );

    expect(rows).toEqual(['Prensa de piernas', 'Plancha abdominal']);
    expect(fixture.nativeElement.querySelectorAll('.group-heading').length).toBe(0);
    expect(fixture.nativeElement.textContent).toContain('1/2');
    expect(fixture.nativeElement.querySelector('.day-progress__count').textContent).toContain('1 / 5');
  });


  it('draws the progress ring according to the completed percentage', async () => {
    store.addExercise('mon', 'core-plancha', 2);
    await setup('mon');
    expect(fixture.nativeElement.querySelector('.day-progress__ring-fill')).toBeNull();

    store.saveSets('mon', 'core-plancha', [
      { reps: 10, kg: 20, done: true },
      { reps: 10, kg: 20, done: false },
    ]);
    fixture.detectChanges();
    const circumference = 2 * Math.PI * 29;
    const half = fixture.nativeElement.querySelector(
      '.day-progress__ring-fill',
    ) as SVGCircleElement;
    expect(Number(half.getAttribute('stroke-dashoffset'))).toBeCloseTo(circumference / 2, 0);
    expect(fixture.nativeElement.querySelector('.day-progress__ring').textContent).toContain('50%');

    store.saveSets('mon', 'core-plancha', [
      { reps: 10, kg: 20, done: true },
      { reps: 10, kg: 20, done: true },
    ]);
    fixture.detectChanges();
    const full = fixture.nativeElement.querySelector(
      '.day-progress__ring-fill',
    ) as SVGCircleElement;
    expect(Number(full.getAttribute('stroke-dashoffset'))).toBe(0);
    expect(fixture.nativeElement.querySelector('.day-progress__ring').textContent).toContain('100%');
  });

  it('opens the exercise when a row is clicked', async () => {
    store.addExercise('mon', 'core-plancha');
    await setup('mon');

    fixture.nativeElement.querySelector('.list-row').click();

    expect(navigate).toHaveBeenCalledWith(['/entrenar', 'mon', 'core-plancha']);
  });

  function continueButton(): HTMLButtonElement {
    return [...fixture.nativeElement.querySelectorAll('.sticky-actions button')].find(
      (button: HTMLButtonElement) => button.textContent?.includes('Continuar'),
    ) as HTMLButtonElement;
  }

  it('continues with the first exercise that still has series pending', async () => {
    store.addExercise('mon', 'core-plancha', 2);
    store.addExercise('mon', 'piernas-prensa', 2);
    store.saveSets('mon', 'core-plancha', [
      { reps: 10, kg: 20, done: true },
      { reps: 10, kg: 20, done: true },
    ]);
    store.saveSets('mon', 'piernas-prensa', [
      { reps: 10, kg: 40, done: true },
      { reps: 10, kg: 40, done: false },
    ]);
    await setup('mon');

    continueButton().click();

    expect(navigate).toHaveBeenCalledWith(['/entrenar', 'mon', 'piernas-prensa']);
  });

  it('continues with the first exercise when every series is done', async () => {
    store.addExercise('mon', 'core-plancha', 1);
    store.addExercise('mon', 'piernas-prensa', 1);
    store.saveSets('mon', 'core-plancha', [{ reps: 10, kg: 20, done: true }]);
    store.saveSets('mon', 'piernas-prensa', [{ reps: 10, kg: 40, done: true }]);
    await setup('mon');

    continueButton().click();

    expect(navigate).toHaveBeenCalledWith(['/entrenar', 'mon', 'core-plancha']);
  });

  it('continues with the first exercise in the configured order when the day has not started', async () => {
    store.addExercise('mon', 'piernas-prensa', 3);
    store.addExercise('mon', 'core-plancha', 3);
    await setup('mon');

    continueButton().click();

    expect(navigate).toHaveBeenCalledWith(['/entrenar', 'mon', 'piernas-prensa']);
  });

  function exitButton(): HTMLButtonElement {
    return [...fixture.nativeElement.querySelectorAll('.sticky-actions button')].find(
      (button: HTMLButtonElement) => button.textContent?.includes('Salir de la rutina'),
    ) as HTMLButtonElement;
  }

  it('saves progress and returns with the back arrow and with Salir de la rutina', async () => {
    store.addExercise('mon', 'core-plancha', 1);
    store.saveSets('mon', 'core-plancha', [{ reps: 10, kg: 20, done: true }]);
    await setup('mon');

    const back = fixture.nativeElement.querySelector('header .icon-button') as HTMLButtonElement;
    back.click();

    expect(navigate).toHaveBeenCalledWith(['/entrenar']);
    expect(store.sessions().length).toBe(1);
    expect(store.setsFor('mon', 'core-plancha')[0].done).toBeTrue();

    navigate.calls.reset();
    exitButton().click();
    expect(navigate).toHaveBeenCalledWith(['/entrenar']);
    expect(store.sessions().length).toBe(1);
  });
});
