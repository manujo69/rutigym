import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { MemoryRoutineRepository } from '../../../core/data/memory-routine.repository';
import { ROUTINE_REPOSITORY } from '../../../core/data/routine.repository';
import { RoutineStore } from '../../../core/routine-store';
import { ExerciseLogComponent } from './exercise-log.component';

@Component({ template: '' })
class PlaceholderComponent {}

describe('ExerciseLogComponent', () => {
  let fixture: ComponentFixture<ExerciseLogComponent>;
  let store: RoutineStore;
  let navigate: jasmine.Spy;

  function build(): void {
    fixture = TestBed.createComponent(ExerciseLogComponent);
    fixture.componentRef.setInput('day', 'mon');
    fixture.componentRef.setInput('exerciseId', 'core-plancha');
    fixture.detectChanges();
  }

  beforeEach(async () => {
    spyOn(window, 'fetch').and.resolveTo(new Response('<svg viewBox="0 0 10 10"></svg>'));

    TestBed.configureTestingModule({
      imports: [ExerciseLogComponent],
      providers: [
        provideRouter([]),
        { provide: ROUTINE_REPOSITORY, useClass: MemoryRoutineRepository },
      ],
    });

    store = TestBed.inject(RoutineStore);
    await store.init();
    store.savePlan(['mon']);
    store.addExercise('mon', 'core-plancha', 3);
    store.addExercise('mon', 'brazos-curl-barra', 2);
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  it('seeds every series with 10 reps and 20 kg', () => {
    build();

    const rows = fixture.nativeElement.querySelectorAll('.set');
    const values = [...rows[0].querySelectorAll('.set__value')].map((element: HTMLElement) =>
      element.textContent?.trim(),
    );

    expect(rows.length).toBe(3);
    expect(values).toEqual(['20', '10']);
  });

  it('marks a series as done in the store', () => {
    build();

    fixture.nativeElement.querySelector('.set__check').click();
    fixture.detectChanges();

    expect(store.progressFor('mon', 'core-plancha')).toEqual({ done: 1, total: 3 });
    expect(fixture.nativeElement.querySelector('.log__count').textContent).toContain('1/3');
  });

  it('lists the worked muscles of the exercise', () => {
    build();

    const items = [...fixture.nativeElement.querySelectorAll('.exercise-hero__tag li')].map(
      (item: HTMLElement) => item.textContent?.trim(),
    );

    expect(items).toEqual(['Abdominales', 'Oblicuos']);
  });

  it('shows the precise muscle names when the diagram lacks that muscle', () => {
    store.addExercise('mon', 'piernas-abduccion', 3);
    build();
    fixture.componentRef.setInput('exerciseId', 'piernas-abduccion');
    fixture.detectChanges();

    const items = [...fixture.nativeElement.querySelectorAll('.exercise-hero__tag li')].map(
      (item: HTMLElement) => item.textContent?.trim(),
    );

    expect(items).toEqual(['Glúteo medio', 'Tensor de la fascia lata']);
  });

  it('flags very narrow hero photos so they get left padding', () => {
    build();
    const img = fixture.nativeElement.querySelector('.exercise-hero img') as HTMLImageElement;
    Object.defineProperty(img, 'naturalWidth', { configurable: true, value: 418 });
    Object.defineProperty(img, 'naturalHeight', { configurable: true, value: 1000 });

    img.dispatchEvent(new Event('load'));
    fixture.detectChanges();

    expect(img.classList).toContain('exercise-hero__img--narrow');
  });

  it('flags very wide hero photos so they use the wider layout', () => {
    build();
    const img = fixture.nativeElement.querySelector('.exercise-hero img') as HTMLImageElement;
    Object.defineProperty(img, 'naturalWidth', { configurable: true, value: 1000 });
    Object.defineProperty(img, 'naturalHeight', { configurable: true, value: 377 });

    img.dispatchEvent(new Event('load'));
    fixture.detectChanges();

    expect(img.classList).toContain('exercise-hero__img--wide');
  });

  it('shows the female photo when the female model is selected', () => {
    build();
    const img = fixture.nativeElement.querySelector('.exercise-hero img') as HTMLImageElement;

    expect(img.getAttribute('src')).toBe('/exercises/core-plancha.webp');

    store.setImageModel('woman');
    fixture.detectChanges();

    expect(img.getAttribute('src')).toBe('/exercises/core-plancha-woman.webp');
  });


  it('translates the exercise and muscle names when the language changes', () => {
    build();

    store.setLanguage('en');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.log__name').textContent).toContain(
      'Abdominal plank',
    );
    const items = [...fixture.nativeElement.querySelectorAll('.exercise-hero__tag li')].map(
      (item: HTMLElement) => item.textContent?.trim(),
    );
    expect(items).toEqual(['Abdominals', 'Obliques']);
  });

  it('changes the kg of a series with the arrows', () => {
    build();

    const arrows = fixture.nativeElement.querySelectorAll('.set .set__arrow');
    arrows[1].click();
    fixture.detectChanges();

    expect(store.setsFor('mon', 'core-plancha')[0].kg).toBe(22.5);
  });

  it('copies a weight change to the following series', () => {
    build();

    const arrows = fixture.nativeElement.querySelectorAll('.set .set__arrow');
    arrows[1].click();
    fixture.detectChanges();

    expect(store.setsFor('mon', 'core-plancha').map((entry) => entry.kg)).toEqual([
      22.5, 22.5, 22.5,
    ]);
  });

  it('shows the series of the last session when the exercise is opened again', () => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 10, 16, 10, 0, 0)); // lunes 16
    store.syncWeek();
    store.saveSets('mon', 'core-plancha', [
      { reps: 20, kg: 0, done: true },
      { reps: 18, kg: 0, done: true },
      { reps: 16, kg: 0, done: true },
    ]);
    store.leaveRoutine('mon');

    // La semana siguiente el registro activo arranca de cero con los últimos valores.
    jasmine.clock().mockDate(new Date(2026, 10, 23, 10, 0, 0));
    store.syncWeek();
    jasmine.clock().uninstall();

    build();

    const rows = [...fixture.nativeElement.querySelectorAll('.set')] as HTMLElement[];
    const values = rows.map((row) =>
      [...row.querySelectorAll('.set__value')].map((element) => element.textContent?.trim()),
    );

    expect(values).toEqual([
      ['0', '20'],
      ['0', '18'],
      ['0', '16'],
    ]);
  });

  it('adds an extra series beyond the configured ones', () => {
    build();

    fixture.nativeElement.querySelector('.add-set').click();
    fixture.detectChanges();

    expect(store.setsFor('mon', 'core-plancha').length).toBe(4);
    expect(fixture.nativeElement.querySelectorAll('.set').length).toBe(4);
  });

  it('moves to the next exercise of the day', () => {
    build();

    fixture.nativeElement.querySelector('.log__actions .btn--primary').click();

    expect(navigate).toHaveBeenCalledWith(['/entrenar', 'mon', 'brazos-curl-barra']);
  });

  it('walks the whole routine in order, not just the first hop', () => {
    store.addExercise('mon', 'piernas-prensa', 1);
    store.addExercise('mon', 'core-rueda', 1);

    // Orden configurado: plancha, curl, prensa, rueda.
    for (const [current, expected] of [
      ['core-plancha', 'brazos-curl-barra'],
      ['brazos-curl-barra', 'piernas-prensa'],
      ['piernas-prensa', 'core-rueda'],
    ] as const) {
      fixture = TestBed.createComponent(ExerciseLogComponent);
      fixture.componentRef.setInput('day', 'mon');
      fixture.componentRef.setInput('exerciseId', current);
      fixture.detectChanges();

      navigate.calls.reset();
      fixture.nativeElement.querySelector('.log__actions .btn--primary').click();

      expect(navigate).toHaveBeenCalledWith(['/entrenar', 'mon', expected]);
    }

    fixture = TestBed.createComponent(ExerciseLogComponent);
    fixture.componentRef.setInput('day', 'mon');
    fixture.componentRef.setInput('exerciseId', 'core-rueda');
    fixture.detectChanges();

    navigate.calls.reset();
    fixture.nativeElement.querySelector('.log__actions .btn--primary').click();

    expect(navigate).toHaveBeenCalledWith(['/entrenar', 'mon']);
  });

  it('follows the custom routine order instead of grouping by muscle', () => {
    store.addExercise('mon', 'piernas-prensa', 1);
    store.moveExercise('mon', 'piernas-prensa', -1);
    store.moveExercise('mon', 'piernas-prensa', -1);
    // Orden: prensa, plancha, curl.
    const open = (exerciseId: string, button: '.btn--outline' | '.btn--primary') => {
      fixture = TestBed.createComponent(ExerciseLogComponent);
      fixture.componentRef.setInput('day', 'mon');
      fixture.componentRef.setInput('exerciseId', exerciseId);
      fixture.detectChanges();
      navigate.calls.reset();
      (fixture.nativeElement.querySelector(`.log__actions ${button}`) as HTMLButtonElement).click();
    };

    open('piernas-prensa', '.btn--primary');
    expect(navigate).toHaveBeenCalledWith(['/entrenar', 'mon', 'core-plancha']);

    open('core-plancha', '.btn--primary');
    expect(navigate).toHaveBeenCalledWith(['/entrenar', 'mon', 'brazos-curl-barra']);

    open('piernas-prensa', '.btn--outline');
    expect(navigate).toHaveBeenCalledWith(['/entrenar', 'mon']);
  });

  it('keeps moving forward with the real router reusing the screen', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [
            { path: 'entrenar/:day/:exerciseId', component: ExerciseLogComponent },
            { path: 'entrenar/:day', component: PlaceholderComponent },
          ],
          withComponentInputBinding(),
        ),
        { provide: ROUTINE_REPOSITORY, useClass: MemoryRoutineRepository },
      ],
    });
    const localStore = TestBed.inject(RoutineStore);
    await localStore.init();
    localStore.savePlan(['mon']);
    for (const id of ['core-plancha', 'brazos-curl-barra', 'piernas-prensa', 'core-rueda']) {
      localStore.addExercise('mon', id, 1);
    }

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/entrenar/mon/core-plancha');

    for (const expected of ['brazos-curl-barra', 'piernas-prensa', 'core-rueda']) {
      harness.detectChanges();
      (harness.routeNativeElement!.querySelector('.log__actions .btn--primary') as HTMLButtonElement).click();
      await harness.fixture.whenStable();
      expect(TestBed.inject(Router).url).toBe(`/entrenar/mon/${expected}`);
    }
  });

  it('goes back to the previous exercise and, from the first, to the routine', () => {
    const back = (): HTMLButtonElement =>
      fixture.nativeElement.querySelector('.log__actions .btn--outline') as HTMLButtonElement;

    fixture = TestBed.createComponent(ExerciseLogComponent);
    fixture.componentRef.setInput('day', 'mon');
    fixture.componentRef.setInput('exerciseId', 'brazos-curl-barra');
    fixture.detectChanges();

    back().click();
    expect(navigate).toHaveBeenCalledWith(['/entrenar', 'mon', 'core-plancha']);

    navigate.calls.reset();
    fixture = TestBed.createComponent(ExerciseLogComponent);
    fixture.componentRef.setInput('day', 'mon');
    fixture.componentRef.setInput('exerciseId', 'core-plancha');
    fixture.detectChanges();

    back().click();
    expect(navigate).toHaveBeenCalledWith(['/entrenar', 'mon']);
  });

  it('labels the two bottom buttons with their arrows', () => {
    build();

    const buttons = [...fixture.nativeElement.querySelectorAll('.log__actions .btn')].map(
      (button: HTMLElement) => button.textContent?.trim().replace(/\s+/g, ' '),
    );

    expect(buttons).toEqual(['< Anterior', 'Siguiente >']);
  });

  it('numbers the exercise inside the routine on the group line', () => {
    store.addExercise('mon', 'piernas-prensa', 1);

    fixture = TestBed.createComponent(ExerciseLogComponent);
    fixture.componentRef.setInput('day', 'mon');
    fixture.componentRef.setInput('exerciseId', 'brazos-curl-barra');
    fixture.detectChanges();

    // Orden configurado: plancha, curl, prensa.
    expect(fixture.nativeElement.querySelector('.log__eyebrow-row').textContent).toContain(
      '(2 de 3)',
    );
  });

  it('fits every series row in a narrow viewport without horizontal overflow', () => {
    build();

    const host = fixture.nativeElement as HTMLElement;
    host.style.display = 'block';

    // La serie activa (hecha) sobresale del padding: también tiene que entrar en la pantalla.
    (host.querySelector('.set__check') as HTMLButtonElement).click();
    fixture.detectChanges();

    for (const width of ['360px', '412px']) {
      host.style.width = width;
      fixture.detectChanges();

      const rows = [...host.querySelectorAll('.set')] as HTMLElement[];

      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect(row.scrollWidth)
          .withContext(`${width}: la fila de series desborda`)
          .toBeLessThanOrEqual(row.clientWidth + 1);
      }
      expect(host.scrollWidth)
        .withContext(`${width}: la página desborda a lo ancho`)
        .toBeLessThanOrEqual(host.clientWidth + 1);
    }
  });
});
