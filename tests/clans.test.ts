import { describe, expect, it } from 'vitest';
import { ClanManager } from '../src/world/ClanManager.js';
import { createTestPlayer, createTestWorld } from './helpers/testFixtures.js';

describe('Clans, Clan Halls, Stat-Budget Forge & Gear Confiscation', () => {
  it('enforces level-scaled stat budgets and dice limits on custom clan gear', () => {
    const lowBudget = ClanManager.getStatBudgetForLevel(5);
    expect(lowBudget.maxStatPoints).toBe(4);
    expect(lowBudget.maxAc).toBe(4);

    // Rejects overpowered Level 5 weapon
    const rejected = ClanManager.validateDesignStats(5, 'WEAPON', {
      damageDice: '4d10+15',
      str: 5,
      damroll: 5,
    });
    expect(rejected.ok).toBe(false);

    // Accepts balanced Level 25 weapon within budget
    const accepted = ClanManager.validateDesignStats(25, 'WEAPON', {
      damageDice: '3d8+6',
      hitroll: 4,
      damroll: 4,
      str: 3,
    });
    expect(accepted.ok).toBe(true);
  });

  it('confiscates equipped and carried clan gear when a member leaves or is kicked', () => {
    const player = createTestPlayer({
      clan: { clanId: 7, clanName: 'Iron Vanguard', clanTag: 'IRON', rank: 'MEMBER' },
      inventory: [
        {
          templateId: 1,
          keywords: 'iron clan blade',
          shortDesc: '{Y[IRON]{x Vanguard Blade',
          longDesc: 'A clan blade.',
          itemType: 'WEAPON',
          wearSlot: 'WIELD',
          properties: { clanId: 7, bound: true },
        },
        {
          templateId: 3,
          keywords: 'healing potion',
          shortDesc: 'a crimson healing potion',
          longDesc: 'A potion.',
          itemType: 'CONSUMABLE',
          wearSlot: null,
          properties: { healHp: 50 },
        },
      ],
      equipment: {
        BODY: {
          templateId: 2,
          keywords: 'iron clan plate',
          shortDesc: '{Y[IRON]{x Vanguard Plate',
          longDesc: 'Clan armor.',
          itemType: 'ARMOR',
          wearSlot: 'BODY',
          properties: { clanId: 7, bound: true, ac: 10 },
        },
      },
    });

    // While in Clan #7, gear stays intact
    expect(ClanManager.stripInvalidClanGear(player)).toBe(0);
    expect(player.inventory.length).toBe(2);
    expect(player.equipment['BODY']).toBeDefined();

    // After leaving/kicked (clan = null), both clan items are confiscated while normal potion stays
    player.clan = null;
    expect(ClanManager.stripInvalidClanGear(player)).toBe(2);
    expect(player.inventory.length).toBe(1);
    expect(player.inventory[0].itemType).toBe('CONSUMABLE');
    expect(player.equipment['BODY']).toBeUndefined();
  });

  it('creates an isolated SAFE Clan Hall room per clan', () => {
    const { world } = createTestWorld();
    const hall = ClanManager.ensureClanHallRoom(
      { id: 3, name: 'Astral Order', tag: 'ASTRAL', motd: 'Stars guide us.' },
      world,
    );
    expect(hall.id).toBe(-50003);
    expect(hall.flags).toContain('SAFE');
    expect(hall.flags).toContain('FORGE');
  });
});
