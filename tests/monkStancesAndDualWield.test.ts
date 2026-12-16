import { describe, expect, it } from 'vitest';
import { getDamageTypeMultiplier, getWeaponDamageType } from '../src/combat/MonkStances.js';
import { CommandRegistry } from '../src/commands/CommandRegistry.js';
import { ItemStats } from '../src/world/ItemStats.js';
import { createTestMob, createTestPlayer, createTestWorld } from './helpers/testFixtures.js';

describe('Monk Martial Arts Stances & Off-Hand Dual-Wielding', () => {
  it('switches Monk damage types (PIERCE, SLASH, BLUDGEON, FORCE) and applies susceptibility multipliers', async () => {
    const { world } = createTestWorld();
    const registry = new CommandRegistry();
    const monk = createTestPlayer({ characterClass: 'MONK', level: 40 });
    const daggerWeakMob = createTestMob({ aiFlags: ['WEAK_PIERCE', 'RES_SLASH'] });

    // Default unarmed damage type is BLUDGEON
    expect(getWeaponDamageType(undefined, monk)).toBe('BLUDGEON');

    // Praying Mantis Stance sets PIERCE (dagger) damage + hitroll bonus
    await registry.execute(monk, 'stance mantis', world);
    expect(getWeaponDamageType(undefined, monk)).toBe('PIERCE');
    expect(getDamageTypeMultiplier(daggerWeakMob, 'PIERCE')).toBeCloseTo(1.35);
    expect(ItemStats.getBonuses(monk).hitroll).toBeGreaterThanOrEqual(2);

    // Soaring Crane Stance sets SLASH (sword) damage + AC bonus
    await registry.execute(monk, 'stance crane', world);
    expect(getWeaponDamageType(undefined, monk)).toBe('SLASH');
    expect(getDamageTypeMultiplier(daggerWeakMob, 'SLASH')).toBeCloseTo(0.65);

    // Astral Dragon Stance sets FORCE damage, bypassing RES_PHYSICAL
    const physResMob = createTestMob({ aiFlags: ['RES_PHYSICAL'] });
    await registry.execute(monk, 'stance dragon', world);
    expect(getWeaponDamageType(undefined, monk)).toBe('FORCE');
    expect(getDamageTypeMultiplier(physResMob, 'FORCE')).toBe(1.0);
  });

  it('allows martial classes to dual-wield a SECOND off-hand weapon', async () => {
    const { world } = createTestWorld();
    const registry = new CommandRegistry();
    const mainSword = {
      templateId: 1,
      keywords: 'longsword sword',
      shortDesc: 'a longsword',
      longDesc: 'A sword.',
      itemType: 'WEAPON' as const,
      wearSlot: 'WIELD',
      properties: { damageDice: '2d6+2' },
    };
    const offDagger = {
      templateId: 2,
      keywords: 'stiletto dagger',
      shortDesc: 'a stiletto dagger',
      longDesc: 'A dagger.',
      itemType: 'WEAPON' as const,
      wearSlot: 'WIELD',
      properties: { damageDice: '1d6+2' },
    };
    const rogue = createTestPlayer({
      characterClass: 'ROGUE',
      level: 20,
      equipment: { WIELD: mainSword },
      inventory: [offDagger],
    });

    await registry.execute(rogue, 'second dagger', world);
    expect(rogue.equipment['SECOND']).toBe(offDagger);
    expect(rogue.inventory).toHaveLength(0);
  });
});
