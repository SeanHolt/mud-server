import { describe, expect, it } from 'vitest';
import { createTestMob, createTestPlayer, createTestWorld } from './helpers/testFixtures.js';
import { FactionManager } from '../src/world/FactionManager.js';
import { NpcAiManager } from '../src/engine/NpcAiManager.js';
import { CommandRegistry } from '../src/commands/CommandRegistry.js';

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
});
