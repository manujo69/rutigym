import { EXERCISES } from '../exercise-catalog';
import { MUSCLE_NAMES } from '../muscle-names';
import { CA } from './ca';
import { EN } from './en';
import { EU } from './eu';
import { GL } from './gl';
import {
  dayLetter,
  formatDays,
  formatLongDate,
  formatMonthYear,
  formatSessionDate,
  monthName,
  translate,
} from './i18n';

describe('i18n', () => {
  const dictionaries = { en: EN, ca: CA, gl: GL, eu: EU };

  it('keeps the same keys in every language', () => {
    const base = Object.keys(EN).sort();
    for (const [language, dictionary] of Object.entries(dictionaries)) {
      expect(Object.keys(dictionary).sort()).toEqual(base);
    }
  });

  it('has no empty translations', () => {
    for (const [language, dictionary] of Object.entries(dictionaries)) {
      const empty = Object.entries(dictionary)
        .filter(([, value]) => value.trim().length === 0)
        .map(([key]) => key);
      expect(empty).toEqual([]);
    }
  });

  it('covers every visible exercise, muscle and group name', () => {
    const required = new Set<string>([
      'CORE',
      'PIERNAS',
      'BRAZOS',
      'ESPALDA',
      'PECHO',
      'HOMBRO',
    ]);
    for (const exercise of EXERCISES) {
      required.add(exercise.name);
      for (const muscle of exercise.muscles ?? []) {
        required.add(MUSCLE_NAMES[muscle] ?? muscle);
      }
      for (const override of exercise.names ?? []) {
        required.add(override);
      }
    }

    for (const [language, dictionary] of Object.entries(dictionaries)) {
      const missing = [...required].filter((key) => !(key in dictionary));
      expect(missing).toEqual([]);
    }
  });

  it('interpolates parameters and localizes lists', () => {
    expect(
      translate('en', '{d} días · {e} ejercicios · {s} series por semana', {
        d: 3,
        e: 6,
        s: 18,
      }),
    ).toBe('3 days · 6 exercises · 18 sets per week');
    expect(formatDays(['mon', 'wed'], 'es')).toBe('LUNES y MIÉRCOLES');
    expect(formatDays(['mon', 'wed'], 'en')).toBe('MONDAY and WEDNESDAY');
    expect(formatDays(['mon', 'wed'], 'eu')).toBe('ASTELEHENA eta ASTEAZKENA');
  });

  it('formats dates with explicit localized month names', () => {
    expect(formatMonthYear('eu', 2026, 11)).toBe('abendua 2026');
    expect(formatMonthYear('eu', 2026, 0)).toBe('urtarrila 2026');
    expect(monthName('eu', 11, 'short')).toBe('abe');
    expect(formatLongDate('eu', new Date(2026, 11, 18))).toBe('OSTIRALA, 18 ABE');
    expect(formatLongDate('es', new Date(2026, 11, 18))).toBe('VIERNES, 18 DIC');
    expect(formatSessionDate('2026-12-18', 'eu')).toBe('OR, 18 ABE');
  });

  it('uses unambiguous weekday initials per language', () => {
    expect(dayLetter('en', 'mon')).toBe('Mo');
    expect(dayLetter('ca', 'mon')).toBe('Dl');
    expect(dayLetter('gl', 'wed')).toBe('Mé');
    expect(dayLetter('eu', 'thu')).toBe('Og');
  });
});
