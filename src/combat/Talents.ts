import { LivePlayer } from "../world/Entities.js";
import { MAX_PLAYER_LEVEL } from "./CombatManager.js";

export type ConstellationBranch = "BULWARK" | "EXECUTIONER" | "ASTRAL";

export interface TalentNodeDef {
  key: string;
  name: string;
  branch: ConstellationBranch;
  tier: 1 | 2 | 3 | 4; // Tier 4 = Capstone Keystone
  maxRank: number;
  requires?: string; // Prerequisite nodeKey (must have >= 1 rank)
  x: number; // Grid coordinate for Web HUD Constellation
  y: number;
  description: string;
  perRank: {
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
    critChancePct?: number;
    damageMitigationPct?: number;
    spellPowerPct?: number;
    lifestealPct?: number;
  };
}

export const ASCENSION_EXP_PER_POINT = 1000;
export const MAX_TOTAL_TALENT_POINTS = 25;
export const RESPEC_GOLD_COST = 2500;

export const TALENT_NODES: Record<string, TalentNodeDef> = {
  // === CONSTELLATION 1: TITAN'S BULWARK (Raid Tank & Survival) ===
  bulwark_vitality: {
    key: "bulwark_vitality",
    name: "Titan Heart",
    branch: "BULWARK",
    tier: 1,
    maxRank: 3,
    x: 1,
    y: 1,
    description: "+40 Max HP and +1 CON per rank.",
    perRank: { maxHp: 40, con: 1 },
  },
  bulwark_aegis: {
    key: "bulwark_aegis",
    name: "Iron Bastion",
    branch: "BULWARK",
    tier: 2,
    maxRank: 3,
    requires: "bulwark_vitality",
    x: 1,
    y: 2,
    description:
      "+3 Armor Class and +2% physical/boss damage mitigation per rank.",
    perRank: { ac: 3, damageMitigationPct: 2 },
  },
  bulwark_thorns: {
    key: "bulwark_thorns",
    name: "Adamantine Frame",
    branch: "BULWARK",
    tier: 3,
    maxRank: 2,
    requires: "bulwark_aegis",
    x: 1,
    y: 3,
    description: "+60 Max HP, +2 STR, and +2 CON per rank.",
    perRank: { maxHp: 60, str: 2, con: 2 },
  },
  bulwark_immortal: {
    key: "bulwark_immortal",
    name: "Keystone: Unbreakable Colossus",
    branch: "BULWARK",
    tier: 4,
    maxRank: 1,
    requires: "bulwark_thorns",
    x: 1,
    y: 4,
    description: "+150 Max HP, +6 AC, and +8% total damage mitigation.",
    perRank: { maxHp: 150, ac: 6, damageMitigationPct: 8 },
  },

  // === CONSTELLATION 2: APEX EXECUTIONER (Physical & Crit Raid DPS) ===
  exec_precision: {
    key: "exec_precision",
    name: "Lethal Precision",
    branch: "EXECUTIONER",
    tier: 1,
    maxRank: 3,
    x: 2,
    y: 1,
    description: "+2 Hitroll, +1 DEX, and +3% Critical Strike chance per rank.",
    perRank: { hitroll: 2, dex: 1, critChancePct: 3 },
  },
  exec_ferocity: {
    key: "exec_ferocity",
    name: "Relentless Ferocity",
    branch: "EXECUTIONER",
    tier: 2,
    maxRank: 3,
    requires: "exec_precision",
    x: 2,
    y: 2,
    description: "+3 Damroll and +1 STR per rank.",
    perRank: { damroll: 3, str: 1 },
  },
  exec_siphon: {
    key: "exec_siphon",
    name: "Bloodthirst",
    branch: "EXECUTIONER",
    tier: 3,
    maxRank: 2,
    requires: "exec_ferocity",
    x: 2,
    y: 3,
    description: "+3% Melee Lifesteal and +4% Critical Strike chance per rank.",
    perRank: { lifestealPct: 3, critChancePct: 4 },
  },
  exec_reaper: {
    key: "exec_reaper",
    name: "Keystone: Sovereign Reaper",
    branch: "EXECUTIONER",
    tier: 4,
    maxRank: 1,
    requires: "exec_siphon",
    x: 2,
    y: 4,
    description:
      "+6 Hitroll, +8 Damroll, and +10% Critical Strike chance (2x damage crits).",
    perRank: { hitroll: 6, damroll: 8, critChancePct: 10 },
  },

  // === CONSTELLATION 3: ASTRAL SOVEREIGN (Spell Power, Mana & Healing) ===
  astral_reserves: {
    key: "astral_reserves",
    name: "Astral Wellspring",
    branch: "ASTRAL",
    tier: 1,
    maxRank: 3,
    x: 3,
    y: 1,
    description: "+45 Max Mana and +1 INT / +1 WIS per rank.",
    perRank: { maxMana: 45, int: 1, wis: 1 },
  },
  astral_conduit: {
    key: "astral_conduit",
    name: "Arcane Conduit",
    branch: "ASTRAL",
    tier: 2,
    maxRank: 3,
    requires: "astral_reserves",
    x: 3,
    y: 2,
    description: "+6% Spell & Healing Power per rank.",
    perRank: { spellPowerPct: 6 },
  },
  astral_overcharge: {
    key: "astral_overcharge",
    name: "Starfire Infusion",
    branch: "ASTRAL",
    tier: 3,
    maxRank: 2,
    requires: "astral_conduit",
    x: 3,
    y: 3,
    description: "+2 INT, +2 WIS, and +4% Critical Strike chance per rank.",
    perRank: { int: 2, wis: 2, critChancePct: 4 },
  },
  astral_ascendant: {
    key: "astral_ascendant",
    name: "Keystone: Astral Archon",
    branch: "ASTRAL",
    tier: 4,
    maxRank: 1,
    requires: "astral_overcharge",
    x: 3,
    y: 4,
    description:
      "+150 Max Mana, +15% Spell & Healing Power, and +8% Critical Strike chance.",
    perRank: { maxMana: 150, spellPowerPct: 15, critChancePct: 8 },
  },
};

