import { describe, expect, it } from 'vitest';
import { sprintf, truncateVisible, visibleLength } from '../src/utils/sprintf.js';

describe('Color-Aware sprintf Utility', () => {
  it('measures visible length and truncates while preserving ROM color tags', () => {
    const colored = '{YExcalibur{x';
    expect(visibleLength(colored)).toBe(9);
    expect(truncateVisible(colored, 4)).toBe('{YExca');
  });

  it('aligns and truncates colored strings to exact column widths', () => {
    const row = sprintf('%-10.10s|%4d', '{RDragon{x', 50);
    // "Dragon" is 6 visible chars + 4 spaces = 10 visible chars before '|'
    expect(visibleLength(row)).toBe(15);
    expect(row).toBe('{RDragon{x    |  50');

    const truncated = sprintf('%-6.6s', '{GVeryLongName{x');
    expect(visibleLength(truncated)).toBe(6);
    expect(truncated).toBe('{GVeryLo');
  });

  it('supports zero-padded integers, floats, and escaped percent signs', () => {
    expect(sprintf('#%04d: %.1f%%', 7, 12.34)).toBe('#0007: 12.3%');
  });
});
