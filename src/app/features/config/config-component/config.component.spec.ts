import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { MemoryRoutineRepository } from '../../../core/data/memory-routine.repository';
import { ROUTINE_REPOSITORY } from '../../../core/data/routine.repository';
import { RoutineStore } from '../../../core/routine-store';
import { SYNC_REMOTE } from '../../../core/sync/sync-remote';
import { ConfigComponent } from './config.component';

describe('ConfigComponent', () => {
  let fixture: ComponentFixture<ConfigComponent>;
  let store: RoutineStore;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [ConfigComponent],
      providers: [
        provideRouter([]),
        { provide: ROUTINE_REPOSITORY, useClass: MemoryRoutineRepository },
        {
          provide: SYNC_REMOTE,
          useValue: { push: () => Promise.resolve(), pull: () => Promise.resolve([]) },
        },
      ],
    });

    store = TestBed.inject(RoutineStore);
    await store.init();
    fixture = TestBed.createComponent(ConfigComponent);
  });

  it('sticks and collapses the header with the scroll progress', () => {
    fixture.detectChanges();
    const header = fixture.nativeElement.querySelector('.topbar') as HTMLElement;
    expect(header.querySelector('.topbar__content .topbar__title')).not.toBeNull();
    const backLink = header.querySelector('a.topbar__bar') as HTMLAnchorElement;
    expect(backLink).not.toBeNull();
    expect(backLink.getAttribute('href')).toBe('/');

    const scroll = spyOnProperty(window, 'scrollY', 'get').and.returnValue(32);
    window.dispatchEvent(new Event('scroll'));
    expect(Number(header.style.getPropertyValue('--header-progress'))).toBeCloseTo(0.5, 2);
    expect(header.classList).not.toContain('is-compact');

    scroll.and.returnValue(64);
    window.dispatchEvent(new Event('scroll'));
    expect(Number(header.style.getPropertyValue('--header-progress'))).toBe(1);
    expect(header.classList).toContain('is-compact');
  });

  it('offers EMPEZAR when there is no plan', () => {
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Sin configurar');
    expect(fixture.nativeElement.querySelector('.btn--primary').textContent).toContain('Empezar');
  });

  it('asks for confirmation before clearing the plan', async () => {
    store.savePlan(['mon', 'wed']);
    fixture.detectChanges();

    const danger = fixture.nativeElement.querySelector('.btn--danger');
    danger.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.config__confirm')).not.toBeNull();

    fixture.nativeElement.querySelector('.config__confirm-actions .btn--danger').click();
    fixture.detectChanges();

    expect(store.hasPlan()).toBeFalse();
  });

  it('lets choosing the images model and persists it', async () => {
    fixture.detectChanges();

    const options = fixture.nativeElement.querySelectorAll(
      '.option-grid:not(.option-grid--language) .option-grid__option',
    ) as NodeListOf<HTMLButtonElement>;
    options[1].click();
    fixture.detectChanges();

    expect(store.imageModel()).toBe('woman');
    expect(options[1].getAttribute('aria-pressed')).toBe('true');
    const snapshot = await TestBed.inject(ROUTINE_REPOSITORY).load();
    expect(snapshot.meta['image_model']).toBe('woman');
  });


  it('lets choosing the theme and persists it', async () => {
    fixture.detectChanges();

    const options = [
      ...fixture.nativeElement.querySelectorAll('.option-grid--theme .option-grid__option'),
    ] as HTMLButtonElement[];
    expect(options.length).toBe(3);
    expect(options[1].getAttribute('aria-pressed')).toBe('true');

    options[2].click();
    fixture.detectChanges();

    expect(store.theme()).toBe('dark');
    expect(options[2].getAttribute('aria-pressed')).toBe('true');
    const snapshot = await TestBed.inject(ROUTINE_REPOSITORY).load();
    expect(snapshot.meta['theme']).toBe('dark');
  });

  it('lets choosing the language and persists it', async () => {
    fixture.detectChanges();

    const options = [
      ...fixture.nativeElement.querySelectorAll('.option-grid--language .option-grid__option'),
    ] as HTMLButtonElement[];
    expect(options.length).toBe(5);
    options[1].click();
    fixture.detectChanges();

    expect(store.language()).toBe('en');
    expect(options[1].getAttribute('aria-pressed')).toBe('true');
    const snapshot = await TestBed.inject(ROUTINE_REPOSITORY).load();
    expect(snapshot.meta['language']).toBe('en');
  });


  it('lets setting a daily step goal with a minimum of 1000', async () => {
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('.steps-goal__input') as HTMLInputElement;
    expect(input.value).toBe('10000');

    input.value = '500';
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(store.stepsGoal()).toBe(1000);
    expect(input.value).toBe('1000');
    let snapshot = await TestBed.inject(ROUTINE_REPOSITORY).load();
    expect(snapshot.meta['steps_goal']).toBe('1000');

    input.value = '12500';
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(store.stepsGoal()).toBe(12500);
    snapshot = await TestBed.inject(ROUTINE_REPOSITORY).load();
    expect(snapshot.meta['steps_goal']).toBe('12500');
  });

  it('cancels the confirmation without touching the plan', async () => {
    store.savePlan(['mon']);
    fixture.detectChanges();

    fixture.nativeElement.querySelector('.btn--danger').click();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.config__confirm-actions .btn--ghost').click();
    fixture.detectChanges();

    expect(store.hasPlan()).toBeTrue();
    expect(fixture.nativeElement.querySelector('.config__confirm')).toBeNull();
  });
});
