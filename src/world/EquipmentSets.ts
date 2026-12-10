import { LivePlayer } from './Entities.js';

export interface SetTierBonus {
  piecesRequired: number;
  label: string;
  ac?: number;
  hitroll?: number;
  damroll?: number;
  str?: number;
  dex?: number;
  con?: number;
  int?: number;
  wis?: number;
  maxHp?: number;
  maxMana?: number;
  affects?: string[];
}

export interface EquipmentSetDef {
  key: string; // Case-insensitive match against item.setName
  displayName: string;
  tiers: SetTierBonus[];
}

export const EQUIPMENT_SETS: Record<string, EquipmentSetDef> = {
  dragonpower: {
    key: 'DragonPower',
    displayName: '{RDragonPower{x',
    tiers: [
      { piecesRequired: 2, label: '+2 STR, +2 Hit/Dam, +25 MaxHP', str: 2, hitroll: 2, damroll: 2, maxHp: 25 },
      { piecesRequired: 3, label: '+4 AC, +35 MaxHP, Haste', ac: 4, maxHp: 35, affects: ['HASTE'] },
      { piecesRequired: 4, label: '+3 STR, +4 Damroll, Sanctuary', str: 3, damroll: 4, affects: ['SANCTUARY'] },
    ],
  },
  dwarfsmight: {
    key: 'DwarfsMight',
    displayName: "{YDwarf's Might{x",
    tiers: [
      { piecesRequired: 2, label: '+2 CON, +3 AC, +20 MaxHP', con: 2, ac: 3, maxHp: 20 },
      { piecesRequired: 3, label: '+2 STR, +3 Damroll, Infravision', str: 2, damroll: 3, affects: ['INFRAVISION'] },
    ],
  },
  archmage: {
    key: 'Archmage',
    displayName: '{CArcane Sovereign{x',
    tiers: [
      { piecesRequired: 2, label: '+2 INT, +2 WIS, +40 MaxMana', int: 2, wis: 2, maxMana: 40 },
      { piecesRequired: 3, label: '+3 INT, +60 MaxMana, Haste', int: 3, maxMana: 60, affects: ['HASTE'] },
    ],
  },
  shadowstalker: {
    key: 'Shadowstalker',
    displayName: '{MShadowstalker{x',
    tiers: [
      { piecesRequired: 2, label: '+3 DEX, +3 Hitroll, Infravision', dex: 3, hitroll: 3, affects: ['INFRAVISION'] },
      { piecesRequired: 3, label: '+3 Damroll, +3 AC, Haste', damroll: 3, ac: 3, affects: ['HASTE'] },
    ],
  },
};

export function getEquippedSetCounts(player: LivePlayer): Map<string, { rawName: string; count: number }> {
  const counts = new Map<string, { rawName: string; count: number }>();
  for (const item of Object.values(player.equipment)) {
    if (!item.setName) continue;
    const norm = item.setName.trim().toLowerCase();
    const cur = counts.get(norm) ?? { rawName: item.setName.trim(), count: 0 };
    cur.count += 1;
    counts.set(norm, cur);
  }
  return counts;
}

export function getActiveSetTiers(setName: string, pieceCount: number): SetTierBonus[] {
  const def = EQUIPMENT_SETS[setName.trim().toLowerCase()];
  if (def) {
    return def.tiers.filter((t) => pieceCount >= t.piecesRequired);
  }
  // Fallback generic scaling for custom builder sets not hardcoded in EQUIPMENT_SETS:
  // Grants +1 all stats, +2 AC, +1 hit/dam for every 2+ pieces worn
  if (pieceCount >= 2) {
    const steps = pieceCount - 1;
    return [{
      piecesRequired: pieceCount,
      label: `+${steps} All Stats, +${steps * 2} AC, +${steps} Hit/Dam`,
      ac: steps * 2,
      hitroll: steps,
      damroll: steps,
      str: steps,
      dex: steps,
      con: steps,
      int: steps,
      wis: steps,
    }];
  }
  return [];
}
