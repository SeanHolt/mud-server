import { describe, expect, it } from 'vitest';
import { CommandRegistry } from '../src/commands/CommandRegistry.js';
import { NpcAiManager } from '../src/engine/NpcAiManager.js';
import { FactionManager } from '../src/world/FactionManager.js';
import { createTestMob, createTestPlayer, createTestWorld } from './helpers/testFixtures.js';

describe('NPC Faction Reputation, Dynamic KOS & Vendor Standing', () => {
  it('shifts standing & rival spillover on kills, triggers KOS aggro when Hated, and adjusts vendor trade/prices', async () => {
    const { world, room } = createTestWorld();
    room.flags = []; // Allow combat in test room

    const player = createTestPlayer({ gold: 500 });
    room.players.set(player.characterId, player);

    const guard = createTestMob({
      keywords: 'midgaard watchman',
      shortDesc: 'a Midgaard watchman',
      aiFlags: ['SENTINEL', 'FACTION_MIDGAARD'],
    });
    room.mobs.set(guard.instanceId, guard);

    // Initially Neutral/Friendly -> non-aggressive guard does NOT attack
    NpcAiManager.processAiTick(world, () => {});
    expect(guard.targetId).toBeUndefined();

    // Killing Midgaard mobs drops MIDGAARD standing and raises rival SYNDICATE & UNDEAD standing
    const startSyndicate = FactionManager.getStanding(player, 'SYNDICATE');
    FactionManager.onMobKilled(player, guard, world);
    expect(FactionManager.getStanding(player, 'MIDGAARD')).toBeLessThan(150);
    expect(FactionManager.getStanding(player, 'SYNDICATE')).toBeGreaterThan(startSyndicate);

    // Drop MIDGAARD to Hated (-2000) -> guard becomes KOS and attacks on sight!
    player.reputation.set('MIDGAARD', -2000);
    NpcAiManager.processAiTick(world, () => {});
    expect(guard.targetId).toBe(String(player.characterId));

    // Hostile/Hated vendor refuses service
    const merchant = createTestMob({
      keywords: 'midgaard armorer',
      shortDesc: 'the Midgaard armorer',
      aiFlags: ['SENTINEL', 'SHOPKEEPER', 'FACTION_MIDGAARD', 'SHOP_1'],
    });
    room.mobs.set(merchant.instanceId, merchant);

    const registry = new CommandRegistry();
    await registry.execute(player, 'list', world);
    const out = (player.session as unknown as { sentLines: string[] }).sentLines.join('\n');
    expect(out).toContain('do not deal with');
  });
  it('awards positive faction standing and rival spillover when completing a quest', async () => {
    const { world, room } = createTestWorld();
    const giver = createTestMob({
      templateId: 77,
      keywords: 'captain valen',
      shortDesc: 'Captain Valen',
      aiFlags: ['SENTINEL', 'FACTION_MIDGAARD'],
    });
    room.mobs.set(giver.instanceId, giver);

    world.quests.set(901, {
      id: 901,
      giverMobId: 77,
      name: 'Clear the Outskirts',
      introText: 'Help us!',
      progressText: 'Defeat 1 bandit.',
      completeText: 'Well done!',
      minLevel: 1,
      questType: 'KILL_MOB',
      targetId: 5,
      targetCount: 1,
      expReward: 200,
      goldReward: 50,
      itemRewardId: null,
    });

    const player = createTestPlayer();
    player.flags['quest_901'] = 'ACTIVE';
    player.flags['quest_901_count'] = 1;
    room.players.set(player.characterId, player);

    const startMidgaard = FactionManager.getStanding(player, 'MIDGAARD');
    const startSyndicate = FactionManager.getStanding(player, 'SYNDICATE');

    const registry = new CommandRegistry();
    await registry.execute(player, 'talk captain', world);

    expect(player.flags.quest_901).toBe('COMPLETED');
    expect(FactionManager.getStanding(player, 'MIDGAARD')).toBeGreaterThan(startMidgaard);
    expect(FactionManager.getStanding(player, 'SYNDICATE')).toBeLessThan(startSyndicate);
  });
});
