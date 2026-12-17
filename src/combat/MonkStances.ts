import type { LiveItem, LiveMob, LivePlayer } from '../world/Entities.js';

export type PhysicalDamageType = 'PIERCE' | 'SLASH' | 'BLUDGEON' | 'FORCE';

export interface MonkStanceDef {
  key: 'mantis' | 'crane' | 'tiger' | 'dragon';
  name: string;
  damageType: PhysicalDamageType;
  weaponAnalogue: string;
  minLevel: number;
  hitrollBonus: number;
  damrollBonus: number;
  acBonus: number;
  description: string;
}

export const MONK_STANCES: Record<MonkStanceDef['key'], MonkStanceDef> = {
  mantis: {
    key: 'mantis',
    name: 'Praying Mantis Stance',
    damageType: 'PIERCE',
    weaponAnalogue: 'Dagger / Piercing',
    minLevel: 1,
    hitrollBonus: 2,
    damrollBonus: 0,
    acBonus: 0,
    description: 'Rapid, needle-sharp finger strikes that inflict piercing (dagger) damage (+2 Hitroll).',
  },
  crane: {
    key: 'crane',
    name: 'Soaring Crane Stance',
    damageType: 'SLASH',
    weaponAnalogue: 'Sword / Slashing',
    minLevel: 1,
    hitrollBonus: 0,
    damrollBonus: 0,
    acBonus: 3,
    description: 'Sweeping knife-hand arcs that inflict slashing (sword) damage (+3 AC).',
  },
  tiger: {
    key: 'tiger',
    name: 'Crushing Tiger Stance',
    damageType: 'BLUDGEON',
    weaponAnalogue: 'Mace / Bludgeoning',
    minLevel: 1,
    hitrollBonus: 0,
    damrollBonus: 2,
    acBonus: 0,
    description: 'Thunderous palm and heel blows that inflict bludgeoning (mace) damage (+2 Damroll).',
  },
  dragon: {
    key: 'dragon',
    name: 'Astral Dragon Stance',
    damageType: 'FORCE',
    weaponAnalogue: 'Chi / Force',
    minLevel: 35,
    hitrollBonus: 2,
    damrollBonus: 2,
    acBonus: 2,
    description:
      'Channels pure spiritual force, bypassing standard physical armor resistance (+2 Hit/Dam/AC).',
  },
};

export function getActiveMonkStance(player: LivePlayer): MonkStanceDef | null {
  if (player.characterClass !== 'MONK') return null;
  const raw = player.flags['monk_stance'];
  if (typeof raw !== 'string') return null;
  return MONK_STANCES[raw as MonkStanceDef['key']] ?? null;
}

export function getWeaponDamageType(weapon: LiveItem | undefined, player?: LivePlayer): PhysicalDamageType {
  if (player && player.characterClass === 'MONK') {
    const stance = getActiveMonkStance(player);
    if (stance) return stance.damageType;
  }

  if (!weapon) return 'BLUDGEON';
  if (typeof weapon.properties?.damageType === 'string') {
    const explicit = weapon.properties.damageType.toUpperCase();
    if (explicit === 'PIERCE' || explicit === 'SLASH' || explicit === 'BLUDGEON' || explicit === 'FORCE') {
      return explicit;
    }
  }

  const text = `${weapon.keywords} ${weapon.shortDesc}`.toLowerCase();
  if (/\b(dagger|dirk|stiletto|rapier|spear|lance|pike|arrow|trident|needle)\b/.test(text)) {
    return 'PIERCE';
  }
  if (/\b(sword|blade|scimitar|katana|axe|cleaver|halberd|glaive|claw|scythe)\b/.test(text)) {
    return 'SLASH';
  }
  return 'BLUDGEON';
}

export function getDamageTypeMultiplier(mob: LiveMob, dmgType: PhysicalDamageType): number {
  let mult = 1.0;
  if (dmgType !== 'FORCE') {
    if (mob.aiFlags.includes('WEAK_PHYSICAL')) mult *= 1.35;
    if (mob.aiFlags.includes('RES_PHYSICAL')) mult *= 0.65;
  }
  if (mob.aiFlags.includes(`WEAK_${dmgType}`)) mult *= 1.35;
  if (mob.aiFlags.includes(`RES_${dmgType}`)) mult *= 0.65;
  return mult;
}
