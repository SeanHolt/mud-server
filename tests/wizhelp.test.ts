import { describe, expect, it } from 'vitest';
import { createTestPlayer, createTestWorld } from './helpers/testFixtures.js';
import { CommandRegistry } from '../src/commands/CommandRegistry.js';

describe('Immortal wizhelp Command', () => {
  it('lists primary builderOnly commands without aliases and blocks regular players', async () => {
    const { world } = createTestWorld();
    const registry = new CommandRegistry();

    const mortal = createTestPlayer({ role: 'PLAYER' });
    await registry.execute(mortal, 'wizhelp', world);
    const mortalOut = (mortal.session as unknown as { sentLines: string[] }).sentLines.join('\n');
    expect(mortalOut).toContain('do not have permission');

    const admin = createTestPlayer({ role: 'ADMIN' });
    await registry.execute(admin, 'wizhelp', world);
    const adminOut = (admin.session as unknown as { sentLines: string[] }).sentLines.join('\n');

    expect(adminOut).toContain('adminlog');
    expect(adminOut).toContain('bestow');
    expect(adminOut).toContain('zreset');
    // Aliases like `alog` / `wizlog` must not appear as separate entries
    expect(adminOut).not.toMatch(/^\s*alog\b/m);
    expect(adminOut).not.toMatch(/^\s*wizlog\b/m);
  });
});
