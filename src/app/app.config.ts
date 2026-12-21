import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
  provideZoneChangeDetection,
} from '@angular/core';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';

import { routes } from './app.routes';
import { AuthService } from './core/auth/auth.service';
import { SupabaseClientService } from './core/auth/supabase-client.service';
import { ROUTINE_REPOSITORY } from './core/data/routine.repository';
import { SqliteRoutineRepository } from './core/data/sqlite-routine.repository';
import { RoutineStore } from './core/routine-store';
import { SYNC_REMOTE, SupabaseSyncRemote } from './core/sync/sync-remote';
import { SyncService } from './core/sync/sync.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(
      routes,
      withComponentInputBinding(),
      // Cada pantalla arranca arriba: sin esto el scroll de la anterior se arrastra.
      withInMemoryScrolling({ scrollPositionRestoration: 'top' }),
    ),
    { provide: ROUTINE_REPOSITORY, useClass: SqliteRoutineRepository },
    {
      provide: SYNC_REMOTE,
      useFactory: () => new SupabaseSyncRemote(inject(SupabaseClientService)),
    },
    // Hydrates the store from SQLite before the first render.
    provideAppInitializer(() => inject(RoutineStore).init()),
    // Restores the optional cloud session; never blocks the app when it fails or is offline.
    provideAppInitializer(() => inject(AuthService).init()),
    // Wires sync triggers after hydration and auth; the first sync runs in the background.
    provideAppInitializer(() => inject(SyncService).init()),
  ],
};
