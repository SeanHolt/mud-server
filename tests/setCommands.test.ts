import { describe, expect, it } from 'vitest';
import { CommandRegistry } from '../src/commands/CommandRegistry.js';
import { registerSetCommands } from '../src/commands/SetCommands.js';
import { createTestPlayer, createTestWorld } from './helpers/testFixtures.js';

describe('Equipment Set Inspection Commands (sets & setinfo)', () => {
  it('lists member item templates, wear slots, equipped status, and tier bonuses via setinfo', async () => {
    const { world } = createTestWorld();
    world.equipmentSets.set('celestialascendant', {
      id: 1,
      name: 'CelestialAscendant',
      displayName: 'Regalia of the Celestial Ascendant',
      tiers: [
        { piecesRequired: 2, ac: 15, maxHp: 200 },
        { piecesRequired: 5, ac: 55, hitroll: 16, affects: ['SANCTUARY'] },
      ],
    });

    world.itemPrototypes.set(23, {
      id: 23,
      zoneId: 4,
      keywords: 'celestial crown helm',
      shortDesc: '{YCrown of the Celestial Ascendant{x',
      longDesc: 'A crown.',
      itemType: 'ARMOR',
      wearSlot: 'HEAD',
      setName: 'CelestialAscendant',
      properties: { ac: 14, minLevel: 40 },
    });

    world.itemPrototypes.set(24, {
      id: 24,
      zoneId: 4,
      keywords: 'celestial breastplate',
      shortDesc: '{YStarforged Breastplate{x',
      longDesc: 'A breastplate.',
      itemType: 'ARMOR',
      wearSlot: 'BODY',
      setName: 'CelestialAscendant',
      properties: { ac: 26, minLevel: 40 },
    });

    const registry = new CommandRegistry();
    registerSetCommands(registry);

    const hero = createTestPlayer({
      equipment: {
        HEAD: {
          templateId: 23,
          keywords: 'celestial crown helm',
          shortDesc: '{YCrown of the Celestial Ascendant{x',
          longDesc: 'A crown.',
          itemType: 'ARMOR',
          wearSlot: 'HEAD',
          setName: 'CelestialAscendant',
          properties: { ac: 14, minLevel: 40 },
        },
      },
    });

    await registry.execute(hero, 'setinfo celestial', world);
    const out = (hero.session as unknown as { sentLines: string[] }).sentLines.join('\n');
    expect(out).toContain('Regalia of the Celestial Ascendant');
    expect(out).toContain('{G[EQUIPPED]{x [{W#023{x]');
    expect(out).toContain('{D[Missing] {x [{W#024{x]');
    expect(out).toContain('(2-Piece): +15 AC, +200 MaxHP');
  });
});
