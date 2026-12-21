import { Component, OnDestroy, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { StepCounterService } from './core/step-counter.service';
import { ThemeService } from './core/theme.service';
import { ScrollTopButtonComponent } from './shared/scroll-top-button.component';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ScrollTopButtonComponent],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App implements OnDestroy {
  private readonly stepsCounter = inject(StepCounterService);

  constructor() {
    // Aplica el tema guardado antes de pintar las pantallas.
    inject(ThemeService);
    // El sensor corre mientras la app está abierta: así se registra el día
    // aunque solo se entre a mirar Progreso.
    void this.stepsCounter.start();
  }

  ngOnDestroy(): void {
    void this.stepsCounter.stop();
  }
}
