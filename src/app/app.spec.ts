import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { App } from './app';
import { MemoryRoutineRepository } from './core/data/memory-routine.repository';
import { ROUTINE_REPOSITORY } from './core/data/routine.repository';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        { provide: ROUTINE_REPOSITORY, useClass: MemoryRoutineRepository },
      ],
    }).compileComponents();
  });

  it('renders the application frame with the router outlet', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    const frame = fixture.nativeElement.querySelector('.app-frame');

    expect(frame).not.toBeNull();
    expect(frame.querySelector('router-outlet')).not.toBeNull();
  });
});