export interface AggregatedTalentBonuses {
  ac: number;
  hitroll: number;
  damroll: number;
  str: number;
  dex: number;
  con: number;
  int: number;
  wis: number;
  maxHp: number;
  maxMana: number;
  critChancePct: number;
  damageMitigationPct: number;
  spellPowerPct: number;
  lifestealPct: number;
}

export class TalentManager {
  public static getSpentPoints(player: LivePlayer): number {
    let spent = 0;
    for (const rank of player.talents.values()) spent += rank;
    return spent;
  }

  public static getTotalEarnedPoints(player: LivePlayer): number {
    return player.talentPoints + this.getSpentPoints(player);
  }

    public static awardMaxLevelExp(player: LivePlayer, expGained: number): void {
    if (player.level < MAX_PLAYER_LEVEL) return;


    player.ascensionExp += expGained;

    while (
      player.ascensionExp >= ASCENSION_EXP_PER_POINT &&
      this.getTotalEarnedPoints(player) < MAX_TOTAL_TALENT_POINTS
    ) {
      player.ascensionExp -= ASCENSION_EXP_PER_POINT;
      player.talentPoints += 1;
      player.session.sendLine(
        `\r\n{M*** ASCENSION MILESTONE! You earned +1 Endgame Talent Point (${player.talentPoints} unspent)! Type 'talents' to view your constellation! ***{x`,
      );
    }
  }

  public static getBonuses(player: LivePlayer): AggregatedTalentBonuses {
    const totals: AggregatedTalentBonuses = {
      ac: 0,
      hitroll: 0,
      damroll: 0,
      str: 0,
      dex: 0,
      con: 0,
      int: 0,
      wis: 0,
      maxHp: 0,
      maxMana: 0,
      critChancePct: 0,
      damageMitigationPct: 0,
      spellPowerPct: 0,
      lifestealPct: 0,
    };

    for (const [key, rank] of player.talents.entries()) {
      const def = TALENT_NODES[key];
      if (!def || rank <= 0) continue;
      const r = Math.min(rank, def.maxRank);
      const p = def.perRank;
      totals.ac += (p.ac ?? 0) * r;
      totals.hitroll += (p.hitroll ?? 0) * r;
      totals.damroll += (p.damroll ?? 0) * r;
      totals.str += (p.str ?? 0) * r;
      totals.dex += (p.dex ?? 0) * r;
      totals.con += (p.con ?? 0) * r;
      totals.int += (p.int ?? 0) * r;
      totals.wis += (p.wis ?? 0) * r;
      totals.maxHp += (p.maxHp ?? 0) * r;
      totals.maxMana += (p.maxMana ?? 0) * r;
      totals.critChancePct += (p.critChancePct ?? 0) * r;
      totals.damageMitigationPct += (p.damageMitigationPct ?? 0) * r;
      totals.spellPowerPct += (p.spellPowerPct ?? 0) * r;
      totals.lifestealPct += (p.lifestealPct ?? 0) * r;
    }

    return totals;
  }
}
