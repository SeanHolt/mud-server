import fs from 'node:fs';
import path from 'node:path';
import type { LivePlayer } from '../world/Entities.js';
import { findOnlinePlayer, requireAdmin, sendLinesPaged } from '../world/PlayerUtils.js';
import type { CommandRegistry } from './CommandRegistry.js';

export interface ExportedCharacterSeed {
  name: string;
  characterClass: string;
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
  trains: number;
  practices: number;
  talentPoints: number;
  ascensionExp: number;
  paragon: { might: number; arcana: number; fortune: number };
  flags: Record<string, boolean | number | string | string[]>;
  equipment: Array<{
    slot: string;
    templateId: number;
    shortDesc: string;
    overrides: Record<string, unknown>;
  }>;
  inventory: Array<{
    templateId: number;
    shortDesc: string;
    overrides: Record<string, unknown>;
  }>;
  skills: Record<string, number>;
  talents: Record<string, number>;
  evolvedSkills: string[];
  keyring: number[];
  profession: LivePlayer['profession'];
  materials: Record<string, number>;
  knownRecipes: string[];
  relic: LivePlayer['relic'];
  mounts: Array<{ mountKey: string; customName: string | null; isMounted: boolean }>;
  aliases: Record<string, string>;
  spellbook: { scribedSpells: string[]; memorizedSpells: string[] };
  mercenaries: Array<{
    role: 'TANK' | 'HEALER' | 'DPS';
    name: string;
    level: number;
    exp: number;
    hp: number;
    maxHp: number;
    mana: number;
    maxMana: number;
    stats: { str: number; dex: number; con: number; int: number; wis: number };
    isSummoned: boolean;
    isIncapacitated: boolean;
    equipment: Array<{
      slot: string;
      templateId: number;
      shortDesc: string;
      overrides: Record<string, unknown>;
    }>;
  }>;
  reputation: Record<string, number>;
}

function buildCharacterSeedSnapshot(target: LivePlayer): ExportedCharacterSeed {
  return {
    name: target.name,
    characterClass: target.characterClass,
    level: target.level,
    exp: target.exp,
    gold: target.gold,
    bankGold: target.bankGold,
    hp: target.hp,
    maxHp: target.maxHp,
    mana: target.mana,
    maxMana: target.maxMana,
    moves: target.moves,
    maxMoves: target.maxMoves,
    stats: { ...target.stats },
    roomId: target.roomId,
    trains: target.trains,
    practices: target.practices,
    talentPoints: target.talentPoints,
    ascensionExp: target.ascensionExp,
    paragon: { ...target.paragon },
    flags: structuredClone(target.flags),
    equipment: Object.entries(target.equipment)
      .filter(([, item]) => Boolean(item))
      .map(([slot, item]) => ({
        slot,
        templateId: item.templateId,
        shortDesc: item.shortDesc,
        overrides: structuredClone(item.properties),
      })),
    inventory: target.inventory.map((item) => ({
      templateId: item.templateId,
      shortDesc: item.shortDesc,
      overrides: structuredClone(item.properties),
    })),
    skills: Object.fromEntries(target.skillProficiency.entries()),
    talents: Object.fromEntries(target.talents.entries()),
    evolvedSkills: Array.from(target.evolvedSkills),
    keyring: Array.from(target.keyring),
    profession: target.profession ? { ...target.profession } : null,
    materials: Object.fromEntries(target.materials.entries()),
    knownRecipes: Array.from(target.knownRecipes),
    relic: target.relic ? structuredClone(target.relic) : null,
    mounts: Array.from(target.mounts.values()).map((m) => ({
      mountKey: m.mountKey,
      customName: m.customName,
      isMounted: target.activeMountKey === m.mountKey,
    })),
    aliases: Object.fromEntries(target.aliases.entries()),
    spellbook: {
      scribedSpells: Array.from(target.spellbook.scribedSpells),
      memorizedSpells: Array.from(target.spellbook.memorizedSpells),
    },
    mercenaries: Array.from(target.mercenaries.values()).map((m) => ({
      role: m.role,
      name: m.name,
      level: m.level,
      exp: m.exp,
      hp: m.hp,
      maxHp: m.maxHp,
      mana: m.mana,
      maxMana: m.maxMana,
      stats: { ...m.stats },
      isSummoned: m.isSummoned,
      isIncapacitated: m.isIncapacitated,
      equipment: Object.entries(m.equipment)
        .filter(([, item]) => Boolean(item))
        .map(([slot, item]) => ({
          slot,
          templateId: item.templateId,
          shortDesc: item.shortDesc,
          overrides: structuredClone(item.properties),
        })),
    })),
    reputation: Object.fromEntries(target.reputation.entries()),
  };
}

export function registerCharExportCommands(registry: CommandRegistry): void {
  registry.register(
    'exportchar',
    (player, args, world) => {
      if (!requireAdmin(player)) return;

      const targetArg = args.trim();
      const target = targetArg ? findOnlinePlayer(world, targetArg) : player;
      if (!target) {
        player.session.sendLine(`No online player found matching '${targetArg}'.`);
        return;
      }

      const snapshot = buildCharacterSeedSnapshot(target);
      const safeSlug = target.name.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
      const exportDir = path.resolve(process.cwd(), 'src', 'db', 'exports');
      const outPath = path.join(exportDir, `${safeSlug}_seed.ts`);

      const fileContent = [
        '// Auto-generated by in-game `exportchar` admin command',
        `// Exported: ${new Date().toISOString()}`,
        `export const EXPORTED_${safeSlug.toUpperCase()}_SEED = ${JSON.stringify(snapshot, null, 2)} as const;`,
        '',
      ].join('\n');

      fs.mkdirSync(exportDir, { recursive: true });
      fs.writeFileSync(outPath, fileContent, 'utf8');

      const lines = [
        `\r\n{G=== Character Seed Export Complete: ${target.name} ==={x`,
        `  Saved TypeScript seed snapshot to: {Csrc/db/exports/${safeSlug}_seed.ts{x`,
        `  Summary: Lvl ${snapshot.level} ${snapshot.characterClass} | ${snapshot.equipment.length} equipped | ${snapshot.inventory.length} inv | ${Object.keys(snapshot.skills).length} skills`,
        '\r\n{Y=== Seed Object Preview ==={x',
        ...JSON.stringify(snapshot, null, 2).split('\n'),
      ];

      sendLinesPaged(player, lines);
    },
    ['charexport', 'seedexport'],
    {
      category: 'OLC / Admin',
      builderOnly: true,
      usage: 'exportchar [playerName]',
      description:
        'Exports your (or an online player’s) full character, gear, stats, skills, and progression into a TypeScript seed snapshot in src/db/exports/.',
    },
  );
}
