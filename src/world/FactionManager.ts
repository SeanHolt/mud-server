import { db } from '../db/index.js';
import { factions } from '../db/schema.js';
import type { LiveMob, LivePlayer } from './Entities.js';
import type { World } from './World.js';

export type FactionKey = string;

export interface FactionDef {
  key: FactionKey;
  name: string;
  description: string;
  rivals: FactionKey[];
  allies: FactionKey[];
  defaultStanding: number;
}

export interface ReputationTier {
  name: string;
  color: string;
  minRep: number;
  isKos: boolean;
  canTrade: boolean;
  priceMultiplier: number;
  rivalXpBonusPct: number;
}

export const FACTIONS: Record<FactionKey, FactionDef> = {
  MIDGAARD: {
    key: 'MIDGAARD',
    name: 'Crown of Midgaard',
    description: 'The sovereign watch, merchants, and civic defenders of Midgaard.',
    rivals: ['SYNDICATE', 'UNDEAD'],
    allies: ['ASTRAL'],
    defaultStanding: 150,
  },
  SYLVAN: {
    key: 'SYLVAN',
    name: 'Sylvan Circle',
    description: 'Druids, rangers, and ancient spirits guarding the Whispering Woods.',
    rivals: ['DRAGONKIN', 'ABYSSAL'],
    allies: ['MIDGAARD'],
    defaultStanding: 100,
  },
  SYNDICATE: {
    key: 'SYNDICATE',
    name: 'Obsidian Syndicate',
    description: 'Smugglers, assassins, and shadow-brokers operating in the underworld.',
    rivals: ['MIDGAARD', 'ASTRAL'],
    allies: [],
    defaultStanding: 0,
  },
  UNDEAD: {
    key: 'UNDEAD',
    name: 'Scourge of Malakor',
    description: 'Necromantic cultists and restless horrors of the Sunken Catacombs.',
    rivals: ['MIDGAARD', 'ASTRAL'],
    allies: ['ABYSSAL'],
    defaultStanding: -500,
  },
  DRAGONKIN: {
    key: 'DRAGONKIN',
    name: 'Dragonspire Brood',
    description: 'Ancient wyrms, drakes, and scale-sworn guardians of the high peaks.',
    rivals: ['SYLVAN', 'ASTRAL'],
    allies: [],
    defaultStanding: -250,
  },
  ASTRAL: {
    key: 'ASTRAL',
    name: 'Astral Concordat',
    description: 'Planar archmages and wardens safeguarding the Grand & High Astral Nexuses.',
    rivals: ['ABYSSAL', 'UNDEAD'],
    allies: ['MIDGAARD'],
    defaultStanding: 100,
  },
  ABYSSAL: {
    key: 'ABYSSAL',
    name: 'Abyssal Legion',
    description: 'Void-forged fiends and chaos warlords from the deepest endgame rifts.',
    rivals: ['ASTRAL', 'SYLVAN'],
    allies: ['UNDEAD'],
    defaultStanding: -750,
  },
};

export const REPUTATION_TIERS: ReputationTier[] = [
  {
    name: 'Exalted',
    color: '{M',
    minRep: 2800,
    isKos: false,
    canTrade: true,
    priceMultiplier: 0.8,
    rivalXpBonusPct: 10,
  },
  {
    name: 'Revered',
    color: '{C',
    minRep: 2000,
    isKos: false,
    canTrade: true,
    priceMultiplier: 0.85,
    rivalXpBonusPct: 5,
  },
  {
    name: 'Honored',
    color: '{G',
    minRep: 1200,
    isKos: false,
    canTrade: true,
    priceMultiplier: 0.9,
    rivalXpBonusPct: 0,
  },
  {
    name: 'Friendly',
    color: '{g',
    minRep: 500,
    isKos: false,
    canTrade: true,
    priceMultiplier: 0.95,
    rivalXpBonusPct: 0,
  },
  {
    name: 'Neutral',
    color: '{W',
    minRep: 0,
    isKos: false,
    canTrade: true,
    priceMultiplier: 1.0,
    rivalXpBonusPct: 0,
  },
  {
    name: 'Unfriendly',
    color: '{Y',
    minRep: -499,
    isKos: false,
    canTrade: true,
    priceMultiplier: 1.25,
    rivalXpBonusPct: 0,
  },
  {
    name: 'Hostile',
    color: '{r',
    minRep: -1499,
    isKos: false,
    canTrade: false,
    priceMultiplier: 1.5,
    rivalXpBonusPct: 0,
  },
  {
    name: 'Hated (KOS)',
    color: '{R',
    minRep: -3000,
    isKos: true,
    canTrade: false,
    priceMultiplier: 2.0,
    rivalXpBonusPct: 0,
  },
];

export class FactionManager {
  public static getAllFactions(world?: World): Record<string, FactionDef> {
    const merged: Record<string, FactionDef> = { ...FACTIONS };
    if (world && world.factions.size > 0) {
      for (const rec of world.factions.values()) {
        const key = rec.factionKey.toUpperCase();
        merged[key] = {
          key,
          name: rec.name,
          description: rec.description,
          rivals: [...rec.rivals],
          allies: [...rec.allies],
          defaultStanding: rec.defaultStanding,
        };
      }
    }
    return merged;
  }

