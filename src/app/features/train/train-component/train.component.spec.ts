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

  it('turns on the day that can be trained today and only that one', async () => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 10, 16, 10, 0, 0)); // lunes 16

    store.savePlan(['mon', 'wed']);
    fixture = TestBed.createComponent(TrainComponent);
    fixture.detectChanges();

    const rows = [...fixture.nativeElement.querySelectorAll('.day-row')] as HTMLButtonElement[];
    const monday = rows.find((row) => row.textContent?.includes('LUNES')) as HTMLButtonElement;
    const wednesday = rows.find((row) => row.textContent?.includes('MIÉRCOLES')) as HTMLButtonElement;

    expect(monday.disabled).toBeFalse();
    expect(wednesday.disabled).toBeTrue();
    expect(fixture.nativeElement.querySelector('.day-row--on')?.textContent).toContain('LUNES');

    fixture.nativeElement.querySelector('.sticky-actions button').click();

    jasmine.clock().uninstall();
    expect(navigate).toHaveBeenCalledWith(['/entrenar', 'mon']);
  });
});
