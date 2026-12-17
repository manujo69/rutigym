import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { MemoryRoutineRepository } from '../../../core/data/memory-routine.repository';
import { ROUTINE_REPOSITORY } from '../../../core/data/routine.repository';
import { RoutineStore } from '../../../core/routine-store';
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
      ],
    });

    store = TestBed.inject(RoutineStore);
    await store.init();
    fixture = TestBed.createComponent(ConfigComponent);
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
