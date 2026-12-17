import { MAX_PLAYER_LEVEL } from '../combat/CombatManager.js';
import { ABILITIES, type CharacterClass, CLASS_CONFIG } from '../combat/Skills.js';
import { MAX_TOTAL_TALENT_POINTS, TalentManager } from '../combat/Talents.js';
import { PlayerPersistence } from '../db/PlayerPersistence.js';
import { FeatureFlags } from '../engine/FeatureFlags.js';
import { AdminLogManager } from '../world/AdminLogManager.js';
import type { LivePlayer } from '../world/Entities.js';
import type { CommandRegistry } from './CommandRegistry.js';

export const ALL_PLAYABLE_CLASSES: CharacterClass[] = [
  'WARRIOR',
  'MAGE',
  'CLERIC',
  'ROGUE',
  'PALADIN',
  'NECROMANCER',
  'RANGER',
  'MONK',
  'WIZARD',
  'SHAMAN',
  'DRUID',
];
export const CLASSES_PER_TIER = 4;

export function getPlayerTier(player: LivePlayer): number {
  return typeof player.flags['prestigeTier'] === 'number' ? player.flags['prestigeTier'] : 0;
}

export function getRemortCount(player: LivePlayer): number {
  return typeof player.flags['remortCount'] === 'number' ? player.flags['remortCount'] : 0;
}

export function getCompletedClassesInCycle(player: LivePlayer): CharacterClass[] {
  const raw = player.flags['remortHistory'];
  return Array.isArray(raw)
    ? raw.filter(
        (c): c is CharacterClass =>
          typeof c === 'string' && ALL_PLAYABLE_CLASSES.includes(c as CharacterClass),
      )
    : [];
}
export const getCompletedClasses = getCompletedClassesInCycle;
export function getRetainedSkills(player: LivePlayer): string[] {
  const cycleRaw = player.flags['remortSkills'];
  const permRaw = player.flags['permanentRetainedSkills'];
  const cycle = Array.isArray(cycleRaw) ? cycleRaw.filter((s): s is string => typeof s === 'string') : [];
  const perm = Array.isArray(permRaw) ? permRaw.filter((s): s is string => typeof s === 'string') : [];
  return Array.from(new Set([...perm, ...cycle]));
}

export function getEffectiveRequirementLevel(player: LivePlayer): number {
  return player.level + getPlayerTier(player) * 5;
}

