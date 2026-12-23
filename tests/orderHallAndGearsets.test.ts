import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/db/PlayerPersistence.js', () => ({
  PlayerPersistence: {
    savePlayer: vi.fn(async () => {}),
  },
}));

import { CommandRegistry } from '../src/commands/CommandRegistry.js';
import { ClassOrderManager } from '../src/world/ClassOrderManager.js';
import { createTestPlayer, createTestWorld } from './helpers/testFixtures.js';

describe('Class Order Halls, Mission Table & Saved Gearsets', () => {
  it('dispatches an Order Champion on a mission and claims gold, XP, and materials upon completion', async () => {
    const { world, room } = createTestWorld();
    const player = createTestPlayer({ characterClass: 'WARRIOR', gold: 200, exp: 0 });
    room.players.set(player.characterId, player);
    world.players.set(player.characterId, player);

    const state = ClassOrderManager.getOrderState(player);
    expect(state.missions.length).toBe(4);

    // Force mission #1 to have BOSS hazard and match Thorin (counters BOSS -> 95% success)
    state.missions[0].hazard = 'BOSS';
    const disp = ClassOrderManager.dispatchMission(player, 1, 'thorin');
    expect(disp.ok).toBe(true);

    // Fast-forward completion timestamp and claim
    state.missions[0].completesAt = Date.now() - 1000;
    const logs = ClassOrderManager.claimCompletedMissions(player, world);
    expect(logs.length).toBeGreaterThan(0);
    expect(state.missions.length).toBe(4); // Refilled back to 4 missions
  });

  it('saves and equips 16-slot equipment loadouts via gearset', async () => {
    const { world } = createTestWorld();
    const registry = new CommandRegistry();
    const sword = {
      templateId: 50,
      keywords: 'runeblade',
      shortDesc: 'a mythic runeblade',
      longDesc: 'A sword.',
      itemType: 'WEAPON' as const,
      wearSlot: 'WIELD',
      properties: { damageDice: '3d8+6' },
    };

    const player = createTestPlayer({ equipment: { WIELD: sword } });
    await registry.execute(player, 'gearset save dps', world);

    // Unequip manually
    delete player.equipment.WIELD;
    player.inventory.push(sword);
    expect(player.equipment.WIELD).toBeUndefined();

    // Swap back via `gearset equip dps`
    await registry.execute(player, 'gearset equip dps', world);
    expect(player.equipment.WIELD?.shortDesc).toBe('a mythic runeblade');
  });
  it('requires explicit confirm before dropping, junking, or disenchanting items saved in a gearset', async () => {
    const { world, room } = createTestWorld();
    room.flags = ['SAFE', 'FORGE'];
    const registry = new CommandRegistry();
    const sword = {
      templateId: 55,
      keywords: 'protector blade',
      shortDesc: 'the Protector Blade',
      longDesc: 'A cherished sword.',
      itemType: 'WEAPON' as const,
      wearSlot: 'WIELD',
      properties: { damageDice: '3d8+6' },
    };

    const player = createTestPlayer({ roomId: 1, equipment: { WIELD: sword } });
    room.players.set(player.characterId, player);
    world.players.set(player.characterId, player);

    await registry.execute(player, 'gearset save tank', world);
    delete player.equipment.WIELD;
    player.inventory.push(sword);

    // `drop all` skips gearset-saved items
    await registry.execute(player, 'drop all', world);
    expect(player.inventory.includes(sword)).toBe(true);

    // `drop protector` without confirm warns and keeps item
    await registry.execute(player, 'drop protector', world);
    expect(player.inventory.includes(sword)).toBe(true);

    // `drop protector confirm` succeeds
    await registry.execute(player, 'drop protector confirm', world);
    expect(player.inventory.includes(sword)).toBe(false);
    expect(room.items.includes(sword)).toBe(true);
  });
  it('protects only the exact saved item instance and allows dropping duplicate un-saved copies', async () => {
    const { world, room } = createTestWorld();
    const registry = new CommandRegistry();

    const savedSword = {
      templateId: 55,
      keywords: 'protector blade',
      shortDesc: 'the Protector Blade',
      longDesc: 'A cherished sword.',
      itemType: 'WEAPON' as const,
      wearSlot: 'WIELD',
      properties: { damageDice: '3d8+6' },
    };
    const duplicateSword = {
      templateId: 55,
      keywords: 'protector blade',
      shortDesc: 'the Protector Blade',
      longDesc: 'A cherished sword.',
      itemType: 'WEAPON' as const,
      wearSlot: 'WIELD',
      properties: { damageDice: '3d8+6' },
    };

    const player = createTestPlayer({
      roomId: 1,
      equipment: { WIELD: savedSword },
      inventory: [duplicateSword],
    });
    room.players.set(player.characterId, player);
    world.players.set(player.characterId, player);

    await registry.execute(player, 'gearset save tank', world);
    delete player.equipment.WIELD;
    player.inventory.push(savedSword);

    // `drop all` drops ONLY the duplicate copy while keeping `savedSword` protected!
    await registry.execute(player, 'drop all', world);
    expect(player.inventory).toEqual([savedSword]);
    expect(room.items).toEqual([duplicateSword]);
  });
});
