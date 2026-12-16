import { describe, expect, it } from 'vitest';
import { CombatManager } from '../src/combat/CombatManager.js';
import { MAX_PLAYER_LEVEL } from '../src/world/Constants.js';
import { createTestPlayer } from './helpers/testFixtures.js';

describe('Monk Martial Arts Combat Scaling & Weapon Restrictions', () => {
  it('scales Monk unarmed fist damageDice from Level 1 up to endgame weapon tier at MAX_PLAYER_LEVEL', () => {
    expect(CombatManager.getMonkUnarmedDice(1)).toBe('1d6+2');
    expect(CombatManager.getMonkUnarmedDice(50)).toBe('6d9+35');
    expect(CombatManager.getMonkUnarmedDice(MAX_PLAYER_LEVEL)).toBe('11d12+69');
  });

  it('grants 1 to 10 attacks per round every 10 levels when unarmed or wielding a staff', () => {
    const lvl1Monk = createTestPlayer({ characterClass: 'MONK', level: 1 });
    const lvl50Monk = createTestPlayer({ characterClass: 'MONK', level: 50 });
    const lvl100Monk = createTestPlayer({
      characterClass: 'MONK',
      level: MAX_PLAYER_LEVEL,
      equipment: {
        WIELD: {
          templateId: 50,
          keywords: 'dragonbone quarterstaff staff',
          shortDesc: 'a dragonbone quarterstaff',
          longDesc: 'A staff.',
          itemType: 'WEAPON',
          wearSlot: 'WIELD',
          properties: { damageDice: '8d10+45' },
        },
      },
    });

    expect(CombatManager.getAttackCount(lvl1Monk)).toBe(1);
    expect(CombatManager.getAttackCount(lvl50Monk)).toBe(6);
    expect(CombatManager.getAttackCount(lvl100Monk)).toBe(10);
  });

  it('caps Monk attacks at 1 when wielding any non-staff weapon (e.g. sword)', () => {
    const swordMonk = createTestPlayer({
      characterClass: 'MONK',
      level: MAX_PLAYER_LEVEL,
      equipment: {
        WIELD: {
          templateId: 10,
          keywords: 'steel longsword sword',
          shortDesc: 'a steel longsword',
          longDesc: 'A sword.',
          itemType: 'WEAPON',
          wearSlot: 'WIELD',
          properties: { damageDice: '5d10+30' },
        },
      },
    });

    expect(CombatManager.isValidMonkWeapon(swordMonk.equipment['WIELD'])).toBe(false);
    expect(CombatManager.getAttackCount(swordMonk)).toBe(1);
  });
});
