import { CommandRegistry } from './CommandRegistry.js';
import { ABILITIES, CLASS_CONFIG, CharacterClass } from '../combat/Skills.js';
import { MAX_PLAYER_LEVEL } from '../combat/CombatManager.js';
import { MAX_TOTAL_TALENT_POINTS, TalentManager } from '../combat/Talents.js';
import { PlayerPersistence } from '../db/PlayerPersistence.js';
import { LivePlayer } from '../world/Entities.js';
import { FeatureFlags } from '../engine/FeatureFlags.js';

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
    ? raw.filter((c): c is CharacterClass => typeof c === 'string' && ALL_PLAYABLE_CLASSES.includes(c as CharacterClass))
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
  registry.register('remort', async (player, args, world) => {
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
      player.session.sendLine('You must visit the Temple of the Dawn (#1) or a Sacred Sanctuary to ascend.');
      return;
    }

    const tier = getPlayerTier(player);
    const remortCount = getRemortCount(player);
    const retained = getRetainedSkills(player);
    const completedInCycle = getCompletedClassesInCycle(player);
    const currentClass = player.characterClass as CharacterClass;
    const allCompletedWithCurrent = Array.from(new Set([...completedInCycle, currentClass]));
    const readyToRetier = allCompletedWithCurrent.length >= CLASSES_PER_TIER;
    const remainingClasses = readyToRetier
      ? []
      : ALL_PLAYABLE_CLASSES.filter((c) => !allCompletedWithCurrent.includes(c));

    if (!sub || sub === 'status' || sub === 'info') {
      player.session.sendLine('\r\n{M=== Prestige Tier & Remort Cycle Status ==={x');
      player.session.sendLine(`  Prestige Tier       : {YTier ${tier}{x (Equipment & Spell Req Reduction: {G-${tier * 5} Levels{x)`);
      player.session.sendLine(`  Cycle Remort Step   : {C${completedInCycle.length}/3{x (Total Remorts: ${remortCount})`);
      player.session.sendLine(`  Completed in Cycle  : {C${allCompletedWithCurrent.join(' -> ')}{x`);
      player.session.sendLine(
        `  Remaining in Cycle  : {W${remainingClasses.length > 0 ? remainingClasses.join(', ') : 'NONE — Ready to RETIER!'}{x`
      );
      player.session.sendLine(`  Retained Skills     : {G${retained.length > 0 ? retained.join(', ') : 'None'}{x`);

      if (player.level < MAX_PLAYER_LEVEL) {
        player.session.sendLine(`\r\n{YReach Level ${MAX_PLAYER_LEVEL} to unlock your next Remort or Re-Tier ascension.{x`);
        return;
      }

      if (remainingClasses.length === 0) {
        player.session.sendLine('\r\n{Y*** ALL 4 CLASSES COMPLETED IN THIS TIER! You are eligible to RETIER! ***{x');
        player.session.sendLine(`  Re-Tiering advances you to {YTier ${tier + 1}{x, permanently locks in ALL ${retained.length} saved skills/spells,`);
        player.session.sendLine(`  grants +2 permanent base stats, +150 HP/Mana, and lowers gear/spell level reqs by -${(tier + 1) * 5} levels!`);
        player.session.sendLine('\r\nUsage: `retier <startingClass> [finalSkill1] [finalSkill2]`');
        return;
      }

      const classAbilities = Object.values(ABILITIES)
        .filter((a) => a.classes.includes(currentClass) && !a.passive)
        .map((a) => a.name);

      player.session.sendLine(`\r\n{YYou have reached Level ${MAX_PLAYER_LEVEL} and are eligible to Remort!{x`);
      player.session.sendLine('  Ascending resets your level to 1, grants +2 permanent stats, +50 HP, +35 Mana, +2 Talent Points,');
      player.session.sendLine('  and lets you keep up to 2 active skills/spells from your current class (cannot repeat a class in this Tier).');
      player.session.sendLine(`  {CAvailable Next Classes:{x ${remainingClasses.join(', ')}`);
      player.session.sendLine(`  {CCurrent Class Abilities:{x ${classAbilities.join(', ')}`);
      player.session.sendLine('\r\nUsage: `remort <newClass> <skill1> [skill2]`');
      return;
    }

    if (player.level < MAX_PLAYER_LEVEL) {
      player.session.sendLine(`{RYou must reach Level ${MAX_PLAYER_LEVEL} before you can Remort (Current: Level ${player.level}).{x`);
      return;
    }
    if (player.targetId) {
      player.session.sendLine('{RYou cannot Remort while in combat!{x');
      return;
    }

    if (remainingClasses.length === 0) {
      player.session.sendLine('{YYou have already completed all 4 classes in this Tier! Use `retier <startingClass> [skill1] [skill2]` to advance to the next Tier!{x');
      return;
    }

    const nextClass = sub.toUpperCase() as CharacterClass;
    if (!ALL_PLAYABLE_CLASSES.includes(nextClass)) {
      player.session.sendLine('Valid classes: `warrior`, `mage`, `cleric`, `rogue`.');
      return;
    }
    if (!remainingClasses.includes(nextClass)) {
      player.session.sendLine(
        `{RYou have already played ${nextClass} in your current Tier cycle! Remaining classes: ${remainingClasses.join(', ')}.{x`
      );
      return;
    }

    const remainder = args.trim().slice(parts[0].length).trim();
    const chosenSkills: string[] = [];
    const tokenRegex = /'([^']+)'|"([^"]+)"|(\S+)/g;
    let m: RegExpExecArray | null;
    while ((m = tokenRegex.exec(remainder)) !== null) {
      const rawSkill = (m[1] ?? m[2] ?? m[3]).toLowerCase();
      if (!chosenSkills.includes(rawSkill)) chosenSkills.push(rawSkill);
    }

    if (chosenSkills.length === 0 || chosenSkills.length > 2) {
      player.session.sendLine("Specify 1 or 2 active abilities from your current class to retain (e.g. `remort mage heal 'holy word'`).");
      return;
    }

    for (const sk of chosenSkills) {
      const def = ABILITIES[sk];
      if (!def || def.passive || !def.classes.includes(currentClass)) {
        player.session.sendLine(`{R'${sk}' is not a valid active ability of your current class (${currentClass}).{x`);
        return;
      }
    }

    const nextRemortTotal = remortCount + 1;
    const mergedSkills = Array.from(new Set([...retained, ...chosenSkills]));
    const updatedCycleHistory = [...completedInCycle, currentClass];

    const cfg = CLASS_CONFIG[nextClass];
    player.characterClass = nextClass;
    player.level = 1;
    player.exp = 0;

    player.stats.str += 2;
    player.stats.dex += 2;
    player.stats.con += 2;
    player.stats.int += 2;
    player.stats.wis += 2;

    player.maxHp = cfg.baseHp + nextRemortTotal * 50 + tier * 150;
    player.hp = player.maxHp;
    player.maxMana = cfg.baseMana + nextRemortTotal * 35 + tier * 150;
    player.mana = player.maxMana;
    player.moves = player.maxMoves;

    player.flags['remortCount'] = nextRemortTotal;
    player.flags['remortSkills'] = mergedSkills;
    player.flags['remortHistory'] = updatedCycleHistory;

    if (TalentManager.getTotalEarnedPoints(player) < MAX_TOTAL_TALENT_POINTS) {
      player.talentPoints = Math.min(
        MAX_TOTAL_TALENT_POINTS - TalentManager.getSpentPoints(player),
        player.talentPoints + 2
      );
    }

    await PlayerPersistence.savePlayer(player);

    player.session.sendLine(`\r\n{M*** REMORT COMPLETE! You are now a Tier ${tier} (Cycle ${updatedCycleHistory.length}/3) ${nextClass}! ***{x`);
    player.session.sendLine(`{CCompleted Classes in Cycle:{x ${updatedCycleHistory.join(' -> ')}`);
    player.session.sendLine(`{GRetained Legacy Skills:{x ${mergedSkills.join(', ')}`);

    for (const other of world.players.values()) {
      if (other.characterId !== player.characterId) {
        other.session.sendLine(
          `\r\n{Y[Ascension] ${player.name} has remorted into a Tier ${tier} ${nextClass}!{x`
        );
      }
    }
  }, ['ascend'], { category: 'General' });
  registry.register('retier', async (player, args, world) => {
    if (!FeatureFlags.isEnabled('REMORT')) {
      player.session.sendLine('{YRe-Tier ascension is temporarily disabled by administrators.{x');
      return;
    }

    const room = world.rooms.get(player.roomId);
    if (!room || (room.id !== 1 && !room.flags.includes('BANK'))) {
      player.session.sendLine('You must visit the Temple of the Dawn (#1) or a Sacred Sanctuary to Re-Tier.');
      return;
    }

    const tier = getPlayerTier(player);
    const completedInCycle = getCompletedClassesInCycle(player);
    const currentClass = player.characterClass as CharacterClass;
    const allCompletedWithCurrent = Array.from(new Set([...completedInCycle, currentClass]));
    const classesNeeded = Math.max(0, CLASSES_PER_TIER - allCompletedWithCurrent.length);

    if (player.level < MAX_PLAYER_LEVEL) {
      player.session.sendLine(`{RYou must reach Level ${MAX_PLAYER_LEVEL} before you can Re-Tier (Current: Level ${player.level}).{x`);
      return;
    }
    if (classesNeeded > 0) {
      player.session.sendLine(
        `{RYou must complete ${CLASSES_PER_TIER} distinct classes in your current Tier before Re-Tiering (${allCompletedWithCurrent.length}/${CLASSES_PER_TIER} completed).{x`
      );
      return;
    }
    if (player.targetId) {
      player.session.sendLine('{RYou cannot Re-Tier while in combat!{x');
      return;
    }

    const parts = args.trim().split(/\s+/).filter(Boolean);
    const nextClass = (parts[0] || '').toUpperCase() as CharacterClass;
    if (!ALL_PLAYABLE_CLASSES.includes(nextClass)) {
      player.session.sendLine('Usage: `retier <startingClass> [finalSkill1] [finalSkill2]` (warrior, mage, cleric, or rogue)');
      return;
    }

    const remainder = args.trim().slice(parts[0].length).trim();
    const finalChosenSkills: string[] = [];
    const tokenRegex = /'([^']+)'|"([^"]+)"|(\S+)/g;
    let m: RegExpExecArray | null;
    while ((m = tokenRegex.exec(remainder)) !== null && finalChosenSkills.length < 2) {
      const rawSkill = (m[1] ?? m[2] ?? m[3]).toLowerCase();
      const def = ABILITIES[rawSkill];
      if (def && !def.passive && def.classes.includes(currentClass) && !finalChosenSkills.includes(rawSkill)) {
        finalChosenSkills.push(rawSkill);
      }
    }

    const nextTier = tier + 1;
    const allPermanentSkills = Array.from(new Set([...getRetainedSkills(player), ...finalChosenSkills]));
    const cfg = CLASS_CONFIG[nextClass];

    player.characterClass = nextClass;
    player.level = 1;
    player.exp = 0;

    player.stats.str += 2;
    player.stats.dex += 2;
    player.stats.con += 2;
    player.stats.int += 2;
    player.stats.wis += 2;

    player.maxHp = cfg.baseHp + nextTier * 150;
    player.hp = player.maxHp;
    player.maxMana = cfg.baseMana + nextTier * 150;
    player.mana = player.maxMana;
    player.moves = player.maxMoves;

    player.flags['prestigeTier'] = nextTier;
    player.flags['remortHistory'] = [];
    player.flags['remortSkills'] = [];
    player.flags['permanentRetainedSkills'] = allPermanentSkills;

    await PlayerPersistence.savePlayer(player);

    player.session.sendLine(`\r\n{Y*** PRESTIGE RE-TIER COMPLETE! You have ascended to TIER ${nextTier} ${nextClass}! ***{x`);
    player.session.sendLine(`{GPermanent Bonuses:{x +2 All Base Stats, +150 Base HP/Mana, and -${nextTier * 5} Levels on all Spell & Equipment requirements!`);
    player.session.sendLine(`{CPermanently Locked Legacy Spells/Skills (${allPermanentSkills.length}):{x ${allPermanentSkills.length > 0 ? allPermanentSkills.join(', ') : 'None'}`);

    for (const other of world.players.values()) {
      if (other.characterId !== player.characterId) {
        other.session.sendLine(
          `\r\n{M[Grand Ascension] ${player.name} has completed all 4 classes and ascended to PRESTIGE TIER ${nextTier}!{x`
        );
      }
    }
  }, [], { category: 'General' });
}
