import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { I18nService } from '../../../core/i18n.service';
import { toIsoDate } from '../../../core/models';
import { setVolume } from '../../../core/session-stats';
import { RoutineStore } from '../../../core/routine-store';
import { StepCounterService } from '../../../core/step-counter.service';
import { ImageModelSelectorComponent } from '../../config/image-model-selector-component/image-model-selector.component';
import { LanguageSelectorComponent } from '../../config/language-selector-component/language-selector.component';
import { ModalComponent } from '../../../shared/modal-component/modal.component';

const RING_RADIUS = 32;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-home',
  imports: [RouterLink, ModalComponent, ImageModelSelectorComponent, LanguageSelectorComponent],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class HomeComponent {
  protected readonly store = inject(RoutineStore);
  private readonly stepsCounter = inject(StepCounterService);
  protected readonly i18n = inject(I18nService);
  protected readonly imageModelOpen = signal(false);
  protected readonly languageOpen = signal(false);
  protected readonly modalTop = signal(20);
  private readonly hero = viewChild<ElementRef<HTMLElement>>('hero');
  protected readonly languageLabel = computed(
    () => this.i18n.languages.find((item) => item.id === this.store.language())?.label ?? '',
  );
  protected readonly heroDays = computed(() => {
    const days = this.store.days();
    return days.length > 0 ? this.i18n.formatShortDays(days) : this.i18n.t('Semana a la vista');
  });
  protected readonly heroSummary = computed(() =>
    this.store.hasPlan()
      ? this.i18n.t('{e} ejercicios · {s} series esta semana', {
          e: this.store.totalExercises(),
          s: this.store.totalSeries(),
        })
      : this.i18n.t('Planifica tus días, elige tus series y registra cada repetición.'),
  );
  protected readonly todayDayName = computed(() => this.i18n.dayName(this.store.today()));
  protected readonly todayProgress = computed(() => {
    const day = this.store.today();
    const { done, total } = this.store.dayProgressFor(day);
    let volume = 0;
    for (const planned of this.store.routinesFor(day)) {
      for (const entry of this.store.setsFor(day, planned.exerciseId)) {
        if (entry.done) {
          volume += setVolume(entry.kg, entry.reps);
        }
      }
    }
    // Live sensor reading when available; otherwise the last saved value.
    const steps = this.stepsCounter.steps() ?? this.store.stepsOn(toIsoDate(new Date()));
    return {
      done,
      total,
      volume,
      steps,
      percent: total === 0 ? 0 : Math.round((done / total) * 100),
    };
  });
  protected readonly ringCircumference = Number(RING_CIRCUMFERENCE.toFixed(2));
  protected readonly ringDashOffset = computed(() =>
    Number((RING_CIRCUMFERENCE * (1 - this.todayProgress().percent / 100)).toFixed(2)),
  );

  protected formatVolume(value: number): string {
    return `${new Intl.NumberFormat(this.i18n.locale(), {
      maximumFractionDigits: 1,
      useGrouping: true,
    }).format(value)} kg`;
  }

  protected formatSteps(value: number | null): string {
    return value === null ? '—' : new Intl.NumberFormat(this.i18n.locale(), { useGrouping: true }).format(value);
  }

  protected openImageModel(): void {
    this.modalTop.set(this.heroTop());
    this.imageModelOpen.set(true);
  }

  protected openLanguage(): void {
    this.modalTop.set(this.heroTop());
    this.languageOpen.set(true);
  }

  private heroTop(): number {
    const element = this.hero()?.nativeElement;
    return element ? Math.max(20, Math.round(element.getBoundingClientRect().top)) : 20;
  }
}
