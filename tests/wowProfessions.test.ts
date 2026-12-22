import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/db/PlayerPersistence.js', () => ({
  PlayerPersistence: {
    savePlayer: vi.fn(async () => {}),
  },
}));

import { CommandRegistry } from '../src/commands/CommandRegistry.js';
import { getPlayerWowProfessions } from '../src/world/ProfessionCatalog.js';
import { createTestPlayer, createTestWorld } from './helpers/testFixtures.js';

describe('World of Warcraft Style Profession System (2 Primary + Secondary, 1-450)', () => {
  it('enforces the 2 Primary Profession cap while allowing unlimited Secondary Professions and crafting', async () => {
    const { world, room } = createTestWorld();
    room.flags = ['SAFE', 'FORGE', 'ALCHEMY'];

    const player = createTestPlayer({ roomId: 1, gold: 500, level: 20 });
    room.players.set(player.characterId, player);
    world.players.set(player.characterId, player);

    const registry = new CommandRegistry();

    await registry.execute(player, 'learnprof mining', world);
    await registry.execute(player, 'learnprof blacksmithing', world);
    await registry.execute(player, 'learnprof alchemy', world);
    await registry.execute(player, 'learnprof cooking', world);
    await registry.execute(player, 'learnprof fishing', world);

    const state = getPlayerWowProfessions(player);
    expect(Object.keys(state.primary)).toEqual(['MINING', 'BLACKSMITHING']);
    expect(Object.keys(state.secondary)).toEqual(['COOKING', 'FISHING']);

    player.materials.set('iron_ingot', 10);
    await registry.execute(player, 'craft bs_bronze_longsword', world);
    const updatedState = getPlayerWowProfessions(player);
    expect(updatedState.primary.BLACKSMITHING?.skill).toBe(2);
    expect(player.inventory.some((i) => i.shortDesc.includes('Runed Iron Broadsword'))).toBe(true);
  });
  it('spawns visible ore veins and herb nodes in matching terrain rooms and requires them for mine/herb', async () => {
    const { world, room } = createTestWorld();
    room.title = 'Ironpeak Cavern';
    room.description = 'Jagged mountain rock walls surround a deep mining tunnel.';
    room.flags = [];

    const player = createTestPlayer({
      roomId: 1,
      gold: 500,
      level: 20,
      moves: 50,
    });
    room.players.set(player.characterId, player);
    world.players.set(player.characterId, player);

    const { ResourceNodeManager } = await import('../src/world/ResourceNodeManager.js');
    ResourceNodeManager.spawnNodeInRoom(room, world, 'MINING');
    expect(room.items.some((i) => i.shortDesc.includes('Ore Vein'))).toBe(true);

    const registry = new CommandRegistry();
    room.flags = ['SAFE'];
    await registry.execute(player, 'learnprof mining', world);
    room.flags = [];

    await registry.execute(player, 'mine', world);
    expect(player.materials.get('iron_ingot')).toBeGreaterThanOrEqual(1);
    // Node is consumed after harvesting
    expect(room.items.some((i) => i.shortDesc.includes('Ore Vein'))).toBe(false);
  });
  it('blocks bossDropOnly recipes until the player studies the dropped schematic scroll with learn', async () => {
    const { world, room } = createTestWorld();
    room.flags = ['SAFE', 'FORGE'];

    const player = createTestPlayer({ roomId: 1, gold: 500, level: 90 });
    room.players.set(player.characterId, player);
    world.players.set(player.characterId, player);

    const registry = new CommandRegistry();
    await registry.execute(player, 'learnprof blacksmithing', world);
    const state = getPlayerWowProfessions(player);
    state.primary.BLACKSMITHING = { skill: 440, maxSkill: 450 };

    player.materials.set('mithril_bar', 20);
    player.materials.set('wyrm_scale', 10);
    player.materials.set('starlight_ruby', 10);
    player.materials.set('void_core', 5);

    // Cannot craft Sulfuras before learning the boss drop scroll
    await registry.execute(player, 'craft bs_plan_worldrender', world);
    expect(player.inventory.some((i) => i.shortDesc.includes('Sulfuras'))).toBe(false);

    // Add the dropped schematic scroll to inventory and study it with `learn`
    player.inventory.push({
      templateId: 1,
      keywords: 'plans sulfuras hammer',
      shortDesc: '{M[Plans: Sulfuras, Hammer of the Abyss]{x',
      longDesc: 'A rare boss drop.',
      itemType: 'MISC',
      wearSlot: null,
      properties: { isProfessionRecipeScroll: true, wowRecipeKey: 'bs_plan_worldrender' },
    });

    await registry.execute(player, 'learn sulfuras', world);
    expect(player.knownRecipes.has('bs_plan_worldrender')).toBe(true);

    // Now crafting Sulfuras succeeds!
    await registry.execute(player, 'craft bs_plan_worldrender', world);
    expect(player.inventory.some((i) => i.shortDesc.includes('Sulfuras'))).toBe(true);
  });
});
