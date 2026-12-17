import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { MemoryRoutineRepository } from '../../../core/data/memory-routine.repository';
import { ROUTINE_REPOSITORY } from '../../../core/data/routine.repository';
import { RoutineStore } from '../../../core/routine-store';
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

  it('shows the empty plan state and the three actions', () => {
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;

    expect(text).toContain('Todavía sin configurar');
    expect(fixture.nativeElement.querySelectorAll('.home__actions a').length).toBe(3);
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

  it('shows the configured days when a plan exists', async () => {
    store.savePlan(['mon', 'wed', 'fri']);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.home__plan-days').textContent).toContain(
      'LUNES, MIÉRCOLES y VIERNES',
    );
  });
});
