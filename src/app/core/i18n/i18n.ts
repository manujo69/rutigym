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

const DAY_SHORT: Readonly<Record<Language, Readonly<Record<DayKey, string>>>> = {
  es: { mon: 'LUN', tue: 'MAR', wed: 'MIÉ', thu: 'JUE', fri: 'VIE', sat: 'SÁB', sun: 'DOM' },
  en: { mon: 'MON', tue: 'TUE', wed: 'WED', thu: 'THU', fri: 'FRI', sat: 'SAT', sun: 'SUN' },
  ca: { mon: 'DL', tue: 'DT', wed: 'DC', thu: 'DJ', fri: 'DV', sat: 'DS', sun: 'DG' },
  gl: { mon: 'LUN', tue: 'MAR', wed: 'MÉR', thu: 'XOV', fri: 'VEN', sat: 'SÁB', sun: 'DOM' },
  eu: { mon: 'AL', tue: 'AR', wed: 'AZ', thu: 'OG', fri: 'OL', sat: 'LR', sun: 'IG' },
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

const MONTHS: Readonly<Record<Language, readonly string[]>> = {
  es: [
    'enero',
    'febrero',
    'marzo',
    'abril',
    'mayo',
    'junio',
    'julio',
    'agosto',
    'septiembre',
    'octubre',
    'noviembre',
    'diciembre',
  ],
  en: [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ],
  ca: [
    'gener',
    'febrer',
    'març',
    'abril',
    'maig',
    'juny',
    'juliol',
    'agost',
    'setembre',
    'octubre',
    'novembre',
    'desembre',
  ],
  gl: [
    'xaneiro',
    'febreiro',
    'marzo',
    'abril',
    'maio',
    'xuño',
    'xullo',
    'agosto',
    'setembro',
    'outubro',
    'novembro',
    'decembro',
  ],
  eu: [
    'urtarrila',
    'otsaila',
    'martxoa',
    'apirila',
    'maiatza',
    'ekaina',
    'uztaila',
    'abuztua',
    'iraila',
    'urria',
    'azaroa',
    'abendua',
  ],
};

const MONTHS_SHORT: Readonly<Record<Language, readonly string[]>> = {
  es: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'],
  ca: ['gen', 'febr', 'març', 'abr', 'maig', 'juny', 'jul', 'ag', 'set', 'oct', 'nov', 'des'],
  gl: ['xan', 'feb', 'mar', 'abr', 'maio', 'xuño', 'xul', 'ago', 'set', 'out', 'nov', 'dec'],
  eu: ['urt', 'ots', 'mar', 'api', 'mai', 'eka', 'uzt', 'abu', 'ira', 'urr', 'aza', 'abe'],
};

/** Abbreviated weekday names indexed by `Date.getDay()` (Sunday first). */
const WEEKDAYS_SHORT: Readonly<Record<Language, readonly string[]>> = {
  es: ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'],
  en: ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
  ca: ['DG', 'DL', 'DT', 'DC', 'DJ', 'DV', 'DS'],
  gl: ['DOM', 'LUNS', 'MAR', 'MÉR', 'XOV', 'VEN', 'SÁB'],
  eu: ['IG', 'AL', 'AR', 'AZ', 'OG', 'OR', 'LR'],
};

const JS_DAY_KEYS: readonly DayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export function monthName(
  language: Language,
  monthIndex: number,
  style: 'long' | 'short' = 'long',
): string {
  const normalized = ((monthIndex % 12) + 12) % 12;
  return (style === 'long' ? MONTHS[language] : MONTHS_SHORT[language])[normalized];
}

/** `formatMonthYear('eu', 2026, 11)` → `abendua 2026`. */
export function formatMonthYear(language: Language, year: number, monthIndex: number): string {
  return `${monthName(language, monthIndex, 'long')} ${year}`;
}

/** `18 DIC`; in Catalan and Galician `18 DE DES` / `18 DE DEC` unless `withConnector` is false. */
export function formatDayMonth(language: Language, date: Date, withConnector = true): string {
  const month = monthName(language, date.getMonth(), 'short')
    .replace(/\./g, '')
    .toUpperCase();
  const connector = withConnector && (language === 'ca' || language === 'gl') ? ' DE ' : ' ';
  return `${date.getDate()}${connector}${month}`;
}

/** `VIERNES, 18 DIC` / `OSTIRALA, 18 ABE`. */
export function formatLongDate(language: Language, date: Date): string {
  const month = monthName(language, date.getMonth(), 'short')
    .replace(/\./g, '')
    .toUpperCase();
  return `${dayName(language, JS_DAY_KEYS[date.getDay()])}, ${date.getDate()} ${month}`;
}

export function dayLetter(language: Language, day: DayKey): string {
  return DAY_LETTERS[language][day];
}

export function dayName(language: Language, day: DayKey): string {
  return DAY_NAMES[language][day];
}

export function dayShort(language: Language, day: DayKey): string {
  return DAY_SHORT[language][day];
}

/** `['mon', 'wed', 'fri']` → `LUN · MIÉ · VIE` in the active language. */
export function formatShortDays(days: readonly DayKey[], language: Language): string {
  return [...days]
    .sort((a, b) => DAY_ORDER.indexOf(a) - DAY_ORDER.indexOf(b))
    .map((day) => dayShort(language, day))
    .join(' · ');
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

export function formatSessionDate(isoDate: string, language: Language = 'es'): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(year, (month ?? 1) - 1, day ?? 1);
  const weekday = WEEKDAYS_SHORT[language][date.getDay()];
  return `${weekday}, ${formatDayMonth(language, date)}`;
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
