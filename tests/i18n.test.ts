import { describe, expect, it } from 'vitest';
import { DICTIONARIES, detectLang, formatBytes, formatClock, translate, type Key } from '../src/app/i18n';

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('i18n', () => {
  it('has the same keys and placeholders in every language', () => {
    const en = DICTIONARIES.en;
    for (const [lang, dict] of Object.entries(DICTIONARIES)) {
      expect(Object.keys(dict).sort(), lang).toEqual(Object.keys(en).sort());
      for (const key of Object.keys(en) as Key[]) {
        expect(dict[key].trim().length, `${lang} ${key}`).toBeGreaterThan(0);
        expect(placeholders(dict[key]), `${lang} ${key}`).toEqual(placeholders(en[key]));
      }
    }
  });

  it('detects the language and fills placeholders', () => {
    expect(detectLang(['pt-PT', 'en'])).toBe('pt-BR');
    expect(detectLang(['de-DE', 'en-GB'])).toBe('en');
    expect(detectLang(['fr'])).toBe('en');
    expect(translate('pt-BR', 'library.deleteConfirm', { title: 'Sailing' })).toBe('Apagar “Sailing” deste aparelho?');
  });

  it('formats sizes and times per language', () => {
    expect(formatBytes(1_610_000_000, 'pt-BR')).toBe('1,6 GB');
    expect(formatBytes(1_610_000_000, 'en')).toBe('1.6 GB');
    expect(formatBytes(125_900_000, 'en')).toBe('126 MB');
    expect(formatClock(187.9)).toBe('3:07');
  });
});
