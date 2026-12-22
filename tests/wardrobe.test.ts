import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/db/index.js', () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => [{ unlockedAppearances: [] }],
        }),
      }),
    }),
    update: () => ({
      set: () => ({
        where: async () => [],
      }),
    }),
  },
}));

import { LOOK_AND_FEEL_STYLES, WardrobeManager } from '../src/world/WardrobeManager.js';
import { createTestPlayer } from './helpers/testFixtures.js';

describe('Account-Wide Appearance Wardrobe & Transmogrification', () => {
  it('defaults items to a generic slot look, unlocks builder styles account-wide, and preserves +Enchant tags', async () => {
    const player = createTestPlayer({ accountId: 42 });
    const plainSword = {
      templateId: 10,
      keywords: 'iron sword',
      shortDesc: 'an iron sword',
      longDesc: 'A plain sword.',
      itemType: 'WEAPON' as const,
      wearSlot: 'WIELD',
      properties: {},
    };
    expect(WardrobeManager.getItemAppearanceStyle(plainSword)?.key).toBe('generic_weapon');

    const themedBlade = {
      templateId: 11,
      keywords: 'wyrm blade',
      shortDesc: 'a wyrmforged blade {M[+5]{x',
      longDesc: 'A fiery blade.',
      itemType: 'WEAPON' as const,
      wearSlot: 'WIELD',
      properties: { appearanceKey: 'wyrmfire_greatsword', enchantLevel: 5 },
    };

    await WardrobeManager.unlockItemAppearance(player, themedBlade);
    const unlocked = await WardrobeManager.getUnlockedStyleKeys(42);
    expect(unlocked.has('wyrmfire_greatsword')).toBe(true);

    // Projecting unlocked look onto an enchanted weapon keeps the {M[+5]{x suffix & restores cleanly
    WardrobeManager.applyTransmog(themedBlade, LOOK_AND_FEEL_STYLES.astral_starblade);
    expect(themedBlade.shortDesc).toContain('Celestial Starlight Runeblade');
    expect(themedBlade.shortDesc).toContain('{M[+5]{x');

    WardrobeManager.clearTransmog(themedBlade);
    expect(themedBlade.shortDesc).toBe('a wyrmforged blade {M[+5]{x');
  });
});
