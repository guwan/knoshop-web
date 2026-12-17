import { describe, expect, it } from 'vitest';
import { lineDiff } from './lineDiff';

describe('lineDiff', () => {
  it('detects added and removed lines in order', () => {
    const diff = lineDiff('a\nb\nc', 'a\nd\nc\ne');
    expect(diff.added).toEqual(['d', 'e']);
    expect(diff.removed).toEqual(['b']);
  });

  it('returns empty diff for identical text', () => {
    expect(lineDiff('same\nlines', 'same\nlines')).toEqual({ added: [], removed: [] });
  });

  it('handles duplicate lines with LCS semantics', () => {
    const diff = lineDiff('x\nx\nx', 'x');
    expect(diff.added).toEqual([]);
    expect(diff.removed).toEqual(['x', 'x']);
  });

  it('treats wholly new text as added lines', () => {
    const diff = lineDiff('', 'a\nb');
    expect(diff.added).toEqual(['a', 'b']);
    expect(diff.removed).toEqual([]);
  });
});
