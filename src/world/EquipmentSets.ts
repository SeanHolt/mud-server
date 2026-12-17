import type { SetTierConfig } from '../db/schema.js';
import type { LivePlayer } from './Entities.js';
import type { World } from './World.js';

export interface EquipmentSetDef {
  id?: number;
  key: string;
  displayName: string;
  tiers: SetTierConfig[];
}

const BUILTIN_SETS: Record<string, EquipmentSetDef> = {
  dragonpower: {
    key: 'DragonPower',
    displayName: '{RDragonPower{x',
    tiers: [
      { piecesRequired: 2, str: 2, hitroll: 2, damroll: 2, maxHp: 25 },
      { piecesRequired: 3, ac: 4, maxHp: 35, affects: ['HASTE'] },
      { piecesRequired: 4, str: 3, damroll: 4, affects: ['SANCTUARY'] },
    ],
  },
  dwarfsmight: {
    key: 'DwarfsMight',
    displayName: "{YDwarf's Might{x",
    tiers: [
      { piecesRequired: 2, con: 2, ac: 3, maxHp: 20 },
      { piecesRequired: 3, str: 2, damroll: 3, affects: ['INFRAVISION'] },
    ],
  },
};

const dynamicSets = new Map<string, EquipmentSetDef>();

export function syncEquipmentSetsFromWorld(world: World): void {
  dynamicSets.clear();
  for (const [normKey, row] of world.equipmentSets.entries()) {
    dynamicSets.set(normKey, {
      id: row.id,
      key: row.name,
      displayName: row.displayName,
      tiers: row.tiers,
    });
  }
}

export function getEquipmentSetDef(setName: string): EquipmentSetDef | undefined {
  const norm = setName.trim().toLowerCase();
  return dynamicSets.get(norm) ?? BUILTIN_SETS[norm];
}

export function formatTierSummary(t: SetTierConfig): string {
  const parts: string[] = [];
  if (t.ac) parts.push(`+${t.ac} AC`);
  if (t.hitroll) parts.push(`+${t.hitroll} Hit`);
  if (t.damroll) parts.push(`+${t.damroll} Dam`);
  if (t.str) parts.push(`+${t.str} STR`);
  if (t.dex) parts.push(`+${t.dex} DEX`);
  if (t.con) parts.push(`+${t.con} CON`);
  if (t.int) parts.push(`+${t.int} INT`);
  if (t.wis) parts.push(`+${t.wis} WIS`);
  if (t.maxHp) parts.push(`+${t.maxHp} MaxHP`);
  if (t.maxMana) parts.push(`+${t.maxMana} MaxMana`);
  if (t.affects?.length) parts.push(t.affects.join(', '));
  return parts.join(', ') || 'No bonuses configured';
}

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

export function getActiveSetTiers(setName: string, pieceCount: number): SetTierConfig[] {
  const def = getEquipmentSetDef(setName);
  return def ? def.tiers.filter((t) => pieceCount >= t.piecesRequired) : [];
}
