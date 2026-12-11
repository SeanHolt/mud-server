import { CommandRegistry } from './CommandRegistry.js';
import { ABILITIES, CLASS_CONFIG, CharacterClass } from '../combat/Skills.js';
import { MAX_PLAYER_LEVEL } from '../combat/CombatManager.js';
import { MAX_TOTAL_TALENT_POINTS, TalentManager } from '../combat/Talents.js';
import { PlayerPersistence } from '../db/PlayerPersistence.js';
import { LivePlayer } from '../world/Entities.js';
import { FeatureFlags } from '../engine/FeatureFlags.js';

export function getRemortCount(player: LivePlayer): number {
  return typeof player.flags['remortCount'] === 'number' ? player.flags['remortCount'] : 0;
}

export function getRetainedSkills(player: LivePlayer): string[] {
  const raw = player.flags['remortSkills'];
  return Array.isArray(raw) ? raw.filter((s): s is string => typeof s === 'string') : [];
}

export function getCompletedClasses(player: LivePlayer): string[] {
  const raw = player.flags['remortHistory'];
  return Array.isArray(raw) ? raw.filter((c): c is string => typeof c === 'string') : [];
}

export function registerRemortCommands(registry: CommandRegistry): void {
  registry.register('remort', async (player, args, world) => {
    if (!FeatureFlags.isEnabled('REMORT')) {
      player.session.sendLine('{YRemort ascension is temporarily disabled by administrators.{x');
      return;
    }

    const parts = args.trim().split(/\s+/).filter(Boolean);
    const sub = (parts[0] || '').toLowerCase();

    // Staff recovery command to restore a retained skill onto a character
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

    const remortCount = getRemortCount(player);
    const retained = getRetainedSkills(player);
    const completedClasses = getCompletedClasses(player);

    if (!sub || sub === 'status' || sub === 'info') {
      player.session.sendLine('\r\n{M=== Prestige Ascension & Remort Status ==={x');
      player.session.sendLine(`  Current Tier      : {YRemort ${remortCount}{x`);
      player.session.sendLine(`  Completed Classes : {C${completedClasses.length > 0 ? completedClasses.join(' -> ') : 'None yet'}{x`);
      player.session.sendLine(`  Retained Skills   : {G${retained.length > 0 ? retained.join(', ') : 'None'}{x`);

      if (player.level < MAX_PLAYER_LEVEL) {
        player.session.sendLine(`\r\n{YReach Level ${MAX_PLAYER_LEVEL} to unlock your next Remort ascension.{x`);
        return;
      }

      const classAbilities = Object.values(ABILITIES)
        .filter((a) => a.classes.includes(player.characterClass as CharacterClass) && !a.passive)
        .map((a) => a.name);

      player.session.sendLine('\r\n{YYou have reached Level 50 and are eligible to Remort!{x');
      player.session.sendLine('  Ascending resets your level to 1, grants +2 permanent stats, +50 HP, +35 Mana, +2 Talent Points,');
      player.session.sendLine('  and lets you keep up to 2 active skills/spells from your current class forever.');
      player.session.sendLine(`  {CCurrent Class Abilities:{x ${classAbilities.join(', ')}`);
      player.session.sendLine('\r\nUsage: `remort <newClass> <skill1> [skill2]`');
      player.session.sendLine("Example: `remort warrior heal 'divine restoration'`");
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

    const nextClass = sub.toUpperCase() as CharacterClass;
    if (!['WARRIOR', 'MAGE', 'CLERIC', 'ROGUE'].includes(nextClass)) {
      player.session.sendLine('Valid classes: `warrior`, `mage`, `cleric`, `rogue`.');
      return;
    }

    // Parse remaining tokens (supports single-quoted multi-word skill names like 'divine restoration')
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
      if (!def || def.passive || !def.classes.includes(player.characterClass as CharacterClass)) {
        player.session.sendLine(`{R'${sk}' is not a valid active ability of your current class (${player.characterClass}).{x`);
        return;
      }
    }

    const previousClass = player.characterClass;
    const nextTier = remortCount + 1;
    const mergedSkills = Array.from(new Set([...retained, ...chosenSkills]));
    const updatedHistory = [...completedClasses, previousClass];

    const cfg = CLASS_CONFIG[nextClass];
    player.characterClass = nextClass;
    player.level = 1;
    player.exp = 0;

    player.stats.str += 2;
    player.stats.dex += 2;
    player.stats.con += 2;
    player.stats.int += 2;
    player.stats.wis += 2;

    player.maxHp = cfg.baseHp + nextTier * 50;
    player.hp = player.maxHp;
    player.maxMana = cfg.baseMana + nextTier * 35;
    player.mana = player.maxMana;
    player.moves = player.maxMoves;

    player.flags['remortCount'] = nextTier;
    player.flags['remortSkills'] = mergedSkills;
    player.flags['remortHistory'] = updatedHistory;

    if (TalentManager.getTotalEarnedPoints(player) < MAX_TOTAL_TALENT_POINTS) {
      player.talentPoints = Math.min(
        MAX_TOTAL_TALENT_POINTS - TalentManager.getSpentPoints(player),
        player.talentPoints + 2
      );
    }

    // Immediately persist the ascension, retained skills, and class history to PostgreSQL
    await PlayerPersistence.savePlayer(player);

    player.session.sendLine(`\r\n{M*** ASCENSION COMPLETE! You are now a Remort ${nextTier} ${nextClass}! ***{x`);
    player.session.sendLine(`{CCompleted Classes:{x ${updatedHistory.join(' -> ')}`);
    player.session.sendLine(`{GRetained Legacy Skills:{x ${mergedSkills.join(', ')}`);

    for (const other of world.players.values()) {
      if (other.characterId !== player.characterId) {
        other.session.sendLine(
          `\r\n{Y[Ascension] ${player.name} has transcended mortality and reborn as a Remort ${nextTier} ${nextClass}!{x`
        );
      }
    }
  }, ['ascend'], { category: 'General' });
}
