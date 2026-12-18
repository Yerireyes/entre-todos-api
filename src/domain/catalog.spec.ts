import { describe, expect, it } from 'vitest';
import { isCompleteCategoryOrder } from './catalog.js';

describe('isCompleteCategoryOrder', () => {
  const current = ['a', 'b', 'c'];

  it('acepta las mismas categorías en cualquier orden', () => {
    expect(isCompleteCategoryOrder(current, ['c', 'a', 'b'])).toBe(true);
    expect(isCompleteCategoryOrder(current, ['a', 'b', 'c'])).toBe(true);
  });

  it('rechaza una lista a la que le falta o le sobra una categoría', () => {
    expect(isCompleteCategoryOrder(current, ['a', 'b'])).toBe(false);
    expect(isCompleteCategoryOrder(current, ['a', 'b', 'c', 'd'])).toBe(false);
    expect(isCompleteCategoryOrder(current, ['a', 'b', 'd'])).toBe(false);
  });

  it('rechaza categorías repetidas', () => {
    expect(isCompleteCategoryOrder(current, ['a', 'a', 'b', 'c'])).toBe(false);
    expect(isCompleteCategoryOrder(['a', 'b'], ['a', 'a'])).toBe(false);
  });

  it('una familia sin categorías solo acepta la lista vacía', () => {
    expect(isCompleteCategoryOrder([], [])).toBe(true);
    expect(isCompleteCategoryOrder([], ['a'])).toBe(false);
  });
});
