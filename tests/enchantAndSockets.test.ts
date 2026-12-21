import { describe, expect, it } from 'vitest';
import {
  attemptItemEnchant,
  createGemItemFromDef,
  GEM_CATALOG,
  getMaxEnchantsForItem,
  getSafeEnchantsForItem,
} from '../src/world/GemAndEnchantSystem.js';
import { ItemStats } from '../src/world/ItemStats.js';
import { createTestPlayer } from './helpers/testFixtures.js';

describe('Item-Level Enchanting, Safe Tiers & Socketed Gems', () => {
  it('enforces item-level enchant caps, 25% safe threshold, and multi-stat roll scaling', () => {
    const blade = {
      templateId: 100,
      keywords: 'runeblade',
      shortDesc: 'an astral runeblade',
      longDesc: 'A blade of starlight.',
      itemType: 'WEAPON' as const,
      wearSlot: 'WIELD',
      properties: { minLevel: 100, hitroll: 5, damroll: 5, str: 3 } as Record<string, unknown>,
    };

    expect(getMaxEnchantsForItem(blade)).toBe(10);
    expect(getSafeEnchantsForItem(blade)).toBe(3);

    // High-margin roll (roll=10 vs ~95% chance -> margin 85 >= 40) boosts 3 existing stats
    const res1 = attemptItemEnchant(blade, 80, 10);
    expect(res1.success).toBe(true);
    expect(res1.destroyed).toBe(false);
    expect(res1.newEnchantLevel).toBe(1);
    expect(res1.upgradedStats.length).toBe(3);
    // Should never invent new stats like 'int' or 'ac' that weren't on the blade
    expect(blade.properties.int).toBeUndefined();
    expect(blade.properties.ac).toBeUndefined();

    // Advance to +3 (still within safe tier) and verify failure at +3 does NOT destroy the item
    attemptItemEnchant(blade, 80, 10);
    const failSafe = attemptItemEnchant(blade, 80, 99);
    expect(failSafe.success).toBe(false);
    expect(failSafe.destroyed).toBe(false);

    // Advance to +3, then fail +4 (above safe tier) -> destroys item
    attemptItemEnchant(blade, 80, 10);
    const failDestroy = attemptItemEnchant(blade, 80, 99);
    expect(failDestroy.success).toBe(false);
    expect(failDestroy.destroyed).toBe(true);
  });

  it('applies socketed gem bonuses and wearAffects through ItemStats.getBonuses', () => {
    const player = createTestPlayer();
    const mythicSunstone = GEM_CATALOG.find((g) => g.key === 'mythic_sunstone')!;
    const gemItem = createGemItemFromDef(mythicSunstone, 1);

    player.equipment['WIELD'] = {
      templateId: 200,
      keywords: 'greatsword',
      shortDesc: 'a mythic greatsword',
      longDesc: 'A heavy blade.',
      itemType: 'WEAPON',
      wearSlot: 'WIELD',
      properties: {
        minLevel: 85,
        socketCount: 1,
        socketedGems: [
          {
            name: gemItem.shortDesc,
            quality: 'MYTHIC',
            requiredItemLevel: 80,
            bonuses: mythicSunstone.bonuses,
            wearAffect: mythicSunstone.wearAffect,
          },
        ],
      },
    };

    ItemStats.invalidateCache(player);
    const bonuses = ItemStats.getBonuses(player);
    expect(bonuses.str).toBeGreaterThanOrEqual(8);
    expect(bonuses.damroll).toBeGreaterThanOrEqual(6);
    expect(bonuses.activeAffects.has('HASTE')).toBe(true);
  });
});