export function registerRemortCommands(registry: CommandRegistry): void {
  registry.register(
    'remort',
    async (player, args, world) => {
      if (!FeatureFlags.isEnabled('REMORT')) {
        player.session.sendLine('{YRemort ascension is temporarily disabled by administrators.{x');
        return;
      }

      const parts = args.trim().split(/\s+/).filter(Boolean);
      const sub = (parts[0] || '').toLowerCase();

      if (sub === 'addskill' && (player.role === 'ADMIN' || player.role === 'BUILDER')) {
        const skillName = parts.slice(1).join(' ').toLowerCase();
        const def = ABILITIES[skillName];
        if (!def || def.passive) {
          player.session.sendLine('Usage: `remort addskill <activeSkillOrSpellName>`');
          return;
        }
        const current = getRetainedSkills(player);
        if (!current.includes(def.name)) {
          player.flags['remortSkills'] = [...current, def.name];
        }
        if (getRemortCount(player) === 0) player.flags['remortCount'] = 1;
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(`{G[Remort] Added '${def.name}' to your retained legacy skills and saved.{x`);
        return;
      }

      const room = world.rooms.get(player.roomId);
      if (!room || (room.id !== 1 && !room.flags.includes('BANK'))) {
        player.session.sendLine(
          'You must visit the Temple of the Dawn (#1) or a Sacred Sanctuary to ascend.',
        );
        return;
      }

      const tier = getPlayerTier(player);
      const remortCount = getRemortCount(player);
      const completedInCycle = getCompletedClassesInCycle(player);
      const currentClass = player.characterClass as CharacterClass;
      const allCompletedWithCurrent = Array.from(new Set([...completedInCycle, currentClass]));
      const canRetierNow = allCompletedWithCurrent.length >= CLASSES_PER_TIER;
      const remainingClasses = ALL_PLAYABLE_CLASSES.filter((c) => !allCompletedWithCurrent.includes(c));

      if (!sub || sub === 'status' || sub === 'info') {
        player.session.sendLine('\r\n{M=== Prestige Tier & Remort Cycle Status ==={x');
        player.session.sendLine(
          `  Prestige Tier       : {YTier ${tier}{x (Equipment & Spell Req Reduction: {G-${tier * 5} Levels{x)`,
        );
        player.session.sendLine(
          `  Cycle Classes Done  : {C${allCompletedWithCurrent.length}/${ALL_PLAYABLE_CLASSES.length}{x (Min ${CLASSES_PER_TIER} to Re-Tier | Total Remorts: ${remortCount})`,
        );
        player.session.sendLine(`  Completed in Cycle  : {C${allCompletedWithCurrent.join(' -> ')}{x`);
        player.session.sendLine(
          `  Remaining Classes   : {W${remainingClasses.length > 0 ? remainingClasses.join(', ') : 'ALL CLASSES MASTERED!'}{x`,
        );

        if (player.level < MAX_PLAYER_LEVEL) {
          player.session.sendLine(
            `\r\n{YReach Level ${MAX_PLAYER_LEVEL} to unlock your next Remort or Re-Tier ascension.{x`,
          );
          return;
        }

        if (canRetierNow) {
          player.session.sendLine(
            `\r\n{Y*** You have completed ${allCompletedWithCurrent.length}/${ALL_PLAYABLE_CLASSES.length} classes and are eligible to RETIER! ***{x`,
          );
          player.session.sendLine(
            `  Re-Tiering advances you to {YTier ${tier + 1}{x (+2 permanent base stats per Tier, +150 HP/Mana, -${(tier + 1) * 5} level reqs).`,
          );
          if (remainingClasses.length > 0) {
            player.session.sendLine(
              `  {CNote:{x You can still continue remorting into the remaining ${remainingClasses.length} class(es) in this Tier first, or run \`retier <startingClass> confirm\`.`,
            );
          } else {
            player.session.sendLine('  Usage: `retier <startingClass>`');
          }
        }

        if (remainingClasses.length > 0) {
          player.session.sendLine(`\r\n{YYou can Remort into another unplayed class in this Tier:{x`);
          player.session.sendLine(`  {CAvailable Next Classes:{x ${remainingClasses.join(', ')}`);
          player.session.sendLine('  Usage: `remort <newClass>`');
        }
        return;
      }

      if (player.level < MAX_PLAYER_LEVEL) {
        player.session.sendLine(
          `{RYou must reach Level ${MAX_PLAYER_LEVEL} before you can Remort (Current: Level ${player.level}).{x`,
        );
        return;
      }
      if (player.targetId) {
        player.session.sendLine('{RYou cannot Remort while in combat!{x');
        return;
      }

      if (remainingClasses.length === 0) {
        player.session.sendLine(
          '{YYou have completed ALL classes in this Tier! Use `retier <startingClass>` to advance to the next Tier!{x',
        );
        return;
      }

      const nextClass = sub.toUpperCase() as CharacterClass;
      if (!ALL_PLAYABLE_CLASSES.includes(nextClass)) {
        player.session.sendLine(
          `Valid classes: ${ALL_PLAYABLE_CLASSES.map((c) => c.toLowerCase()).join(', ')}.`,
        );
        return;
      }
      if (!remainingClasses.includes(nextClass)) {
        player.session.sendLine(
          `{RYou have already played ${nextClass} in your current Tier cycle! Choose a different class.{x`,
        );
        return;
      }

      const nextRemortTotal = remortCount + 1;
      const updatedCycleHistory = [...completedInCycle, currentClass];
      const cycleStatBonus = updatedCycleHistory.length;
      const tierStatBonus = tier * 2;
      const totalStatBonus = cycleStatBonus + tierStatBonus;

      const cfg = CLASS_CONFIG[nextClass];
      player.characterClass = nextClass;
      player.level = 1;
      player.exp = 0;

      player.stats = {
        str: cfg.stats.str + totalStatBonus,
        dex: cfg.stats.dex + totalStatBonus,
        con: cfg.stats.con + totalStatBonus,
        int: cfg.stats.int + totalStatBonus,
        wis: cfg.stats.wis + totalStatBonus,
      };

      player.maxHp = cfg.baseHp + cycleStatBonus * 50 + tier * 150;
      player.hp = player.maxHp;
      player.maxMana = cfg.baseMana + cycleStatBonus * 35 + tier * 150;
      player.mana = player.maxMana;
      player.moves = player.maxMoves;

      player.flags['remortCount'] = nextRemortTotal;
      player.flags['remortHistory'] = updatedCycleHistory;

      if (TalentManager.getTotalEarnedPoints(player) < MAX_TOTAL_TALENT_POINTS) {
        player.talentPoints = Math.min(
          MAX_TOTAL_TALENT_POINTS - TalentManager.getSpentPoints(player),
          player.talentPoints + 2,
        );
      }

      await PlayerPersistence.savePlayer(player);
      AdminLogManager.log(
        world,
        'PROGRESSION',
        `${player.name} remorted into Tier ${tier} ${nextClass} (Cycle ${updatedCycleHistory.length}/${CLASSES_PER_TIER - 1}).`,
      );
      player.session.sendLine(
        `\r\n{M*** REMORT COMPLETE! You are now a Tier ${tier} (Cycle ${updatedCycleHistory.length}/${CLASSES_PER_TIER - 1}) ${nextClass}! ***{x`,
      );
      player.session.sendLine(`{CCompleted Classes in Cycle:{x ${updatedCycleHistory.join(' -> ')}`);
      player.session.sendLine(
        '{GAll abilities from your completed cycle classes remain in your spellbook/skill list and unlock as you level up!{x',
      );

      for (const other of world.players.values()) {
        if (other.characterId !== player.characterId) {
          other.session.sendLine(
            `\r\n{Y[Ascension] ${player.name} has remorted into a Tier ${tier} ${nextClass}!{x`,
          );
        }
      }
    },
    ['ascend'],
    { category: 'General' },
  );
  registry.register(
    'retier',
    async (player, args, world) => {
      if (!FeatureFlags.isEnabled('REMORT')) {
        player.session.sendLine('{YRe-Tier ascension is temporarily disabled by administrators.{x');
        return;
      }

      const room = world.rooms.get(player.roomId);
      if (!room || (room.id !== 1 && !room.flags.includes('BANK'))) {
        player.session.sendLine(
          'You must visit the Temple of the Dawn (#1) or a Sacred Sanctuary to Re-Tier.',
        );
        return;
      }

      const tier = getPlayerTier(player);
      const completedInCycle = getCompletedClassesInCycle(player);
      const currentClass = player.characterClass as CharacterClass;
      const allCompletedWithCurrent = Array.from(new Set([...completedInCycle, currentClass]));
      const classesNeeded = Math.max(0, CLASSES_PER_TIER - allCompletedWithCurrent.length);

      if (player.level < MAX_PLAYER_LEVEL) {
        player.session.sendLine(
          `{RYou must reach Level ${MAX_PLAYER_LEVEL} before you can Re-Tier (Current: Level ${player.level}).{x`,
        );
        return;
      }
      if (classesNeeded > 0) {
        player.session.sendLine(
          `{RYou must complete ${CLASSES_PER_TIER} distinct classes in your current Tier before Re-Tiering (${allCompletedWithCurrent.length}/${CLASSES_PER_TIER} completed).{x`,
        );
        return;
      }
      if (player.targetId) {
        player.session.sendLine('{RYou cannot Re-Tier while in combat!{x');
        return;
      }

      const parts = args.trim().split(/\s+/).filter(Boolean);
      const nextClass = (parts[0] || '').toUpperCase() as CharacterClass;
      const confirmed = (parts[1] || '').toLowerCase() === 'confirm';
      if (!ALL_PLAYABLE_CLASSES.includes(nextClass)) {
        player.session.sendLine(
          `Usage: \`retier <startingClass>\` (${ALL_PLAYABLE_CLASSES.map((c) => c.toLowerCase()).join(', ')})`,
        );
        return;
      }

      const unplayedClasses = ALL_PLAYABLE_CLASSES.filter((c) => !allCompletedWithCurrent.includes(c));
      if (unplayedClasses.length > 0 && !confirmed) {
        player.session.sendLine(
          `\r\n{Y[Warning] You have completed ${allCompletedWithCurrent.length}/${ALL_PLAYABLE_CLASSES.length} classes in this Tier.{x`,
        );
        player.session.sendLine(`  Unplayed classes remaining: {C${unplayedClasses.join(', ')}{x`);
        player.session.sendLine(
          `  Re-Tiering now will reset your cycle and forfeit unlocking those classes' abilities in this Tier.`,
        );
        player.session.sendLine(
          `  Type \`retier ${nextClass.toLowerCase()} confirm\` to Re-Tier anyway, or \`remort <class>\` to keep mastering classes!`,
        );
        return;
      }

      const nextTier = tier + 1;
      const tierStatBonus = nextTier * 2;
      const cfg = CLASS_CONFIG[nextClass];

      player.characterClass = nextClass;
      player.level = 1;
      player.exp = 0;

      player.stats = {
        str: cfg.stats.str + tierStatBonus,
        dex: cfg.stats.dex + tierStatBonus,
        con: cfg.stats.con + tierStatBonus,
        int: cfg.stats.int + tierStatBonus,
        wis: cfg.stats.wis + tierStatBonus,
      };

      player.maxHp = cfg.baseHp + nextTier * 150;
      player.hp = player.maxHp;
      player.maxMana = cfg.baseMana + nextTier * 150;
      player.mana = player.maxMana;
      player.moves = player.maxMoves;

      player.flags['prestigeTier'] = nextTier;
      player.flags['remortHistory'] = [];
      player.flags['remortSkills'] = [];
      player.flags['permanentRetainedSkills'] = [];
      player.spellbook.scribedSpells.clear();
      player.spellbook.memorizedSpells.clear();

      await PlayerPersistence.savePlayer(player);
      AdminLogManager.log(
        world,
        'PROGRESSION',
        `${player.name} ascended to PRESTIGE TIER ${nextTier} (${nextClass})!`,
      );

      player.session.sendLine(
        `\r\n{Y*** PRESTIGE RE-TIER COMPLETE! You have ascended to TIER ${nextTier} ${nextClass}! ***{x`,
      );
      player.session.sendLine(
        `{GPermanent Tier ${nextTier} Bonuses:{x +${tierStatBonus} All Base Stats, +${nextTier * 150} Base HP/Mana, and -${nextTier * 5} Levels on all Spell & Equipment requirements!`,
      );
      player.session.sendLine(
        '{CYour cycle classes and spellbook have been reset for your new Prestige Tier journey.{x',
      );

      for (const other of world.players.values()) {
        if (other.characterId !== player.characterId) {
          other.session.sendLine(
            `\r\n{M[Grand Ascension] ${player.name} has completed all 4 classes and ascended to PRESTIGE TIER ${nextTier}!{x`,
          );
        }
      }
    },
    [],
    { category: 'General' },
  );
}
