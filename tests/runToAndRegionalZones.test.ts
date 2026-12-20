import { describe, expect, it } from 'vitest';
import { CommandRegistry } from '../src/commands/CommandRegistry.js';
import { Room } from '../src/world/Room.js';
import { createTestPlayer, createTestWorld } from './helpers/testFixtures.js';

describe('BFS Auto-Run (`runto`) Navigation Command', () => {
  it('recalls to Town Square (#1) and queues shortest path commands to the target area', async () => {
    const { world, room: townSquare } = createTestWorld();
    const northRoad = new Room({
      id: 2,
      zoneId: 1,
      title: 'North Road',
      description: 'Road north.',
      exits: { south: { targetRoomId: 1 }, east: { targetRoomId: 3, doorFlags: ['CLOSED'] } },
      flags: [],
    });
    const fenEntrance = new Room({
      id: 3,
      zoneId: 2,
      title: 'Whispering Fen Entrance',
      description: 'Misty bog.',
      exits: { west: { targetRoomId: 2 } },
      flags: [],
    });

    townSquare.exits['north'] = { targetRoomId: 2 };
    world.rooms.set(2, northRoad);
    world.rooms.set(3, fenEntrance);
    world.zones.set(1, { name: 'Midgaard', minLevel: 1, maxLevel: 10, id: 1, resetIntervalMinutes: 5 });
    world.zones.set(2, {
      name: 'Whispering Fen & Boglands',
      minLevel: 8,
      maxLevel: 16,
      id: 2,
      resetIntervalMinutes: 5,
    });

    const player = createTestPlayer({ roomId: 3, moves: 100, maxMoves: 100 });
    fenEntrance.players.set(player.characterId, player);
    world.players.set(player.characterId, player);

    const registry = new CommandRegistry();
    await registry.execute(player, 'runto whispering', world);

    // Recalled to Town Square (#1) and queued: north -> unlock east -> open east -> east
    expect(player.roomId).toBe(1);
    expect(player.session.commandQueue).toEqual(['north', 'unlock east', 'open east', 'east']);

    // Drain the queued commands step-by-step just like GameEngine pulse
    while (player.session.commandQueue.length > 0) {
      const cmd = player.session.commandQueue.shift()!;
      await registry.execute(player, cmd, world);
    }

    expect(player.roomId).toBe(3);
  });
});
