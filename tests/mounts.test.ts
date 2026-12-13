import { describe, expect, it } from 'vitest';
import { createTestPlayer, createTestWorld } from './helpers/testFixtures.js';
import {
  getActiveMountDef,
  getBonusMountCapacity,
  getEffectiveMoveCost,
} from '../src/world/MountCatalog.js';

describe('Mounts & Outdoor Movement/Capacity Modifiers', () => {
  it('halves outdoor movement cost and expands carry capacity when mounted', () => {
    const { room: outdoorRoom } = createTestWorld();
    const indoorRoom = { ...outdoorRoom, id: 2, flags: ['INDOORS'] } as typeof outdoorRoom;

    const rider = createTestPlayer({
      mounts: new Map([
        ['gryphon', { mountKey: 'gryphon', customName: 'Suncrest Royal Gryphon' }],
      ]),
      activeMountKey: null,
    });

    // Unmounted baseline
    expect(getActiveMountDef(rider)).toBeUndefined();
    expect(getBonusMountCapacity(rider)).toBe(0);
    expect(getEffectiveMoveCost(rider, outdoorRoom, 2)).toBe(2);

    // Mounted on Gryphon
    rider.activeMountKey = 'gryphon';
    expect(getActiveMountDef(rider)?.name).toBe('Suncrest Royal Gryphon');
    expect(getBonusMountCapacity(rider)).toBe(40);
    expect(getEffectiveMoveCost(rider, outdoorRoom, 2)).toBe(1);
    expect(getEffectiveMoveCost(rider, indoorRoom, 2)).toBe(2);
  });
});
