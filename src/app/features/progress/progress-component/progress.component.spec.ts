import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { MemoryRoutineRepository } from '../../../core/data/memory-routine.repository';
import { ROUTINE_REPOSITORY } from '../../../core/data/routine.repository';
import { RoutineStore } from '../../../core/routine-store';
import { ProgressComponent } from './progress.component';

describe('ProgressComponent', () => {
  let fixture: ComponentFixture<ProgressComponent>;
  let store: RoutineStore;

  // La pantalla arranca en la semana de hoy: se fija el reloj para que los
  // días de los tests caigan siempre en esa semana.
  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 10, 17, 10, 0, 0));
  });

  afterEach(() => {
    jasmine.clock().uninstall();
  });

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [ProgressComponent],
      providers: [
        provideRouter([]),
        { provide: ROUTINE_REPOSITORY, useClass: MemoryRoutineRepository },
      ],
    });

    store = TestBed.inject(RoutineStore);
    await store.init();
    fixture = TestBed.createComponent(ProgressComponent);
    fixture.detectChanges();
  });

  it('renders the seven weekdays with their initials', () => {
    const letters = [...fixture.nativeElement.querySelectorAll('.week__letter')].map(
      (element: HTMLElement) => element.textContent?.trim(),
    );

    expect(letters).toEqual(['L', 'M', 'X', 'J', 'V', 'S', 'D']);
  });

  it('shows the steps of every day of the week, even without training', () => {
    store.saveTodaySteps(12480);
    fixture.detectChanges();

    const values = [...fixture.nativeElement.querySelectorAll('.steps__value')].map(
      (element: HTMLElement) => element.textContent?.trim(),
    );
    const goal = fixture.nativeElement.querySelector('.steps__goal').textContent;

    expect(values.length).toBe(7);
    expect(values[1]).toBe('12.480');
    expect(values[0]).toBe('—');
    expect(goal).toContain('10.000');
  });

  it('paints the best day of the week green when it is not the monthly record', () => {
    store.saveTodaySteps(5000, new Date(2026, 10, 16, 10, 0, 0));
    store.saveTodaySteps(8000, new Date(2026, 10, 17, 10, 0, 0));
    store.saveTodaySteps(9000, new Date(2026, 10, 27, 10, 0, 0));
    fixture.detectChanges();

    const fills = [...fixture.nativeElement.querySelectorAll('.steps__fill')];

    expect(fills.length).toBe(7);
    expect(fills[1].classList).toContain('steps__fill--best');
    expect(fills[1].classList).not.toContain('steps__fill--record');
    expect(fills[0].classList).not.toContain('steps__fill--best');
  });

  it('paints the best day orange when it is the monthly record', () => {
    store.saveTodaySteps(9000, new Date(2026, 10, 17, 10, 0, 0));
    store.saveTodaySteps(8000, new Date(2026, 10, 27, 10, 0, 0));
    fixture.detectChanges();

    const fills = [...fixture.nativeElement.querySelectorAll('.steps__fill')];

    expect(fills[1].classList).toContain('steps__fill--record');
    expect(fills[1].classList).not.toContain('steps__fill--best');
  });

  it('shows the meaning of the green day when it is tapped', () => {
    store.saveTodaySteps(8000, new Date(2026, 10, 17, 10, 0, 0));
    store.saveTodaySteps(5000, new Date(2026, 10, 16, 10, 0, 0));
    store.saveTodaySteps(9000, new Date(2026, 10, 27, 10, 0, 0));
    fixture.detectChanges();

    const days = [...fixture.nativeElement.querySelectorAll('.steps__day')];
    expect(days[0].disabled).toBeTrue();
    expect(days[1].disabled).toBeFalse();

    days[1].click();
    fixture.detectChanges();

    const legend = fixture.nativeElement.querySelector('.steps__legend');
    expect(legend.textContent).toContain('Verde');
    expect(legend.textContent).toContain('semana');
    expect(getComputedStyle(legend).textAlign).toBe('center');
  });

  it('shows the meaning of the orange day when it is tapped', () => {
    store.saveTodaySteps(9000, new Date(2026, 10, 17, 10, 0, 0));
    store.saveTodaySteps(8000, new Date(2026, 10, 27, 10, 0, 0));
    fixture.detectChanges();

    const days = [...fixture.nativeElement.querySelectorAll('.steps__day')];
    days[1].click();
    fixture.detectChanges();

    const legend = fixture.nativeElement.querySelector('.steps__legend');
    expect(legend.textContent).toContain('Naranja');
    expect(legend.textContent).toContain('mes');
  });

  it('hides the legend after three seconds and ignores taps meanwhile', () => {
    store.saveTodaySteps(8000, new Date(2026, 10, 17, 10, 0, 0));
    store.saveTodaySteps(9000, new Date(2026, 10, 27, 10, 0, 0));
    fixture.detectChanges();

    const steps = fixture.nativeElement.querySelector('.steps');
    const days = [...fixture.nativeElement.querySelectorAll('.steps__day')];
    let bubbled = 0;
    steps.addEventListener('click', () => (bubbled += 1));

    days[1].click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.steps__legend')).not.toBeNull();

    // A los 2 s una pulsación nueva no la oculta ni reinicia el contador.
    jasmine.clock().tick(2000);
    days[1].click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.steps__legend')).not.toBeNull();

    jasmine.clock().tick(1000);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.steps__legend')).toBeNull();
    expect(bubbled).toBe(0);
  });

  it('shows the detail of the last finished day under the week strip', () => {
    store.savePlan(['mon']);
    store.addExercise('mon', 'core-plancha', 1);
    store.saveSets('mon', 'core-plancha', [{ reps: 12, kg: 0, done: true }]);
    store.finishDay('mon');
    fixture.detectChanges();

    const exercise = fixture.nativeElement.querySelector('.exercise');

    expect(exercise).not.toBeNull();
    expect(exercise.textContent).toContain('Plancha abdominal');
    expect(exercise.textContent).toContain('12 reps');
  });

  it('changes the detail when another day of the week is selected', () => {
    store.savePlan(['mon', 'wed']);
    store.addExercise('mon', 'core-plancha', 1);
    store.addExercise('wed', 'piernas-prensa', 1);
    store.saveSets('mon', 'core-plancha', [{ reps: 12, kg: 0, done: true }]);
    store.saveSets('wed', 'piernas-prensa', [{ reps: 10, kg: 80, done: true }]);
    store.finishDay('mon', new Date(2026, 10, 16));
    store.finishDay('wed', new Date(2026, 10, 18));
    fixture.detectChanges();

    // Por defecto, el último día con sesión.
    expect(fixture.nativeElement.querySelector('.exercise').textContent).toContain('Prensa de piernas');

    const monday = [...fixture.nativeElement.querySelectorAll('.week__tile')][0] as HTMLButtonElement;
    monday.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.exercise').textContent).toContain('Plancha abdominal');
  });

  it('titles the day with its date, without the routine when they match', () => {
    store.clearDemoSessions();
    store.savePlan(['mon']);
    store.addExercise('mon', 'core-plancha', 1);
    store.saveSets('mon', 'core-plancha', [{ reps: 12, kg: 0, done: true }]);
    store.finishDay('mon', new Date(2026, 10, 16));
    fixture.detectChanges();

    const head = fixture.nativeElement.querySelector('.detail__head').textContent;

    expect(head).toContain('LUNES, 16 NOV');
    expect(head).not.toContain('Rutina del');
  });

  it('notes the routine when the day does not match the date', () => {
    store.clearDemoSessions();
    store.savePlan(['mon']);
    store.addExercise('mon', 'core-plancha', 1);
    store.saveSets('mon', 'core-plancha', [{ reps: 12, kg: 0, done: true }]);
    store.finishDay('mon', new Date(2026, 10, 19));
    fixture.detectChanges();

    const head = fixture.nativeElement.querySelector('.detail__head').textContent;
    const routine = fixture.nativeElement.querySelector('.summary__routine').textContent;

    expect(head).toContain('JUEVES, 19 NOV');
    expect(routine).toContain('Rutina del Lunes');
  });

  it('stacks both routines when two are finished the same day', () => {
    store.clearDemoSessions();
    store.savePlan(['mon', 'wed']);
    store.addExercise('mon', 'core-plancha', 1);
    store.addExercise('wed', 'piernas-prensa', 1);
    store.saveSets('mon', 'core-plancha', [{ reps: 12, kg: 0, done: true }]);
    store.finishDay('mon', new Date(2026, 10, 18));
    store.saveSets('wed', 'piernas-prensa', [{ reps: 10, kg: 70, done: true }]);
    store.finishDay('wed', new Date(2026, 10, 18));
    fixture.detectChanges();

    const blocks = fixture.nativeElement.querySelectorAll('.detail__session');
    const text = [...blocks].map((block: HTMLElement) => block.textContent).join(' ');

    expect(blocks.length).toBe(2);
    expect(text).toContain('Plancha abdominal');
    expect(text).toContain('Prensa de piernas');
    expect(text).toContain('Rutina del Lunes');
    expect(text).toContain('Rutina del Miércoles');
  });

  it('loads the week of the date chosen in the calendar', () => {
    store.clearDemoSessions();
    store.savePlan(['wed']);
    store.addExercise('wed', 'piernas-prensa', 1);
    store.saveSets('wed', 'piernas-prensa', [{ reps: 10, kg: 70, done: true }]);
    store.finishDay('wed', new Date(2026, 10, 11));
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Aún no hay sesiones esta semana');

    (fixture.nativeElement.querySelector('.week-picker') as HTMLButtonElement).click();
    fixture.detectChanges();

    const target = [...fixture.nativeElement.querySelectorAll('.day')].find(
      (element: HTMLElement) => element.textContent?.trim() === '11',
    ) as HTMLButtonElement;
    target.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.detail__head').textContent).toContain(
      'MIÉRCOLES, 11 NOV',
    );
    expect(fixture.nativeElement.querySelector('.exercise').textContent).toContain(
      'Prensa de piernas',
    );
  });

  it('seeds the demo history and lets the user remove it', () => {
    expect(fixture.nativeElement.querySelectorAll('.week__tile--done').length).toBeGreaterThan(0);
    expect(fixture.nativeElement.querySelector('.progress__demo')).not.toBeNull();

    fixture.nativeElement.querySelector('.progress__demo .btn--link').click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.progress__demo')).toBeNull();
    expect(store.sessions().length).toBe(0);
    expect(fixture.nativeElement.textContent).toContain('Aún no hay sesiones esta semana');
  });
});
