import { ComponentFixture, TestBed } from '@angular/core/testing';

import { MemoryRoutineRepository } from '../core/data/memory-routine.repository';
import { ROUTINE_REPOSITORY } from '../core/data/routine.repository';
import { ScrollTopButtonComponent } from './scroll-top-button.component';

describe('ScrollTopButtonComponent', () => {
  let fixture: ComponentFixture<ScrollTopButtonComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ScrollTopButtonComponent],
      providers: [{ provide: ROUTINE_REPOSITORY, useClass: MemoryRoutineRepository }],
    });
    fixture = TestBed.createComponent(ScrollTopButtonComponent);
    fixture.detectChanges();
  });

  it('only shows the button after the page scrolls', () => {
    const button = fixture.nativeElement.querySelector('.scroll-top') as HTMLButtonElement;
    expect(button.classList).not.toContain('scroll-top--visible');
    expect(button.getAttribute('tabindex')).toBe('-1');

    const scroll = spyOnProperty(window, 'scrollY', 'get').and.returnValue(240);
    window.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();

    expect(button.classList).toContain('scroll-top--visible');
    expect(button.getAttribute('tabindex')).toBeNull();

    scroll.and.returnValue(0);
    window.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    expect(button.classList).not.toContain('scroll-top--visible');
  });

  it('scrolls smoothly back to the top when pressed', () => {
    const scrollTo = spyOn(window, 'scrollTo');
    spyOnProperty(window, 'scrollY', 'get').and.returnValue(240);
    window.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('.scroll-top') as HTMLButtonElement).click();

    expect(scrollTo as jasmine.Spy).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
  });
});
