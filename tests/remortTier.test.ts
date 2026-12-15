import { describe, expect, it } from 'vitest';
import { createTestPlayer, createTestWorld } from './helpers/testFixtures.js';
import { CommandRegistry } from '../src/commands/CommandRegistry.js';
import { MAX_PLAYER_LEVEL, getExpForNextLevel } from '../src/combat/CombatManager.js';
import {
  getCompletedClassesInCycle,
  getEffectiveRequirementLevel,
  getPlayerTier,
  getRetainedSkills,
  registerRemortCommands,
} from '../src/commands/RemortCommands.js';

describe('Max Level Scaling, Remort Cycle Lockout & Prestige Re-Tier', () => {
  it('scales XP exponentially per Remort in cycle and per Prestige Tier up to MAX_PLAYER_LEVEL', () => {
    expect(getExpForNextLevel(1)).toBe(100);
    expect(getExpForNextLevel(10)).toBe(7750);
    expect(getExpForNextLevel(MAX_PLAYER_LEVEL)).toBe(0);

    // Remort 1 in Tier 0 => 1.35x; Remort 0 in Tier 1 => 2.0x
    expect(getExpForNextLevel(10, 1, 0)).toBe(Math.round(7750 * 1.35));
    expect(getExpForNextLevel(10, 0, 1)).toBe(15500);
  });

  it('prevents repeating a class within the same Tier cycle', async () => {
    const { world } = createTestWorld();
    const registry = new CommandRegistry();
    registerRemortCommands(registry);

    const player = createTestPlayer({
      characterClass: 'MAGE',
      level: MAX_PLAYER_LEVEL,
      roomId: 1,
      flags: {
        race: 'HUMAN',
        remortHistory: ['WARRIOR'],
        remortSkills: ['bash'],
      },
    });

    await registry.execute(player, 'remort warrior fireball', world);
    const out = (player.session as unknown as { sentLines: string[] }).sentLines.join('\n');
    expect(out).toContain('already played WARRIOR');
    expect(player.characterClass).toBe('MAGE');
    expect(player.level).toBe(MAX_PLAYER_LEVEL);
  });

  it('reduces effective spell and gear level requirements by 5 per Prestige Tier', () => {
    const t0 = createTestPlayer({ level: 10, flags: { prestigeTier: 0 } });
    const t2 = createTestPlayer({ level: 10, flags: { prestigeTier: 2 } });

    expect(getPlayerTier(t2)).toBe(2);
    expect(getEffectiveRequirementLevel(t0)).toBe(10);
    expect(getEffectiveRequirementLevel(t2)).toBe(20);
    expect(getCompletedClassesInCycle(t2)).toEqual([]);
    expect(getRetainedSkills(t2)).toEqual([]);
  });
});
