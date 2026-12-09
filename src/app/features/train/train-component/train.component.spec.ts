import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { MemoryRoutineRepository } from '../../../core/data/memory-routine.repository';
import { ROUTINE_REPOSITORY } from '../../../core/data/routine.repository';
import { RoutineStore } from '../../../core/routine-store';
import { TrainComponent } from './train.component';

describe('TrainComponent', () => {
  let fixture: ComponentFixture<TrainComponent>;
  let store: RoutineStore;
  let navigate: jasmine.Spy;

  beforeEach(() => {
    // Lunes fijo: el día preseleccionado deja de depender de la fecha real.
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 10, 16, 10, 0, 0));
  });

  afterEach(() => jasmine.clock().uninstall());

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [TrainComponent],
      providers: [
        provideRouter([]),
        { provide: ROUTINE_REPOSITORY, useClass: MemoryRoutineRepository },
      ],
    });

    store = TestBed.inject(RoutineStore);
    await store.init();
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  it('asks for a plan when there is none', () => {
    fixture = TestBed.createComponent(TrainComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Todavía no hay rutina');
  });

  function rows(): HTMLButtonElement[] {
    return [...fixture.nativeElement.querySelectorAll('.day-row')] as HTMLButtonElement[];
  }

  function row(label: string): HTMLButtonElement {
    return rows().find((element) => element.textContent?.includes(label)) as HTMLButtonElement;
  }

  it('asks before switching to another day when the current one has series', () => {
    store.savePlan(['mon', 'wed']);
    store.addExercise('mon', 'core-plancha', 2);
    store.saveSets('mon', 'core-plancha', [{ reps: 10, kg: 20, done: true }]);

    fixture = TestBed.createComponent(TrainComponent);
    fixture.detectChanges();

    row('MIÉRCOLES').click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.sheet__title').textContent).toContain('MIÉRCOLES');
    expect(fixture.nativeElement.querySelector('.day-row--on').textContent).toContain('LUNES');
  });

  it('keeps the series when the change is cancelled', () => {
    store.savePlan(['mon', 'wed']);
    store.addExercise('mon', 'core-plancha', 2);
    store.saveSets('mon', 'core-plancha', [{ reps: 10, kg: 20, done: true }]);

    fixture = TestBed.createComponent(TrainComponent);
    fixture.detectChanges();

    row('MIÉRCOLES').click();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.sheet__actions .btn--ghost').click();
    fixture.detectChanges();

    expect(store.hasLog('mon')).toBeTrue();
    expect(fixture.nativeElement.querySelector('.day-row--on').textContent).toContain('LUNES');
  });

  it('drops the series and switches when the change is confirmed', () => {
    store.savePlan(['mon', 'wed']);
    store.addExercise('mon', 'core-plancha', 2);
    store.saveSets('mon', 'core-plancha', [{ reps: 10, kg: 20, done: true }]);

    fixture = TestBed.createComponent(TrainComponent);
    fixture.detectChanges();

    row('MIÉRCOLES').click();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.sheet__actions .btn--danger').click();
    fixture.detectChanges();

    expect(store.hasLog('mon')).toBeFalse();
    expect(fixture.nativeElement.querySelector('.day-row--on').textContent).toContain('MIÉRCOLES');
  });

  it('switches without asking when the current day has no series', () => {
    store.savePlan(['mon', 'wed']);

    fixture = TestBed.createComponent(TrainComponent);
    fixture.detectChanges();

    row('MIÉRCOLES').click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.sheet')).toBeNull();
    expect(fixture.nativeElement.querySelector('.day-row--on').textContent).toContain('MIÉRCOLES');
  });

  it('preselects a configured day and starts it', async () => {
    store.savePlan(['mon', 'wed']);
    store.addExercise('mon', 'core-plancha');
    fixture = TestBed.createComponent(TrainComponent);
    fixture.detectChanges();

    const selected = fixture.nativeElement.querySelector('.day-row--on');
    expect(selected).not.toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.day-row').length).toBe(2);

    const monday = [...fixture.nativeElement.querySelectorAll('.day-row')].find(
      (element: HTMLElement) => element.textContent?.includes('LUNES'),
    ) as HTMLButtonElement;
    monday.click();
    fixture.detectChanges();

    fixture.nativeElement.querySelector('.sticky-actions button').click();

    expect(navigate).toHaveBeenCalledWith(['/entrenar', 'mon']);
  });
});
