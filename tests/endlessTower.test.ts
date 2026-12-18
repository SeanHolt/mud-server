import { describe, expect, it } from 'vitest';
import { CommandRegistry } from '../src/commands/CommandRegistry.js';
import { registerAllCoreCommands } from '../src/commands/index.js';
import { EndlessTowerManager } from '../src/world/EndlessTowerManager.js';
import { createTestPlayer, createTestWorld } from './helpers/testFixtures.js';

describe('Endless Astral Spire (Auto-Climb, Group Roll Chest & Floor-Scaled Gear)', () => {
  it('auto-advances floors when cleared, awards Tower Tokens, queues loot, and scales redeemed set gear by highest floor', async () => {
    const { world, room } = createTestWorld();
    const p1 = createTestPlayer({ level: 100, roomId: room.id });
    room.players.set(p1.characterId, p1);
    world.players.set(p1.characterId, p1);

    const run = EndlessTowerManager.startRun([p1], world);
    expect(run.floor).toBe(1);
    const floor1Room = world.rooms.get(run.currentRoomId)!;
    expect(floor1Room.mobs.size).toBeGreaterThan(0);

    // Clear all mobs on Floor 1 -> awards +1 Tower Token, records Floor 1 best, auto-advances to Floor 2!
    const mobsF1 = Array.from(floor1Room.mobs.values());
    for (const m of mobsF1) {
      floor1Room.mobs.delete(m.instanceId);
      EndlessTowerManager.onMobKilledInTower(m, floor1Room, world);
    }

    expect(run.floor).toBe(2);
    expect(EndlessTowerManager.getTokens(p1)).toBe(1);
    expect(EndlessTowerManager.getHighestFloor(p1)).toBe(1);

    // Finish run & redeem floor-scaled weapon
    const registry = new CommandRegistry();
    registerAllCoreCommands(registry);

    await registry.execute(p1, 'tower leave', world);
    expect(p1.roomId).toBe(1);

    p1.flags['tower_tokens'] = 30;
    p1.flags['tower_best_floor'] = 25;
    await registry.execute(p1, 'tower redeem weapon', world);

    const forged = p1.inventory.find((i) => i.shortDesc.includes('Starfall Infinity Blade'));
    expect(forged).toBeDefined();
    expect(forged!.shortDesc).toContain('[Floor 25]');
    expect(forged!.properties.hitroll).toBe(19); // 14 base + 5 (Floor 25 / 5)
  });
});