  public static getFactionDef(faction: FactionKey, world?: World): FactionDef | undefined {
    const key = faction.toUpperCase();
    const dbRec = world?.factions.get(key);
    if (dbRec) {
      return {
        key,
        name: dbRec.name,
        description: dbRec.description,
        rivals: [...dbRec.rivals],
        allies: [...dbRec.allies],
        defaultStanding: dbRec.defaultStanding,
      };
    }
    return FACTIONS[key];
  }

  public static async importDefaultFactions(world: World): Promise<number> {
    let inserted = 0;
    for (const def of Object.values(FACTIONS)) {
      if (world.factions.has(def.key)) continue;
      const [created] = await db
        .insert(factions)
        .values({
          factionKey: def.key,
          name: def.name,
          description: def.description,
          rivals: def.rivals,
          allies: def.allies,
          defaultStanding: def.defaultStanding,
        })
        .onConflictDoNothing()
        .returning();
      if (created) {
        world.factions.set(created.factionKey.toUpperCase(), created);
        inserted++;
      }
    }
    return inserted;
  }

  public static getStanding(player: LivePlayer, faction: FactionKey, world?: World): number {
    const key = faction.toUpperCase();
    const def = this.getFactionDef(key, world);
    return player.reputation.get(key) ?? def?.defaultStanding ?? 0;
  }

  public static getTier(standing: number): ReputationTier {
    for (const tier of REPUTATION_TIERS) {
      if (standing >= tier.minRep) return tier;
    }
    return REPUTATION_TIERS[REPUTATION_TIERS.length - 1];
  }

  public static getPlayerTierForFaction(player: LivePlayer, faction: FactionKey): ReputationTier {
    return this.getTier(this.getStanding(player, faction));
  }

  /**
   * Resolves a mob's faction from explicit `FACTION_<KEY>` aiFlags or falls back
   * cleanly to zone/keyword heuristics across all 37 zones.
   */
  public static getMobFaction(mob: LiveMob, world?: World): FactionKey | null {
    for (const flag of mob.aiFlags) {
      if (flag.startsWith('FACTION_')) {
        const key = flag.slice(8).toUpperCase() as FactionKey;
        if (this.getFactionDef(key, world)) return key;
      }
    }

    const proto = world?.mobPrototypes.get(mob.templateId);
    const zoneId = proto?.zoneId ?? world?.rooms.get(mob.roomId)?.zoneId ?? 1;
    const text = `${mob.keywords} ${mob.shortDesc}`.toLowerCase();

    if (/\b(bandit|thief|assassin|cutthroat|smuggler|rogue|syndicate)\b/.test(text)) return 'SYNDICATE';
    if (/\b(skeleton|zombie|lich|wraith|ghoul|vampire|necromancer|undead)\b/.test(text)) return 'UNDEAD';
    if (/\b(dragon|wyrm|drake|wyvern|dragonkin)\b/.test(text)) return 'DRAGONKIN';
    if (/\b(demon|fiend|void|abyssal|hellhound|devil|chaos)\b/.test(text)) return 'ABYSSAL';
    if (/\b(wolf|treant|dryad|sprite|bear|stag|sylvan|druid)\b/.test(text)) return 'SYLVAN';

    if (zoneId === 1) return 'MIDGAARD';
    if (zoneId === 2) return 'SYLVAN';
    if (zoneId === 3) return 'UNDEAD';
    if (zoneId === 4) return 'DRAGONKIN';
    if (zoneId >= 23) return 'ABYSSAL';
    return 'ASTRAL';
  }

  public static adjustReputation(
    player: LivePlayer,
    faction: FactionKey,
    delta: number,
    includeSpillover = true,
    world?: World,
  ): void {
    if (delta === 0) return;
    const oldRep = this.getStanding(player, faction, world);
    const oldTier = this.getTier(oldRep);
    const newRep = Math.max(-3000, Math.min(3000, oldRep + delta));
    player.reputation.set(faction, newRep);
    const newTier = this.getTier(newRep);

    const def = this.getFactionDef(faction, world);
    if (!def) return;
    const sign = delta > 0 ? '+' : '';
    player.session.sendLine(
      `{D[Reputation] ${def.name}: ${sign}${delta} (${newRep} — ${newTier.color}${newTier.name}{D){x`,
    );

    if (oldTier.name !== newTier.name) {
      player.session.sendLine(
        `\r\n{Y*** Your standing with ${def.name} is now ${newTier.color}${newTier.name}{Y! ***{x`,
      );
    }

    if (includeSpillover) {
      const rivalDelta = Math.round(-delta * 0.5);
      if (rivalDelta !== 0) {
        for (const rivalKey of def.rivals) {
          this.adjustReputation(player, rivalKey, rivalDelta, false, world);
        }
      }
      const allyDelta = Math.round(delta * 0.25);
      if (allyDelta !== 0) {
        for (const allyKey of def.allies) {
          this.adjustReputation(player, allyKey, allyDelta, false, world);
        }
      }
    }
  }

  public static onMobKilled(player: LivePlayer, mob: LiveMob, world: World): void {
    const faction = this.getMobFaction(mob, world);
    if (!faction) return;
    const loss = Math.min(80, Math.max(12, Math.floor(10 + mob.level * 0.7)));
    this.adjustReputation(player, faction, -loss, true, world);
  }
}
