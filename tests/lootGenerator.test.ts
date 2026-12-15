import { describe, expect, it } from 'vitest';
import { createTestMob, createTestWorld } from './helpers/testFixtures.js';
import { LootGenerator } from '../src/combat/LootGenerator.js';

describe('LootGenerator (Per-Mob Drops & Ascended Scaling)', () => {
  it('rolls 100% guaranteed LOOT_<id>_100 drops and scales stats when SCALED_LVL_X is present', () => {
    const { world } = createTestWorld();
    world.itemPrototypes.set(50, {
      id: 50,
      zoneId: 1,
      keywords: 'iron blade',
      shortDesc: 'an iron blade',
      longDesc: 'A blade.',
      setName: null,
      itemType: 'WEAPON',
      wearSlot: 'WIELD',
      properties: { damageDice: '2d6+4', hitroll: 2, damroll: 2, minLevel: 10, value: 100 },
    });

    const scaledMob = createTestMob({
      level: 30,
      aiFlags: ['LOOT_50_100', 'SCALED_LVL_30'],
    });

    const drops = LootGenerator.rollMobCorpseLoot(scaledMob, world, false);
    expect(drops.length).toBe(1);
    expect(drops[0].shortDesc).toContain('[Ascended Lvl 30]');
    expect(drops[0].properties.minLevel).toBe(30);
    expect((drops[0].properties.hitroll as number)).toBeGreaterThan(2);
  });
});
