import { describe, expect, it } from 'vitest';
import { CommandRegistry } from '../src/commands/CommandRegistry.js';
import { Room } from '../src/world/Room.js';
import { createTestPlayer, createTestWorld } from './helpers/testFixtures.js';

describe('Builder mobcounts Command', () => {
  it('lists all mobs in the player current zone with spawn point counts, per-room max, and per-zone total', async () => {
    const { world } = createTestWorld();
    world.zones.set(1, {
      id: 1,
      name: 'Whispering Woods',
      minLevel: 1,
      maxLevel: 10,
      resetIntervalMinutes: 15,
    });
    world.rooms.set(
      2,
      new Room({
        id: 2,
        zoneId: 1,
        title: 'Deep Glade',
        description: 'Trees.',
        exits: {},
        flags: [],
      }),
    );

    world.mobPrototypes.set(12, {
      id: 12,
      zoneId: 1,
      keywords: 'timber wolf',
      shortDesc: 'a timber wolf',
      longDesc: 'A wolf.',
      level: 4,
      maxHp: 80,
      damageDice: '1d6+2',
      expReward: 50,
      goldReward: 10,
      aiFlags: ['WANDER'],
    });

    // 2 spawn points in the zone, each loading up to 2 wolves per room (4 total in zone)
    world.roomSpawns.set(1, {
      id: 1,
      roomId: 1,
      kind: 'MOB',
      templateId: 12,
      maxRoom: 2,
      maxWorld: 10,
      loadChance: 100,
      mobLoads: [],
    });
    world.roomSpawns.set(2, {
      id: 2,
      roomId: 2,
      kind: 'MOB',
      templateId: 12,
      maxRoom: 2,
      maxWorld: 10,
      loadChance: 100,
      mobLoads: [],
    });
    world.rebuildSpawnIndex();
    world.resetZone(1);

    const registry = new CommandRegistry();

    const builder = createTestPlayer({ role: 'BUILDER', roomId: 1 });
    await registry.execute(builder, 'mobcounts', world);

    const out = (builder.session as unknown as { sentLines: string[] }).sentLines.join('\n');
    expect(out).toContain('Whispering Woods');
    expect(out).toContain('#12');
    expect(out).toContain('a timber wolf');
    expect(out).toContain('2 spawn point(s) | 4 max zone load | 2 currently live');
  });
});
