import type { ClientSession } from '../network/ClientSession.js';

export interface PlayerRelic {
  weaponName: string;
  baseTemplateId: number;
  level: number;
  exp: number;
  perkPoints: number;
  unlockedPerks: string[];
}

export interface ParagonRanks {
  might: number;
  arcana: number;
  fortune: number;
}

export interface PlayerProfession {
  profession: 'BLACKSMITHING' | 'ENCHANTING' | 'ALCHEMY' | 'ARTIFICING';
  level: number;
  exp: number;
}

export interface RoomExit {
  targetRoomId: number;
  doorFlags?: string[];
  keyItemId?: number;
}

export interface LiveItem {
  instanceId?: number;
  templateId: number;
  keywords: string;
  shortDesc: string;
  longDesc: string;
  itemType: string;
  wearSlot: string | null;
  setName?: string | null;
  properties: Record<string, unknown>;
  contents?: LiveItem[];
  gold?: number;
  expiresAt?: number;
}

export interface LiveMob {
  instanceId: string;
  templateId: number;
  keywords: string;
  shortDesc: string;
  longDesc: string;
  level: number;
  hp: number;
  maxHp: number;
  damageDice: string;
  expReward: number;
  goldReward: number;
  aiFlags: string[];
  roomId: number;
  targetId?: string;
  equippedItems?: LiveItem[];
  inventoryItems?: LiveItem[];
}
export interface PlayerClanInfo {
  clanId: number;
  clanName: string;
  clanTag: string;
  rank: 'LEADER' | 'OFFICER' | 'MEMBER';
}
export interface PlayerSpellbook {
  scribedSpells: Set<string>;
  memorizedSpells: Set<string>;
}
export type MercenaryRole = 'TANK' | 'HEALER' | 'DPS';

export interface LiveMercenary {
  id?: number;
  role: MercenaryRole;
  name: string;
  level: number;
  exp: number;
  hp: number;
  maxHp: number;
  mana: number;
  maxMana: number;
  stats: { str: number; dex: number; con: number; int: number; wis: number };
  equipment: Record<string, LiveItem>;
  isSummoned: boolean;
  isIncapacitated: boolean;
}
export interface LivePlayer {
  characterId: number;
  accountId: number;
  role: 'PLAYER' | 'BUILDER' | 'ADMIN';
  session: ClientSession;
  name: string;
  level: number;
  exp: number;
  gold: number;
  bankGold: number;
  hp: number;
  maxHp: number;
  mana: number;
  maxMana: number;
  moves: number;
  maxMoves: number;
  stats: { str: number; dex: number; con: number; int: number; wis: number };
  roomId: number;
  flags: Record<string, boolean | number | string | string[]>;
  inventory: LiveItem[];
  equipment: Record<string, LiveItem>;
  waitTicks: number;
  targetId?: string;
  pvpTargetId?: number;
  characterClass: string;
  bestiary: Map<number, number>;
  aliases: Map<string, string>;
  mentorId: number | null;
  apprenticeIds: Set<number>;
  talentPoints: number;
  ascensionExp: number;
  talents: Map<string, number>;
  trains: number;
  practices: number;
  skillProficiency: Map<string, number>;
  paragon: ParagonRanks;
  evolvedSkills: Set<string>;
  keyring: Set<number>;
  profession: PlayerProfession | null;
  materials: Map<string, number>;
  knownRecipes: Set<string>;
  relic: PlayerRelic | null;
  mounts: Map<string, PlayerMount>;
  activeMountKey: string | null;
  clan: PlayerClanInfo | null;
  spellbook: PlayerSpellbook;
  mercenaries: Map<MercenaryRole, LiveMercenary>;
  reputation: Map<string, number>;
}
export interface PlayerMount {
  mountKey: string;
  customName: string;
}
