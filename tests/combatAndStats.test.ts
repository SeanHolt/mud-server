import { describe, expect, it } from 'vitest';
import { AscensionManager } from '../src/combat/AscensionSinks.js';
import { CombatManager, getExpForNextLevel, MAX_PLAYER_LEVEL } from '../src/combat/CombatManager.js';
import { TalentManager } from '../src/combat/Talents.js';
import { ItemStats } from '../src/world/ItemStats.js';
import { createTestMob, createTestPlayer } from './helpers/testFixtures.js';

describe('Combat & Stat Aggregation', () => {
  it('computes quadratic XP curve per level', () => {
    expect(getExpForNextLevel(1)).toBe(100);
    expect(getExpForNextLevel(10)).toBe(7750);
    expect(getExpForNextLevel(MAX_PLAYER_LEVEL)).toBe(0);
  });

  it('aggregates equipment stats and Paragon bonuses into ItemStats', () => {
    const player = createTestPlayer({
      stats: { str: 14, dex: 12, con: 14, int: 10, wis: 10 },
      paragon: { might: 4, arcana: 2, fortune: 3 },
      equipment: {
        WIELD: {
          templateId: 10,
          keywords: 'sword',
          shortDesc: 'a steel sword',
          longDesc: 'A steel sword.',
          itemType: 'WEAPON',
          wearSlot: 'WIELD',
          properties: { hitroll: 3, damroll: 5, str: 2 },
        },
      },
    });

    const bonuses = ItemStats.getBonuses(player);
    // Might 4 => +20 MaxHP, +4 Damroll; Arcana 2 => +10 MaxMana; Fortune 3 => +3 Hitroll
    expect(bonuses.maxHp).toBe(20);
    expect(bonuses.maxMana).toBe(10);
    expect(bonuses.damroll).toBe(9);
    expect(bonuses.hitroll).toBe(6);
    expect(ItemStats.getEffectiveStat(player, 'str')).toBe(16);
  });

  it('protects ADMIN/BUILDER staff from death unless godmode is disabled', () => {
    const admin = createTestPlayer({ role: 'ADMIN', hp: 0, maxHp: 500 });
    const mob = createTestMob();
    expect(CombatManager.isImmortal(admin)).toBe(true);

    admin.flags['godmode'] = false;
    expect(CombatManager.isImmortal(admin)).toBe(false);
    expect(mob.hp).toBe(100);
  });

  it('tracks Apex Skill Evolutions accurately', () => {
    const mage = createTestPlayer({ characterClass: 'MAGE', level: 50 });
    expect(AscensionManager.isSkillEvolved(mage, 'fireball')).toBe(false);
    mage.evolvedSkills.add('fireball');
    expect(AscensionManager.isSkillEvolved(mage, 'fireball')).toBe(true);
    expect(AscensionManager.getEvolutionDef('fireball')?.apexTitle).toBe('Hellfire Nova');
  });
  it('continues accumulating ascensionExp at MAX_PLAYER_LEVEL after all 25 Talent Points are earned', () => {
    const maxedHero = createTestPlayer({
      level: MAX_PLAYER_LEVEL,
      talentPoints: 25,
      ascensionExp: 400,
    });

    TalentManager.awardMaxLevelExp(maxedHero, 1200);
    expect(maxedHero.talentPoints).toBe(25);
    expect(maxedHero.ascensionExp).toBe(1600);
  });
});
