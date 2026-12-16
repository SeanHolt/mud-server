import { describe, expect, it } from 'vitest';
import { MAX_PLAYER_LEVEL } from '../src/combat/CombatManager.js';
import { ABILITIES } from '../src/combat/Skills.js';
import { createTestMob, createTestPlayer, createTestWorld } from './helpers/testFixtures.js';

describe('High-Tier Class Abilities (Levels 25 -> MAX_PLAYER_LEVEL)', () => {
  it('merges all 34 new Warrior, Mage, Cleric, and Rogue abilities into ABILITIES up to MAX_PLAYER_LEVEL', () => {
    expect(ABILITIES['whirlwind']?.minLevel).toBe(25);
    expect(ABILITIES['worldbreaker']?.minLevel).toBe(MAX_PLAYER_LEVEL);
    expect(ABILITIES['meteor swarm']?.minLevel).toBe(55);
    expect(ABILITIES['supernova']?.minLevel).toBe(MAX_PLAYER_LEVEL);
    expect(ABILITIES['mass heal']?.minLevel).toBe(35);
    expect(ABILITIES['apotheosis']?.minLevel).toBe(MAX_PLAYER_LEVEL);
    expect(ABILITIES['eviscerate']?.minLevel).toBe(55);
    expect(ABILITIES['nightfall']?.minLevel).toBe(MAX_PLAYER_LEVEL);
  });

  it('executes AoE and Apex abilities cleanly against room targets', () => {
    const { room } = createTestWorld();
    const mage = createTestPlayer({
      characterClass: 'MAGE',
      level: MAX_PLAYER_LEVEL,
      mana: 500,
      maxMana: 500,
      stats: { str: 10, dex: 14, con: 14, int: 28, wis: 20 },
    });
    const mob1 = createTestMob({ instanceId: 'm1', hp: 2000, maxHp: 2000 });
    const mob2 = createTestMob({ instanceId: 'm2', hp: 2000, maxHp: 2000 });
    room.players.set(mage.characterId, mage);
    room.mobs.set(mob1.instanceId, mob1);
    room.mobs.set(mob2.instanceId, mob2);

    ABILITIES['meteor swarm'].execute(mage, undefined, room);
    expect(mob1.hp).toBeLessThan(2000);
    expect(mob2.hp).toBeLessThan(2000);

    ABILITIES['supernova'].execute(mage, mob1, room);
    expect(mob1.hp).toBeLessThan(mob2.hp);
  });
});
