import { describe, expect, it } from 'vitest';
import { CommandRegistry } from '../src/commands/CommandRegistry.js';
import { registerInventoryCommands } from '../src/commands/InventoryCommands.js';
import { createTestPlayer, createTestWorld } from './helpers/testFixtures.js';

describe('Inventory Bulk Filters (get all.<item>, drop all.<item>, wear all empty-slot rule)', () => {
  it('supports get all.<keyword>, drop all.<keyword>, and wear all only filling empty slots', async () => {
    const { world, room } = createTestWorld();
    const registry = new CommandRegistry();
    registerInventoryCommands(registry);

    const p1 = {
      templateId: 1,
      keywords: 'healing potion',
      shortDesc: 'a healing potion',
      longDesc: 'A potion.',
      itemType: 'CONSUMABLE' as const,
      wearSlot: null,
      properties: {},
    };
    const p2 = {
      templateId: 1,
      keywords: 'healing potion',
      shortDesc: 'a healing potion',
      longDesc: 'A potion.',
      itemType: 'CONSUMABLE' as const,
      wearSlot: null,
      properties: {},
    };
    const rock = {
      templateId: 2,
      keywords: 'heavy rock',
      shortDesc: 'a heavy rock',
      longDesc: 'A rock.',
      itemType: 'MISC' as const,
      wearSlot: null,
      properties: {},
    };
    room.items.push(p1, p2, rock);

    const existingHelm = {
      templateId: 10,
      keywords: 'dragon helm',
      shortDesc: 'a dragon helm',
      longDesc: 'Helm.',
      itemType: 'ARMOR' as const,
      wearSlot: 'HEAD',
      properties: { ac: 10 },
    };
    const spareHelm = {
      templateId: 11,
      keywords: 'leather cap',
      shortDesc: 'a leather cap',
      longDesc: 'Cap.',
      itemType: 'ARMOR' as const,
      wearSlot: 'HEAD',
      properties: { ac: 2 },
    };
    const emptySlotBoots = {
      templateId: 12,
      keywords: 'iron boots',
      shortDesc: 'iron boots',
      longDesc: 'Boots.',
      itemType: 'ARMOR' as const,
      wearSlot: 'FEET',
      properties: { ac: 4 },
    };

    const hero = createTestPlayer({
      equipment: { HEAD: existingHelm },
      inventory: [spareHelm, emptySlotBoots],
    });
    room.players.set(hero.characterId, hero);

    // wear all equips boots into empty FEET slot, but does NOT overwrite HEAD
    await registry.execute(hero, 'wear all', world);
    expect(hero.equipment['HEAD']).toBe(existingHelm);
    expect(hero.equipment['FEET']).toBe(emptySlotBoots);
    expect(hero.inventory).toContain(spareHelm);

    // get all.potion picks up both potions and leaves the rock
    await registry.execute(hero, 'get all.potion', world);
    expect(hero.inventory.filter((i) => i.keywords.includes('potion')).length).toBe(2);
    expect(room.items).toEqual([rock]);

    // drop all.potion drops only the potions and keeps the spareHelm
    await registry.execute(hero, 'drop all.potion', world);
    expect(hero.inventory).toEqual([spareHelm]);
    expect(room.items.length).toBe(3);
  });
});
