import { describe, expect, it } from 'vitest';
import { WorldEventManager } from '../src/world/WorldEventManager.js';
import { createTestPlayer, createTestWorld } from './helpers/testFixtures.js';

describe('Dynamic World Events & Rotating Invasions (`WorldEventManager`)', () => {
  it('spawns invasion waves in a target zone, tracks kills, and distributes rewards upon clearing Wave 2', () => {
    const { world, room } = createTestWorld();
    room.flags = [];
    world.zones.set(1, { id: 1, name: 'Midgaard', minLevel: 1, maxLevel: 10, resetIntervalMinutes: 1 });

    const player = createTestPlayer({ characterId: 1, name: 'Roland', roomId: 1, gold: 100 });
    room.players.set(player.characterId, player);
    world.players.set(player.characterId, player);

    const ev = WorldEventManager.startEvent(world, 'abyssal_incursion', 1);
    expect(ev).not.toBeNull();
    expect(ev!.currentWave).toBe(1);
    expect(ev!.spawnedInstanceIds.size).toBeGreaterThan(0);
    expect(WorldEventManager.getZoneXpMultiplier(1)).toBe(1.25);

    const wave1Mobs = Array.from(room.mobs.values());
    for (const m of wave1Mobs) {
      room.mobs.delete(m.instanceId);
      WorldEventManager.onMobKilled(player, m, room, world);
    }

    expect(WorldEventManager.getActiveEvent()?.currentWave).toBe(2);

    const wave2Mobs = Array.from(room.mobs.values());
    for (const m of wave2Mobs) {
      room.mobs.delete(m.instanceId);
      WorldEventManager.onMobKilled(player, m, room, world);
    }

    expect(WorldEventManager.getActiveEvent()).toBeNull();
    expect(player.gold).toBeGreaterThan(100);
  });
});
