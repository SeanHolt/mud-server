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
  it('applies 1/2 tax when autoskin + autoloot are both enabled and 1/3 tax without autoloot', async () => {
    const { world, room } = createTestWorld();
    const { LootGenerator } = await import('../src/combat/LootGenerator.js');
    const registry = new CommandRegistry();

    const player = createTestPlayer({ roomId: 1 });
    const state = getPlayerWowProfessions(player);
    state.primary.SKINNING = { skill: 150, maxSkill: 225 }; // base yield = 2 leather per corpse

    const dummyMob = {
      instanceId: 'm1',
      templateId: 1,
      keywords: 'wolf',
      shortDesc: 'a dire wolf',
      longDesc: 'A wolf.',
      level: 10,
      hp: 0,
      maxHp: 50,
      damageDice: '1d6+1',
      expReward: 20,
      goldReward: 0,
      aiFlags: [],
      roomId: 1,
    };

    // Case 1: autoskin + autoloot -> 1/2 tax on 2 leather = 1 leather kept
    await registry.execute(player, 'autoskin', world);
    await registry.execute(player, 'autoloot', world);
    LootGenerator.createAndProcessCorpse(player, dummyMob, room, []);
    expect(player.materials.get('rugged_leather')).toBe(1);

    // Case 2: autoskin WITHOUT autoloot -> 1/3 tax on 3 corpses (3 * 2 = 6 raw -> 4 net kept)
    player.materials.clear();
    player.flags['autoskinLeatherRem'] = 0;
    player.flags['autoskinLeatherSixths'] = 0;
    await registry.execute(player, 'autoloot', world); // toggles autoloot OFF
    LootGenerator.createAndProcessCorpse(player, dummyMob, room, []);
    LootGenerator.createAndProcessCorpse(player, dummyMob, room, []);
    LootGenerator.createAndProcessCorpse(player, dummyMob, room, []);
    expect(player.materials.get('rugged_leather')).toBe(4);
  });
  it('allows admins to set all professions on ADMIN characters while enforcing the 2-primary cap on regular players', async () => {
    const { world, room } = createTestWorld();
    const registry = new CommandRegistry();

    const admin = createTestPlayer({ characterId: 1, name: 'AdminOne', role: 'ADMIN', roomId: 1 });
    const mortal = createTestPlayer({ characterId: 2, name: 'MortalTwo', role: 'PLAYER', roomId: 1 });
    room.players.set(admin.characterId, admin);
    room.players.set(mortal.characterId, mortal);
    world.players.set(admin.characterId, admin);
    world.players.set(mortal.characterId, mortal);

    // Admin can grant all 13 professions to themselves
    await registry.execute(admin, 'setprof all 450', world);
    const adminProfs = getPlayerWowProfessions(admin);
    expect(Object.keys(adminProfs.primary).length).toBe(10);
    expect(Object.keys(adminProfs.secondary).length).toBe(3);

    // Admin cannot grant `all` or >2 primary professions to a mortal PLAYER
    await registry.execute(admin, 'setprof MortalTwo all 450', world);
    expect(Object.keys(getPlayerWowProfessions(mortal).primary).length).toBe(0);

    await registry.execute(admin, 'setprof MortalTwo mining 300', world);
    await registry.execute(admin, 'setprof MortalTwo blacksmithing 300', world);
    await registry.execute(admin, 'setprof MortalTwo alchemy 300', world);
    expect(Object.keys(getPlayerWowProfessions(mortal).primary)).toEqual(['MINING', 'BLACKSMITHING']);
  });
});
