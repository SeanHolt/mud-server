import { describe, expect, it } from 'vitest';
import type { LiveItem } from '../src/world/Entities.js';
import { MAX_RELIC_LEVEL, RelicManager } from '../src/world/RelicManager.js';
import { createTestPlayer } from './helpers/testFixtures.js';

describe('Soul-Forged Relics & Living Evolving Weapons', () => {
  it('scales weapon dice, hitroll, damroll, and sets minLevel=1 on Relic sync', () => {
    const sword: LiveItem = {
      templateId: 12,
      keywords: 'longsword',
      shortDesc: 'a steel longsword',
      longDesc: 'A sharp blade.',
      itemType: 'WEAPON',
      wearSlot: 'WIELD',
      properties: { damageDice: '2d6+4', hitroll: 1, damroll: 2, minLevel: 25 },
    };

    RelicManager.syncWeaponStatsToRelic(sword, 4, '{YExcalibur{x');
    // Tier 4 => extraDice = floor(3/3) = 1 => 3d6; extraBonus = 3*2 = 6 => +10
    expect(sword.properties.damageDice).toBe('3d6+10');
    expect(sword.properties.hitroll).toBe(4);
    expect(sword.properties.damroll).toBe(5);
    expect(sword.properties.minLevel).toBe(1);
    expect(sword.properties.bound).toBe(true);
    expect(sword.properties.isRelic).toBe(true);
    expect(sword.shortDesc).toContain('[Relic Tier 4]');
  });

  it('awards Relic XP on kills while wielded and grants Perk Points upon tiering up', () => {
    const relicSword: LiveItem = {
      templateId: 12,
      keywords: 'longsword',
      shortDesc: 'a steel longsword',
      longDesc: 'A sharp blade.',
      itemType: 'WEAPON',
      wearSlot: 'WIELD',
      properties: { damageDice: '2d6+4', isRelic: true },
    };

    const player = createTestPlayer({
      equipment: { WIELD: relicSword },
      relic: {
        weaponName: '{CDawnblade{x',
        baseTemplateId: 12,
        level: 1,
        exp: 0,
        perkPoints: 0,
        unlockedPerks: [],
      },
    });

    // Tier 1 -> 2 requires 400 Relic XP (awardRelicExp grants 50% of kill XP)
    RelicManager.awardRelicExp(player, 900);
    expect(player.relic?.level).toBe(2);
    expect(player.relic?.perkPoints).toBe(1);
    expect(player.relic?.exp).toBe(50);

    player.relic!.unlockedPerks.push('cleaving_arc');
    expect(RelicManager.hasRelicPerk(player, 'cleaving_arc')).toBe(true);
    expect(RelicManager.hasRelicPerk(player, 'storm_strike')).toBe(false);
    expect(MAX_RELIC_LEVEL).toBe(10);
  });
});
