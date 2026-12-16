import { describe, expect, it } from 'vitest';
import { MercenaryManager } from '../src/world/MercenaryManager.js';
import { createTestMob, createTestPlayer, createTestWorld } from './helpers/testFixtures.js';

describe('Hired AI NPC Mercenaries (Leveling, Gear, Combat AI & Death Penalty)', () => {
  it('scales hire costs, levels up on 30% XP share, and loses 1 level on defeat', () => {
    const { room } = createTestWorld();
    const player = createTestPlayer({ level: 20, maxHp: 500, hp: 500 });

    expect(MercenaryManager.getHireCost(10)).toBe(25000);
    const tank = MercenaryManager.buildScaledMercenary('TANK', 10, 'Vanguard Thorne');
    tank.equipment['WIELD'] = {
      templateId: 5,
      keywords: 'steel sword',
      shortDesc: 'a steel sword',
      longDesc: 'A sword.',
      itemType: 'WEAPON',
      wearSlot: 'WIELD',
      properties: { damageDice: '3d8+10', damroll: 5 },
    };
    player.mercenaries.set('TANK', tank);

    const mob = createTestMob({ hp: 400, maxHp: 400, targetId: String(player.characterId) });
    room.mobs.set(mob.instanceId, mob);

    MercenaryManager.executeMercenaryCombatTurn(player, tank, mob, room, () => 20);
    expect(mob.targetId).toBe(`merc:${player.characterId}`);
    expect(mob.hp).toBeLessThan(400);

    MercenaryManager.awardMercenaryExp(player, tank, 50000);
    expect(tank.level).toBe(14);

    MercenaryManager.handleMercenaryDefeat(player, tank, room);
    expect(tank.level).toBe(13);
    expect(tank.isSummoned).toBe(false);
    expect(tank.isIncapacitated).toBe(true);
  });
});
