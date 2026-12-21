import { describe, expect, it } from 'vitest';
import { Room } from '../src/world/Room.js';
import { createTestWorld } from './helpers/testFixtures.js';

describe('Zone Reset World & Room Spawn Limits', () => {
  it('enforces maxWorld and maxRoom limits for mobs and floor items on resetWorld()', () => {
    const { world, room: room1 } = createTestWorld();
    const room2 = new Room({
      id: 2,
      zoneId: 1,
      title: 'East Gate',
      description: 'An eastern gate.',
      exits: {},
      flags: [],
    });
    world.rooms.set(2, room2);

    world.mobPrototypes.set(10, {
      id: 10,
      zoneId: 1,
      keywords: 'roaming dragon',
      shortDesc: 'a roaming dragon',
      longDesc: 'A dragon prowls.',
      level: 30,
      maxHp: 500,
      damageDice: '3d8+5',
      expReward: 500,
      goldReward: 100,
      aiFlags: ['WANDER'],
    });

    world.itemPrototypes.set(20, {
      id: 20,
      zoneId: 1,
      keywords: 'marble fountain',
      shortDesc: 'a marble fountain',
      longDesc: 'Clear water bubbles from a marble fountain.',
      itemType: 'MISC',
      wearSlot: null,
      setName: null,
      properties: {},
    });

    // Register roomSpawns entries for room1 with maxWorld = 1, maxRoom = 1
    world.roomSpawns.set(1, {
      id: 1,
      roomId: 1,
      kind: 'MOB',
      templateId: 10,
      maxRoom: 1,
      maxWorld: 1,
      loadChance: 100,
      mobLoads: [],
    });
    world.roomSpawns.set(2, {
      id: 2,
      roomId: 1,
      kind: 'ITEM',
      templateId: 20,
      maxRoom: 1,
      maxWorld: 1,
      loadChance: 100,
      mobLoads: [],
    });

    world.resetWorld();
    expect(room1.mobs.size).toBe(1);
    expect(room1.items.length).toBe(1);

    // Simulate the roaming dragon wandering into room2
    const [dragon] = Array.from(room1.mobs.values());
    room1.mobs.delete(dragon.instanceId);
    dragon.roomId = 2;
    room2.mobs.set(dragon.instanceId, dragon);

    // Next reset must NOT spawn a duplicate dragon because maxWorld = 1 is still active in room2
    world.resetWorld();
    expect(room1.mobs.size).toBe(0);
    expect(room2.mobs.size).toBe(1);
    expect(room1.items.length).toBe(1);
  });
});
