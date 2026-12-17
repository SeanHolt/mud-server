import type { LivePlayer } from '../world/Entities.js';

export const PARAGON_XP_COST = 2500;
export const SKILL_EVOLUTION_XP_COST = 5000;

export type ParagonBranch = 'might' | 'arcana' | 'fortune';

export interface SkillEvolutionDef {
  skillName: string;
  apexTitle: string;
  damageOrHealMult: number; // +35% base effectiveness
  bonusEffect: 'STUN_1_ROUND' | 'BURN_DOT' | 'SPLASH_50' | 'VAMPIRIC_25' | 'REGEN_HOT' | 'BLEED_DOT';
  description: string;
}

export const SKILL_EVOLUTIONS: Record<string, SkillEvolutionDef> = {
  // Warrior Evolutions
  bash: {
    skillName: 'bash',
    apexTitle: 'Colossal Shield Crush',
    damageOrHealMult: 1.35,
    bonusEffect: 'STUN_1_ROUND',
    description: '+35% damage and concusses the target with a 1-round Stun.',
  },
  cleave: {
    skillName: 'cleave',
    apexTitle: 'Cataclysmic Cleave',
    damageOrHealMult: 1.35,
    bonusEffect: 'BLEED_DOT',
    description: '+35% damage and inflicts a deep bleeding wound for 3 rounds.',
  },
  execute: {
    skillName: 'execute',
    apexTitle: 'Annihilating Guillotine',
    damageOrHealMult: 1.4,
    bonusEffect: 'VAMPIRIC_25',
    description: '+40% damage and restores 25% of damage dealt as HP.',
  },

  // Mage Evolutions
  'magic missile': {
    skillName: 'magic missile',
    apexTitle: 'Astral Barrage',
    damageOrHealMult: 1.35,
    bonusEffect: 'SPLASH_50',
    description: '+35% primary damage and splashes 50% arcane damage to all other enemies in the room.',
  },
  fireball: {
    skillName: 'fireball',
    apexTitle: 'Hellfire Nova',
    damageOrHealMult: 1.35,
    bonusEffect: 'BURN_DOT',
    description: '+35% impact damage and ignites the target with searing flames for 3 rounds.',
  },
  'lightning bolt': {
    skillName: 'lightning bolt',
    apexTitle: 'Tempest Arc',
    damageOrHealMult: 1.35,
    bonusEffect: 'SPLASH_50',
    description: '+35% primary damage and chains 50% lightning damage to all other enemies in the room.',
  },

  // Cleric Evolutions
  smite: {
    skillName: 'smite',
    apexTitle: 'Judgment of the Seraph',
    damageOrHealMult: 1.35,
    bonusEffect: 'VAMPIRIC_25',
    description: '+35% radiant damage and heals the caster for 25% of damage dealt.',
  },
  heal: {
    skillName: 'heal',
    apexTitle: 'Celestial Renewal',
    damageOrHealMult: 1.35,
    bonusEffect: 'REGEN_HOT',
    description: '+35% direct healing and leaves a lingering 3-round restorative aura.',
  },
  'cure serious': {
    skillName: 'cure serious',
    apexTitle: 'Radiant Mending',
    damageOrHealMult: 1.35,
    bonusEffect: 'REGEN_HOT',
    description: '+35% direct healing and leaves a lingering 3-round restorative aura.',
  },

  // Rogue Evolutions
  backstab: {
    skillName: 'backstab',
    apexTitle: 'Phantom Heartseeker',
    damageOrHealMult: 1.35,
    bonusEffect: 'BLEED_DOT',
    description: '+35% ambush damage and causes severe internal bleeding for 3 rounds.',
  },
  assassinate: {
    skillName: 'assassinate',
    apexTitle: 'Reaper’s Execution',
    damageOrHealMult: 1.4,
    bonusEffect: 'VAMPIRIC_25',
    description: '+40% lethal strike damage and siphons 25% of damage dealt as HP.',
  },
  envenom: {
    skillName: 'envenom',
    apexTitle: 'Abyssal Neurotoxin',
    damageOrHealMult: 1.35,
    bonusEffect: 'STUN_1_ROUND',
    description: '+35% venom damage and paralyzes the target for 1 round.',
  },
};

export interface AggregatedParagonBonuses {
  maxHp: number;
  maxMana: number;
  damroll: number;
  hitroll: number;
  spellPowerPct: number;
  goldFindPct: number;
}

export class AscensionManager {
  public static getParagonBonuses(player: LivePlayer): AggregatedParagonBonuses {
    const { might, arcana, fortune } = player.paragon;
    return {
      maxHp: might * 5,
      damroll: might * 1,
      maxMana: arcana * 5,
      spellPowerPct: arcana * 1,
      hitroll: fortune * 1,
      goldFindPct: fortune * 2,
    };
  }

  public static getTotalParagonRanks(player: LivePlayer): number {
    return player.paragon.might + player.paragon.arcana + player.paragon.fortune;
  }

  public static isSkillEvolved(player: LivePlayer, skillName: string): boolean {
    return player.evolvedSkills.has(skillName.toLowerCase());
  }

  public static getEvolutionDef(skillName: string): SkillEvolutionDef | undefined {
    return SKILL_EVOLUTIONS[skillName.toLowerCase()];
  }
}
