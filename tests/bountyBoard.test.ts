import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/db/index.js', () => {
  let nextId = 1;
  return {
    db: {
      insert: () => ({
        values: (vals: Record<string, unknown>) => ({
          returning: async () => [{ id: nextId++, createdAt: new Date(), claimedByName: null, ...vals }],
        }),
      }),
      update: () => ({
        set: () => ({
          where: () => ({
            returning: async () => [],
          }),
        }),
      }),
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [],
          }),
        }),
      }),
    },
  };
});

import { BountyManager } from '../src/world/BountyManager.js';
import { createTestMob, createTestPlayer, createTestWorld } from './helpers/testFixtures.js';

describe('Bounty Board & Hit Contracts (`BountyManager`)', () => {
  it('escrows gold on player bounties and pays out the full reward on PvP defeat', async () => {
    const { world, room } = createTestWorld();
    const issuer = createTestPlayer({ characterId: 1, name: 'Aurelius', gold: 1000 });
    const target = createTestPlayer({ characterId: 2, name: 'Shadowblade', gold: 200 });
    const hunter = createTestPlayer({ characterId: 3, name: 'Roland', gold: 100 });

    for (const p of [issuer, target, hunter]) {
      room.players.set(p.characterId, p);
      world.players.set(p.characterId, p);
    }

    await BountyManager.placePlayerBounty(issuer, 'Shadowblade', 400, world);
    expect(issuer.gold).toBe(600);
    expect(BountyManager.getActiveBounties(world).length).toBe(1);

    await BountyManager.onPlayerDefeated(hunter, target, world);
    expect(hunter.gold).toBe(500);
    expect(BountyManager.getActiveBounties(world).length).toBe(0);
  });

  it('pays out monster hit contracts automatically when the target mob is slain', async () => {
    const { world, room } = createTestWorld();
    const issuer = createTestPlayer({ characterId: 1, name: 'Aurelius', gold: 1000 });
    const hunter = createTestPlayer({ characterId: 2, name: 'Roland', gold: 50 });
    const dragonProto = {
      id: 99,
      zoneId: 4,
      keywords: 'ignis dragon',
      shortDesc: '{RIgnis the Crimson Wyrm{x',
      longDesc: 'A colossal dragon.',
      level: 40,
      maxHp: 2000,
      damageDice: '3d10+10',
      expReward: 1500,
      goldReward: 500,
      aiFlags: ['SENTINEL'],
    };
    world.mobPrototypes.set(99, dragonProto);

    await BountyManager.placeMobBounty(issuer, dragonProto, 300, world);
    expect(issuer.gold).toBe(700);

    const liveDragon = createTestMob({ templateId: 99, shortDesc: dragonProto.shortDesc, roomId: room.id });
    await BountyManager.onMobKilled(hunter, liveDragon, world);
    expect(hunter.gold).toBe(350);
    expect(BountyManager.getActiveBounties(world).length).toBe(0);
  });
});
