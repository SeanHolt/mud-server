import { describe, expect, it } from 'vitest';
import { createTestPlayer, createTestWorld } from './helpers/testFixtures.js';
import { BoonManager } from '../src/world/BoonManager.js';
import { CommandRegistry } from '../src/commands/CommandRegistry.js';
import { registerBoonCommands } from '../src/commands/BoonCommands.js';

describe('Immortal Bestowable Timed Boons', () => {
  it('grants realm-wide and personal boons and lists them via boons command', async () => {
    BoonManager.clearAllBoons();
    const { world } = createTestWorld();
    const admin = createTestPlayer({ characterId: 1, name: 'Aurelius', role: 'ADMIN' });
    const mortal = createTestPlayer({ characterId: 2, name: 'Roland', role: 'PLAYER' });
    world.players.set(admin.characterId, admin);
    world.players.set(mortal.characterId, mortal);

    const registry = new CommandRegistry();
    registerBoonCommands(registry);

    await registry.execute(admin, 'bestow all double_exp 45', world);
    expect(BoonManager.hasBoon(mortal, 'DOUBLE_EXP')).toBe(true);
    expect(BoonManager.hasBoon(mortal, 'DOUBLE_GOLD')).toBe(false);

    await registry.execute(admin, 'bestow roland double_damage 20', world);
    expect(BoonManager.hasBoon(mortal, 'DOUBLE_DAMAGE')).toBe(true);
    expect(BoonManager.hasBoon(admin, 'DOUBLE_DAMAGE')).toBe(false);

    await registry.execute(mortal, 'boons', world);
    const out = (mortal.session as unknown as { sentLines: string[] }).sentLines.join('\n');
    expect(out).toContain('Double Experience');
    expect(out).toContain('Double Damage');

    BoonManager.clearAllBoons();
    BoonManager.clearAllBoons(mortal.characterId);
  });
});
