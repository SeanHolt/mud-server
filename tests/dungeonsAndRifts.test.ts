import { describe, expect, it } from 'vitest';
import { createTestMob, createTestPlayer, createTestWorld } from './helpers/testFixtures.js';
import { DungeonManager } from '../src/world/DungeonManager.js';
import { DungeonTemplate } from '../src/world/World.js';

describe('Instanced Dungeons & 70/30 Party Scaling', () => {
  const sampleDungeon: DungeonTemplate = {
    id: 1,
    name: 'Shadowfang Vault',
    dungeonType: 'DUNGEON',
    minLevel: 10,
    maxLevel: 50,
    maxPlayers: 3,
    scaleToParty: true,
    generationMode: 'DYNAMIC',
    roomCount: 6,
    startRoomId: null,
    endRoomId: null,
    trashMobIds: [1],
    bossMobId: 2,
    cooldownMinutes: 0,
  };

  it('computes 70/30 average/max party blend clamped to dungeon level bounds', () => {
    const p1 = createTestPlayer({ characterId: 1, level: 20 });
    const p2 = createTestPlayer({ characterId: 2, level: 20 });
    const p3 = createTestPlayer({ characterId: 3, level: 50 });

    // Avg = 30, Max = 50 => round(30 * 0.7 + 50 * 0.3) = round(21 + 15) = 36
    expect(DungeonManager.computeTargetLevel([p1, p2, p3], sampleDungeon)).toBe(36);

    const fixedDungeon: DungeonTemplate = { ...sampleDungeon, scaleToParty: false };
    expect(DungeonManager.computeTargetLevel([p1, p2, p3], fixedDungeon)).toBeNull();
  });

  it('enforces maxPlayers limit and level brackets when starting an instance', async () => {
    const { world } = createTestWorld();
    const members = [
      createTestPlayer({ characterId: 1, level: 25 }),
      createTestPlayer({ characterId: 2, level: 25 }),
      createTestPlayer({ characterId: 3, level: 25 }),
      createTestPlayer({ characterId: 4, level: 25 }),
    ];

    const tooMany = await DungeonManager.startInstance(members[0], members, sampleDungeon, world);
    expect(tooMany.ok).toBe(false);
    expect(tooMany.message).toContain('at most 3');

    const underLevel = [createTestPlayer({ characterId: 5, name: 'Rookie', level: 4 })];
    const lowRes = await DungeonManager.startInstance(underLevel[0], underLevel, sampleDungeon, world);
    expect(lowRes.ok).toBe(false);
    expect(lowRes.message).toContain('Level 10–50');
  });

  it('generates isolated dynamic rooms with scaled mobs and final boss', async () => {
    const { world } = createTestWorld();
    world.mobPrototypes.set(1, {
      id: 1,
      zoneId: 1,
      keywords: 'vault guard',
      shortDesc: 'a vault guard',
      longDesc: 'A guard.',
      level: 10,
      maxHp: 100,
      damageDice: '2d6+4',
      expReward: 100,
      goldReward: 25,
      aiFlags: ['AGGRESSIVE'],
      spawnRoomId: null,
    });
    world.mobPrototypes.set(2, {
      id: 2,
      zoneId: 1,
      keywords: 'overlord boss',
      shortDesc: 'Vault Overlord',
      longDesc: 'The boss.',
      level: 12,
      maxHp: 300,
      damageDice: '3d8+8',
      expReward: 500,
      goldReward: 200,
      aiFlags: ['SENTINEL'],
      spawnRoomId: null,
    });

    const soloHero = createTestPlayer({ characterId: 10, level: 30 });
    const res = await DungeonManager.startInstance(soloHero, [soloHero], sampleDungeon, world);
    expect(res.ok).toBe(true);
    expect(res.instance?.roomIds.length).toBe(6);
    expect(res.instance?.scaledLevel).toBe(30);

    const bossRoom = world.rooms.get(res.instance!.bossRoomId)!;
    const bossMob = bossRoom.mobs.get(res.instance!.bossInstanceId!)!;
    expect(bossMob.level).toBe(30);
    expect(bossMob.maxHp).toBeGreaterThan(300);

    // Clean up instance after test
    await DungeonManager.closeInstance(res.instance!, world);
    expect(DungeonManager.getInstanceForPlayer(soloHero.characterId)).toBeUndefined();
  });
});
