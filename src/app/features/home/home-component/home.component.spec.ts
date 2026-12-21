import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { MemoryRoutineRepository } from '../../../core/data/memory-routine.repository';
import { ROUTINE_REPOSITORY } from '../../../core/data/routine.repository';
import { RoutineStore } from '../../../core/routine-store';
import { StepCounterService } from '../../../core/step-counter.service';
import { HomeComponent } from './home.component';

describe('HomeComponent', () => {
  let fixture: ComponentFixture<HomeComponent>;
  let store: RoutineStore;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [HomeComponent],
      providers: [
        provideRouter([]),
        { provide: ROUTINE_REPOSITORY, useClass: MemoryRoutineRepository },
      ],
    });

    store = TestBed.inject(RoutineStore);
    await store.init();
    fixture = TestBed.createComponent(HomeComponent);
  });

  it('shows the live step count from the counter when it is available', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [HomeComponent],
      providers: [
        provideRouter([]),
        { provide: ROUTINE_REPOSITORY, useClass: MemoryRoutineRepository },
        {
          provide: StepCounterService,
          useValue: { steps: signal(999), denied: signal(false), supported: true },
        },
      ],
    });
    const localStore = TestBed.inject(RoutineStore);
    await localStore.init();
    fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();

    const cell = fixture.nativeElement.querySelector('.home__today-row--steps dd') as HTMLElement;
    expect(cell.textContent).toContain('999');
  });

  it('shows the hero summary, call to action and secondary actions', () => {
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;

    expect(text).toContain('Planifica tus días, elige tus series y registra cada repetición.');
    expect(fixture.nativeElement.querySelector('.home__cta').getAttribute('href')).toBe('/entrenar');
    expect(fixture.nativeElement.querySelectorAll('.home__actions a').length).toBe(2);
  });

  it('summarizes today progress in the module below the hero', () => {
    const today = store.today();
    store.savePlan([today]);
    store.addExercise(today, 'core-plancha', 2);
    store.saveSets(today, 'core-plancha', [
      { reps: 10, kg: 20, done: true },
      { reps: 10, kg: 20, done: false },
    ]);
    store.saveTodaySteps(9860);
    fixture.detectChanges();

    const card = fixture.nativeElement.querySelector('.home__today') as HTMLElement;
    expect((card.querySelector('.home__today-title') as HTMLElement).textContent).toContain(
      'Progreso de hoy',
    );
    const values = [...card.querySelectorAll('.home__today-row dd')].map((el) =>
      (el as HTMLElement).textContent?.trim(),
    );
    expect(values).toEqual(['1 / 2', '200 kg', '9.860']);
    expect((card.querySelector('.home__today-ring') as HTMLElement).textContent).toContain('50%');
  });

  it('opens the image model dialog and closes it on any pick', () => {
    fixture.detectChanges();
    const tools = [...fixture.nativeElement.querySelectorAll('.home__tool')] as HTMLButtonElement[];

    expect(tools.length).toBe(2);
    tools[0].click();
    fixture.detectChanges();

    let modal = fixture.nativeElement.querySelector('app-modal');
    expect(modal).not.toBeNull();
    let options = modal.querySelectorAll('.option-grid__option') as NodeListOf<HTMLButtonElement>;
    expect(options.length).toBe(2);

    // Picking the already active option also closes the dialog.
    options[0].click();
    fixture.detectChanges();
    expect(store.imageModel()).toBe('man');
    expect(fixture.nativeElement.querySelector('app-modal')).toBeNull();

    tools[0].click();
    fixture.detectChanges();
    modal = fixture.nativeElement.querySelector('app-modal');
    options = modal.querySelectorAll('.option-grid__option') as NodeListOf<HTMLButtonElement>;
    options[1].click();
    fixture.detectChanges();

    expect(store.imageModel()).toBe('woman');
    expect(fixture.nativeElement.querySelector('app-modal')).toBeNull();
  });

  it('opens the language dialog and closes it on any pick', () => {
    fixture.detectChanges();
    const tools = [...fixture.nativeElement.querySelectorAll('.home__tool')] as HTMLButtonElement[];

    tools[1].click();
    fixture.detectChanges();

    let modal = fixture.nativeElement.querySelector('app-modal');
    expect(modal).not.toBeNull();
    let options = modal.querySelectorAll('.option-grid__option') as NodeListOf<HTMLButtonElement>;
    expect(options.length).toBe(5);

    // Picking the already active language also closes the dialog.
    options[0].click();
    fixture.detectChanges();
    expect(store.language()).toBe('es');
    expect(fixture.nativeElement.querySelector('app-modal')).toBeNull();

    tools[1].click();
    fixture.detectChanges();
    modal = fixture.nativeElement.querySelector('app-modal');
    options = modal.querySelectorAll('.option-grid__option') as NodeListOf<HTMLButtonElement>;
    options[1].click();
    fixture.detectChanges();

    expect(store.language()).toBe('en');
    expect(fixture.nativeElement.querySelector('app-modal')).toBeNull();
  });

  it('shows the configured days and totals when a plan exists', async () => {
    store.savePlan(['mon', 'wed', 'fri']);
    store.addExercise('mon', 'core-plancha', 2);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.home__eyebrow').textContent).toContain(
      'LUN · MIÉ · VIE',
    );
    expect(fixture.nativeElement.querySelector('.home__subtitle').textContent).toContain(
      '1 ejercicios · 2 series esta semana',
    );
  });
});
