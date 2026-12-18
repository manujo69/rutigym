import { ComponentFixture, TestBed } from '@angular/core/testing';

import { MemoryRoutineRepository } from '../../../core/data/memory-routine.repository';
import { ROUTINE_REPOSITORY } from '../../../core/data/routine.repository';
import { RoutineStore } from '../../../core/routine-store';
import { ExerciseStatsComponent } from './exercise-stats.component';

describe('ExerciseStatsComponent', () => {
  let fixture: ComponentFixture<ExerciseStatsComponent>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [ExerciseStatsComponent],
      providers: [{ provide: ROUTINE_REPOSITORY, useClass: MemoryRoutineRepository }],
    });
    await TestBed.inject(RoutineStore).init();
    fixture = TestBed.createComponent(ExerciseStatsComponent);
    fixture.componentRef.setInput('exerciseId', 'core-plancha');
    fixture.detectChanges();
  });

  it('keeps the title and metrics fixed while the chart and history scroll', () => {
    const fixed = fixture.nativeElement.querySelector('.sheet__fixed') as HTMLElement;
    const scroll = fixture.nativeElement.querySelector('.sheet__scroll') as HTMLElement;

    expect(fixed.querySelector('.sheet__name')).not.toBeNull();
    expect(fixed.querySelectorAll('.metric').length).toBe(3);
    expect(fixed.querySelector('.chart')).toBeNull();
    expect(scroll.querySelector('.chart')).not.toBeNull();
    expect(scroll.querySelector('.history')).not.toBeNull();
  });

  it('emits closed when the close button is pressed', () => {
    let closed = false;
    fixture.componentInstance.closed.subscribe(() => (closed = true));

    (fixture.nativeElement.querySelector('.close') as HTMLButtonElement).click();

    expect(closed).toBeTrue();
  });
});
