import { describe, expect, it } from 'vitest';
import { createTestMob, createTestPlayer, createTestWorld } from './helpers/testFixtures.js';
import { BossMechanicsManager } from '../src/combat/BossMechanics.js';

describe('Boss Special Combat Abilities & Enrage Mechanics', () => {
  it('triggers ENRAGE_50 once boss HP drops to or below 50%', () => {
    const { world, room } = createTestWorld();
    const hero = createTestPlayer({ characterId: 1, hp: 500, maxHp: 500 });
    const dragon = createTestMob({
      instanceId: 'boss-dragon-1',
      shortDesc: 'Ignis the Crimson Wyrm',
      level: 30,
      hp: 1000,
      maxHp: 1000,
      aiFlags: ['SENTINEL', 'ENRAGE_50'],
    });

    room.players.set(hero.characterId, hero);
    room.mobs.set(dragon.instanceId, dragon);
    hero.targetId = dragon.instanceId;

    // Above 50% HP -> not enraged
    BossMechanicsManager.processBossRound(dragon, [hero], room, world, () => {});
    expect(BossMechanicsManager.isEnraged(dragon)).toBe(false);

    // Drop to 50% HP -> enrages immediately
    dragon.hp = 500;
    BossMechanicsManager.processBossRound(dragon, [hero], room, world, () => {});
    expect(BossMechanicsManager.isEnraged(dragon)).toBe(true);

    BossMechanicsManager.cleanupMob(dragon.instanceId);
    expect(BossMechanicsManager.isEnraged(dragon)).toBe(false);
  });

  it('spawns 2 summoned minions when SUMMON_ADDS boss drops below 65% HP', () => {
    const { world, room } = createTestWorld();
    const hero = createTestPlayer({ characterId: 2, hp: 500, maxHp: 500 });
    const necromancer = createTestMob({
      instanceId: 'boss-necro-1',
      shortDesc: 'Malakor the Undying',
      level: 25,
      hp: 600,
      maxHp: 1000,
      aiFlags: ['SENTINEL', 'SUMMON_ADDS'],
    });

    room.players.set(hero.characterId, hero);
    room.mobs.set(necromancer.instanceId, necromancer);
    hero.targetId = necromancer.instanceId;

    BossMechanicsManager.processBossRound(necromancer, [hero], room, world, () => {});
    // 1 boss + 2 summoned adds = 3 mobs in room
    expect(room.mobs.size).toBe(3);

    BossMechanicsManager.cleanupMob(necromancer.instanceId);
  });
});
