import { describe, expect, it } from 'vitest';
import { createTestMob, createTestPlayer } from './helpers/testFixtures.js';
import { TalentManager } from '../src/combat/Talents.js';
import { AffectManager } from '../src/combat/Affects.js';
import { getProficiencyMultiplier, getSkillProficiency } from '../src/commands/TrainPracticeCommands.js';
import { MAX_PLAYER_LEVEL } from '../src/combat/CombatManager.js';

describe('Talents, Timed Affects & Skill Proficiency', () => {
    it('awards Ascension XP milestones and aggregates allocated talent bonuses', () => {
        const hero = createTestPlayer({ level: MAX_PLAYER_LEVEL, talentPoints: 0, ascensionExp: 0 });

        TalentManager.awardMaxLevelExp(hero, 2500);
        expect(hero.talentPoints).toBe(2);
        expect(hero.ascensionExp).toBe(500);

        // Allocate 2 ranks in Titan Heart (bulwark_vitality) and 1 rank in Iron Bastion (bulwark_aegis)
        hero.talents.set('bulwark_vitality', 2);
        hero.talents.set('bulwark_aegis', 1);
        hero.talentPoints = 0;

        expect(TalentManager.getSpentPoints(hero)).toBe(3);
        expect(TalentManager.getTotalEarnedPoints(hero)).toBe(3);

        const bonuses = TalentManager.getBonuses(hero);
        expect(bonuses.maxHp).toBe(80);
        expect(bonuses.con).toBe(2);
        expect(bonuses.ac).toBe(3);
        expect(bonuses.damageMitigationPct).toBe(2);
    });

    it('applies, queries, and clears player and mob status affects', () => {
        const player = createTestPlayer();
        const mob = createTestMob();

        AffectManager.applyToPlayer(player, {
            type: 'BLESS',
            label: 'Blessing',
            isDebuff: false,
            durationSeconds: 60,
            hitrollMod: 2,
        });
        expect(AffectManager.hasPlayerAffect(player, 'BLESS')).toBe(true);
        expect(AffectManager.getPlayerAffectBonuses(player).hitroll).toBe(2);

        AffectManager.clearPlayerAffects(player);
        expect(AffectManager.hasPlayerAffect(player, 'BLESS')).toBe(false);

        AffectManager.applyToMob(mob, {
            type: 'STUN',
            label: 'Shield Slam',
            isDebuff: true,
            durationSeconds: 10,
        });
        expect(AffectManager.hasMobAffect(mob, 'STUN')).toBe(true);
        AffectManager.clearMobAffects(mob.instanceId);
        expect(AffectManager.hasMobAffect(mob, 'STUN')).toBe(false);
    });

    it('scales ability effectiveness from 25% base proficiency up to 100% mastery', () => {
        const player = createTestPlayer();
        expect(getSkillProficiency(player, 'fireball')).toBe(25);
        expect(getProficiencyMultiplier(player, 'fireball')).toBeCloseTo(0.6625, 3);

        player.skillProficiency.set('fireball', 100);
        expect(getProficiencyMultiplier(player, 'fireball')).toBeCloseTo(1.15, 3);
    });
});
