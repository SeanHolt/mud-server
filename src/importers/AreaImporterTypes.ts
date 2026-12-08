export interface ParsedRoom {
  vnum: number;
  title: string;
  description: string;
  flags: string[];
  exits: Record<string, { targetVnum: number; doorFlags?: string[]; keyVnum?: number }>;
}

export interface ParsedMob {
  vnum: number;
  keywords: string;
  shortDesc: string;
  longDesc: string;
  level: number;
  maxHp: number;
  damageDice: string;
  expReward: number;
  goldReward: number;
  aiFlags: string[];
  spawnRoomVnum?: number;
}

export interface ParsedItem {
  vnum: number;
  keywords: string;
  shortDesc: string;
  longDesc: string;
  itemType: 'WEAPON' | 'ARMOR' | 'CONSUMABLE' | 'CONTAINER' | 'KEY' | 'MISC';
  wearSlot: string | null;
  properties: Record<string, unknown>;
}

export interface ParsedArea {
  zoneName: string;
  minLevel: number;
  maxLevel: number;
  resetIntervalMinutes: number;
  rooms: ParsedRoom[];
  mobs: ParsedMob[];
  items: ParsedItem[];
  shopStockByMobVnum: Map<number, number[]>;
}

export interface AreaParser {
  readonly formatName: string;
  canParse(content: string, filename: string): boolean;
  parse(content: string, fullFilePath?: string): ParsedArea;
}
