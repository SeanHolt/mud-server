import { describe, expect, it } from 'vitest';
import { ClientSession } from '../src/network/ClientSession.js';

describe('Output Pagination (ClientSession.sendPaged)', () => {
  it('paginates long lists based on terminalHeight and advances or quits on input', () => {
    const written: string[] = [];
    const session = new ClientSession('pager-test', 'WEBSOCKET', {
      write: (data: string) => written.push(data),
      close: () => {},
    });
    session.terminalHeight = 13; // pageSize = Math.max(10, 13 - 3) = 10 lines

    const lines = Array.from({ length: 25 }, (_, i) => `Line ${i + 1}`);
    session.sendPaged(lines);

    expect(session.hasPendingPage()).toBe(true);
    expect(written.some((w) => w.includes('15 line(s) remaining'))).toBe(true);

    // Advance one page
    expect(session.handlePagerInput('')).toBe(true);
    expect(session.hasPendingPage()).toBe(true);
    expect(written.some((w) => w.includes('5 line(s) remaining'))).toBe(true);

    // Quit early
    expect(session.handlePagerInput('q')).toBe(true);
    expect(session.hasPendingPage()).toBe(false);
    expect(written.some((w) => w.includes('5 line(s) skipped'))).toBe(true);
  });
});
