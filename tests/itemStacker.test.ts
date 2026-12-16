import { describe, expect, it } from 'vitest';
import type { LiveItem } from '../src/world/Entities.js';
import { groupItemsForDisplay } from '../src/world/ItemStacker.js';

describe('Inventory & Room Item Stacking (groupItemsForDisplay)', () => {
  it('stacks identical items with matching templateId, shortDesc, and properties', () => {
    const makePotion = (): LiveItem => ({
      templateId: 3,
      keywords: 'crimson healing potion',
      shortDesc: 'a crimson healing potion',
      longDesc: 'A crimson healing potion lies here.',
      itemType: 'CONSUMABLE',
      wearSlot: null,
      properties: { healHp: 55, value: 25 },
    });

    const items = [makePotion(), makePotion(), makePotion()];
    const grouped = groupItemsForDisplay(items);

    expect(grouped.length).toBe(1);
    expect(grouped[0].count).toBe(3);
    expect(grouped[0].displayText).toBe('{C(3){x a crimson healing potion');
    expect(grouped[0].floorText).toBe('{C(3){x A crimson healing potion lies here.');
  });

  it('keeps items separate when properties, custom names, or container contents differ', () => {
    const normalSword: LiveItem = {
      templateId: 10,
      keywords: 'steel sword',
      shortDesc: 'a steel sword',
      longDesc: 'A steel sword lies here.',
      itemType: 'WEAPON',
      wearSlot: 'WIELD',
      properties: { damageDice: '2d6+2' },
    };

    const enhancedSword: LiveItem = {
      ...normalSword,
      shortDesc: 'a steel sword {G[+1]{x',
      properties: { damageDice: '2d6+2', enhancementCount: 1 },
    };

    const chest: LiveItem = {
      templateId: 0,
      keywords: 'wooden chest',
      shortDesc: 'a wooden chest',
      longDesc: 'A wooden chest rests here.',
      itemType: 'CONTAINER',
      wearSlot: null,
      contents: [],
      properties: { capacity: 10 },
    };

    const grouped = groupItemsForDisplay([normalSword, enhancedSword, chest, { ...chest }]);
    expect(grouped.length).toBe(4);
    expect(grouped[0].displayText).toBe('a steel sword');
  });
});
