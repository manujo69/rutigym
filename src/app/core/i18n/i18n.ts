import type { DayKey, ExerciseGroup } from '../models';
import { CA } from './ca';
import { EN } from './en';
import { EU } from './eu';
import { GL } from './gl';

export type Language = 'es' | 'en' | 'ca' | 'gl' | 'eu';

export type TranslationParams = Readonly<Record<string, string | number>>;

export type TranslationMap = Readonly<Record<string, string>>;

export const LANGUAGES: readonly { readonly id: Language; readonly label: string }[] = [
  { id: 'es', label: 'Español' },
  { id: 'en', label: 'English' },
  { id: 'ca', label: 'Català' },
  { id: 'gl', label: 'Galego' },
  { id: 'eu', label: 'Euskara' },
];

export const LOCALES: Readonly<Record<Language, string>> = {
  es: 'es-ES',
  en: 'en-GB',
  ca: 'ca-ES',
  gl: 'gl-ES',
  eu: 'eu-ES',
};

const DAY_LETTERS: Readonly<Record<Language, Readonly<Record<DayKey, string>>>> = {
  es: { mon: 'L', tue: 'M', wed: 'X', thu: 'J', fri: 'V', sat: 'S', sun: 'D' },
  en: { mon: 'Mo', tue: 'Tu', wed: 'We', thu: 'Th', fri: 'Fr', sat: 'Sa', sun: 'Su' },
  ca: { mon: 'Dl', tue: 'Dt', wed: 'Dc', thu: 'Dj', fri: 'Dv', sat: 'Ds', sun: 'Dg' },
  gl: { mon: 'L', tue: 'M', wed: 'Mé', thu: 'X', fri: 'V', sat: 'S', sun: 'D' },
  eu: { mon: 'Al', tue: 'Ar', wed: 'Az', thu: 'Og', fri: 'Ol', sat: 'Lr', sun: 'Ig' },
};

const DAY_NAMES: Readonly<Record<Language, Readonly<Record<DayKey, string>>>> = {
  es: {
    mon: 'LUNES',
    tue: 'MARTES',
    wed: 'MIÉRCOLES',
    thu: 'JUEVES',
    fri: 'VIERNES',
    sat: 'SÁBADO',
    sun: 'DOMINGO',
  },
  en: {
    mon: 'MONDAY',
    tue: 'TUESDAY',
    wed: 'WEDNESDAY',
    thu: 'THURSDAY',
    fri: 'FRIDAY',
    sat: 'SATURDAY',
    sun: 'SUNDAY',
  },
  ca: {
    mon: 'DILLUNS',
    tue: 'DIMARTS',
    wed: 'DIMECRES',
    thu: 'DIJOUS',
    fri: 'DIVENDRES',
    sat: 'DISSABTE',
    sun: 'DIUMENGE',
  },
  gl: {
    mon: 'LUNS',
    tue: 'MARTES',
    wed: 'MÉRCORES',
    thu: 'XOVES',
    fri: 'VENRES',
    sat: 'SÁBADO',
    sun: 'DOMINGO',
  },
  eu: {
    mon: 'ASTELEHENA',
    tue: 'ASTEARTEA',
    wed: 'ASTEAZKENA',
    thu: 'OSTEGUNA',
    fri: 'OSTIRALA',
    sat: 'LARUNBATA',
    sun: 'IGANDEA',
  },
};

export function dayLetter(language: Language, day: DayKey): string {
  return DAY_LETTERS[language][day];
}

export function dayName(language: Language, day: DayKey): string {
  return DAY_NAMES[language][day];
}

export function interpolate(template: string, params?: TranslationParams): string {
  if (!params) {
    return template;
  }
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? ''));
}

export function translate(language: Language, key: string, params?: TranslationParams): string {
  return interpolate(lookup(language, key), params);
}

/** Join days as a readable list with the connector of the active language. */
export function formatDays(days: readonly DayKey[], language: Language): string {
  const ordered = [...days].sort(
    (a, b) => DAY_ORDER.indexOf(a) - DAY_ORDER.indexOf(b),
  );
  const names = ordered.map((day) => dayName(language, day));
  if (names.length <= 1) {
    return names.join('');
  }
  const grouped = names.slice(0, -1).join(', ');
  return translate(language, '{a} y {b}', {
    a: grouped,
    b: names[names.length - 1],
  });
}

export function defaultRoutineName(language: Language, day: DayKey): string {
  return translate(language, 'RUTINA {day}', { day: dayName(language, day) });
}

export function formatKg(value: number, language: Language): string {
  const text = Number.isInteger(value) ? String(value) : value.toFixed(1);
  return language === 'en' ? text : text.replace('.', ',');
}

export function formatSessionDate(isoDate: string, locale: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(year, (month ?? 1) - 1, day ?? 1);
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
    .format(date)
    .replace(/\./g, '')
    .toUpperCase();
}

export function groupLabel(language: Language, group: ExerciseGroup | string): string {
  return translate(language, group);
}

function lookup(language: Language, key: string): string {
  if (language === 'es') {
    return key;
  }
  return LOOKUPS[language][key] ?? key;
}

const DAY_ORDER: readonly DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

const LOOKUPS: Record<Exclude<Language, 'es'>, TranslationMap> = {
  en: EN,
  ca: CA,
  gl: GL,
  eu: EU,
};
