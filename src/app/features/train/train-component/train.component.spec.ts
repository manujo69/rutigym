import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Router, provideRouter } from '@angular/router';

import { MemoryRoutineRepository } from '../../../core/data/memory-routine.repository';
import { ROUTINE_REPOSITORY } from '../../../core/data/routine.repository';
import { RoutineStore } from '../../../core/routine-store';
import { StepCounterService } from '../../../core/step-counter.service';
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

  it('centers the step counter between the list and the start button', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [TrainComponent],
      providers: [
        provideRouter([]),
        { provide: ROUTINE_REPOSITORY, useClass: MemoryRoutineRepository },
        {
          provide: StepCounterService,
          useValue: {
            steps: signal(4321),
            denied: signal(false),
            supported: true,
            start: async () => undefined,
            stop: async () => undefined,
          },
        },
      ],
    });

    const localStore = TestBed.inject(RoutineStore);
    await localStore.init();
    localStore.savePlan(['mon']);

    fixture = TestBed.createComponent(TrainComponent);
    fixture.detectChanges();

    const counter = fixture.nativeElement.querySelector('.train__steps');
    expect(counter).not.toBeNull();
    expect(counter.textContent).toContain('4321');
    expect(counter.textContent).toContain('Pasos hoy');
  });

  it('falls back to the last saved step count when the sensor is unavailable', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [TrainComponent],
      providers: [
        provideRouter([]),
        { provide: ROUTINE_REPOSITORY, useClass: MemoryRoutineRepository },
        {
          provide: StepCounterService,
          useValue: {
            steps: signal(null),
            denied: signal(false),
            supported: false,
            start: async () => undefined,
            stop: async () => undefined,
          },
        },
      ],
    });

    const localStore = TestBed.inject(RoutineStore);
    await localStore.init();
    localStore.savePlan(['mon']);
    localStore.saveTodaySteps(1234);

    fixture = TestBed.createComponent(TrainComponent);
    fixture.detectChanges();

    const counter = fixture.nativeElement.querySelector('.train__steps');
    expect(counter).not.toBeNull();
    expect(counter.textContent).toContain('1234');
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
