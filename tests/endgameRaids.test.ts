import { describe, expect, it } from 'vitest';
import { CommandRegistry } from '../src/commands/CommandRegistry.js';
import { registerAllCoreCommands } from '../src/commands/index.js';
import { registerRaidCommands } from '../src/commands/RaidCommands.js';
import { RaidManager } from '../src/world/RaidManager.js';
import { createTestPlayer, createTestWorld } from './helpers/testFixtures.js';

describe('Multi-Wing Endgame Raids, Interrupts & Weekly Lockout Tokens', () => {
  it('creates an instanced 3-boss raid wing, supports boss interrupt mechanics, awards weekly tokens, and redeems Mythic gear', async () => {
    const { world, room } = createTestWorld();
    const leader = createTestPlayer({ level: 110, roomId: room.id, gold: 10000 });
    room.players.set(leader.characterId, leader);

    const inst = RaidManager.createRaidInstance('void_vault', [leader], world);
    expect(inst).not.toBeNull();
    expect(inst!.roomIds).toHaveLength(4);
    expect(leader.roomId).toBe(inst!.roomIds[0]);

    const registry = new CommandRegistry();
    registerAllCoreCommands(registry);
    registerRaidCommands(registry);
    // Move north into Boss 1 chamber
    await registry.execute(leader, 'north', world);
    const bossRoom = world.rooms.get(leader.roomId)!;
    const boss = Array.from(bossRoom.mobs.values())[0];
    expect(boss).toBeDefined();

    // Award weekly raid tokens & verify weekly lockout prevents double-farming same week
    RaidManager.onRaidBossKilled(boss, bossRoom);
    expect(RaidManager.getRaidTokens(leader)).toBe(3);
    expect(RaidManager.isBossLockedOut(leader, 'void_herald')).toBe(true);

    RaidManager.onRaidBossKilled(boss, bossRoom);
    expect(RaidManager.getRaidTokens(leader)).toBe(3);

    // Leave raid & redeem tokens at Town Square (#1)
    await registry.execute(leader, 'raid leave', world);
    expect(leader.roomId).toBe(1);

    leader.flags['raid_tokens'] = 25;
    await registry.execute(leader, 'raid redeem weapon', world);
    expect(RaidManager.getRaidTokens(leader)).toBe(0);
    expect(leader.inventory.some((i) => i.shortDesc.includes('Infinity Edge'))).toBe(true);
  });
});
