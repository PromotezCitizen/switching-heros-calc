import { describe, expect, it } from 'vitest';
import { multiplierText } from '@/calc/sources/masteryRuneBuff/mastery';

describe('현재 값은 배로 적는다', () => {
  it.each([
    [-Infinity, '1배'],
    [Math.log10(100), '2배'],
    [Math.log10(700), '8배'],
    [Math.log10(2000), '21배'],
    [Math.log10(140), '2.4배'],
    [Math.log10(1562400), '15,625배'],
  ])('늘어난 양 log10 %f → %s', (percentLog, text) => {
    expect(multiplierText(percentLog)).toBe(text);
  });
});
