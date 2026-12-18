import { describe, expect, it } from 'vitest';
import { createTestWorld } from './helpers/testFixtures.js';

describe('Zone Reset Door Restoration', () => {
  it('closes and re-locks opened/unlocked doors when world.resetZone() runs', () => {
    const { world, room } = createTestWorld();
    room.exits['north'] = {
      targetRoomId: 2,
      doorFlags: ['DOOR', 'CLOSED', 'LOCKED'],
      keyItemId: 99,
    };

    // Snapshot default state via an initial reset
    world.resetZone(room.zoneId);

    // Simulate player unlocking and opening the door
    room.exits['north'].doorFlags = ['DOOR'];
    expect(room.exits['north'].doorFlags).not.toContain('CLOSED');
    expect(room.exits['north'].doorFlags).not.toContain('LOCKED');

    // Zone reset restores CLOSED & LOCKED flags
    world.resetZone(room.zoneId);
    expect(room.exits['north'].doorFlags).toEqual(['DOOR', 'CLOSED', 'LOCKED']);
  });
});
