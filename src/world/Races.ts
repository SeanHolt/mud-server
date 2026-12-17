import type { LivePlayer } from './Entities.js';

export type PlayerRace = 'HUMAN' | 'ELF' | 'DWARF' | 'HALFLING';

export interface RaceDef {
  key: PlayerRace;
  name: string;
  description: string;
  statMods: { str: number; dex: number; con: number; int: number; wis: number };
  innateAffects: string[];
  xpMultiplier: number;
  dodgeBonus: number;
  hpRegenMult: number;
  manaRegenMult: number;
}

export const RACES: Record<PlayerRace, RaceDef> = {
  HUMAN: {
    key: 'HUMAN',
    name: 'Human',
    description: 'Versatile and ambitious (+1 all stats, +10% bonus XP).',
    statMods: { str: 1, dex: 1, con: 1, int: 1, wis: 1 },
    innateAffects: [],
    xpMultiplier: 1.1,
    dodgeBonus: 0,
    hpRegenMult: 1.0,
    manaRegenMult: 1.0,
  },
  ELF: {
    key: 'ELF',
    name: 'Elf',
    description: 'Graceful and attuned to magic (+2 DEX/INT, +1 WIS, Infravision, +25% Mana regen).',
    statMods: { str: -1, dex: 2, con: -1, int: 2, wis: 1 },
    innateAffects: ['INFRAVISION'],
    xpMultiplier: 1.0,
    dodgeBonus: 2,
    hpRegenMult: 1.0,
    manaRegenMult: 1.25,
  },
  DWARF: {
    key: 'DWARF',
    name: 'Dwarf',
    description:
      'Stout mountain-folk (+2 CON, +1 STR, Infravision, +25% HP regen, Fire/Physical resilience).',
    statMods: { str: 1, dex: -1, con: 2, int: 0, wis: 1 },
    innateAffects: ['INFRAVISION'],
    xpMultiplier: 1.0,
    dodgeBonus: 0,
    hpRegenMult: 1.25,
    manaRegenMult: 1.0,
  },
  HALFLING: {
    key: 'HALFLING',
    name: 'Halfling',
    description: 'Nimble and lucky (+3 DEX, +1 CON, +8% passive Dodge).',
    statMods: { str: -1, dex: 3, con: 1, int: 0, wis: 0 },
    innateAffects: [],
    xpMultiplier: 1.0,
    dodgeBonus: 8,
    hpRegenMult: 1.0,
    manaRegenMult: 1.0,
  },
};

export function getPlayerRace(player: LivePlayer): RaceDef {
  const raw = String(player.flags['race'] ?? 'HUMAN').toUpperCase() as PlayerRace;
  return RACES[raw] ?? RACES.HUMAN;
}
