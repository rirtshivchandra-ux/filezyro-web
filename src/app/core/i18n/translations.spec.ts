import { describe, expect, it } from 'vitest';
import { EN } from './en';
import { HI } from './hi';

const placeholders = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('translations', () => {
  it('Hindi has exactly the English keys', () => {
    expect(Object.keys(HI).sort()).toEqual(Object.keys(EN).sort());
  });

  it('every Hindi string is filled in and keeps the same {placeholders}', () => {
    for (const key of Object.keys(EN) as Array<keyof typeof EN>) {
      expect(HI[key].trim(), key).not.toBe('');
      expect(placeholders(HI[key]), key).toEqual(placeholders(EN[key]));
    }
  });

  it('Hindi text is actually Hindi where it should be (not a copy of English)', () => {
    const allowedSame = new Set(['lang.english', 'lang.hindi', 'footer.company', 'cat.pdf', 'age.placeholder']);
    const copied = (Object.keys(EN) as Array<keyof typeof EN>).filter((k) => HI[k] === EN[k] && !allowedSame.has(k));
    expect(copied).toEqual([]);
  });
});
