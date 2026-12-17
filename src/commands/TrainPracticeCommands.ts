import { ABILITIES, type CharacterClass } from '../combat/Skills.js';
import { PlayerPersistence } from '../db/PlayerPersistence.js';
import type { LivePlayer } from '../world/Entities.js';
import type { World } from '../world/World.js';
import type { CommandRegistry } from './CommandRegistry.js';
import { getRetainedSkills } from './RemortCommands.js';

export const MAX_STAT_VALUE = 25;
export const BASE_SKILL_PROFICIENCY = 25;

export function getSkillProficiency(player: LivePlayer, skillName: string): number {
  return player.skillProficiency.get(skillName.toLowerCase()) ?? BASE_SKILL_PROFICIENCY;
}

export function getProficiencyMultiplier(player: LivePlayer, skillName: string): number {
  const prof = getSkillProficiency(player, skillName);
  // Scales smoothly from 0.65x at 25% proficiency up to 1.15x at 100% mastery
  return 0.5 + (prof / 100) * 0.65;
}

export function tryImproveSkillPassive(player: LivePlayer, skillName: string): void {
  const key = skillName.toLowerCase();
  const current = getSkillProficiency(player, key);
  if (current >= 100) return;

  // Higher WIS/INT improves chance to learn through active combat usage
  const wisBonus = Math.max(0, player.stats.wis - 10) * 0.4;
  const learnChance = Math.max(2, 12 - Math.floor(current / 10) + wisBonus);
  if (Math.random() * 100 < learnChance) {
    const next = Math.min(100, current + 1);
    player.skillProficiency.set(key, next);
    player.session.sendLine(`{GYou have become better at ${key}! (${next}%){x`);
  }
}

function findTrainerOrSanctuary(player: LivePlayer, world: World): { ok: boolean; trainerName: string } {
  const room = world.rooms.get(player.roomId);
  if (!room) return { ok: false, trainerName: '' };

  const guildmaster = Array.from(room.mobs.values()).find((m) => m.aiFlags.includes('GUILDMASTER'));
  if (guildmaster) return { ok: true, trainerName: guildmaster.shortDesc };

  // Also allow training/practicing in Town Square (#1) or SAFE sanctuaries
  if (room.id === 1 || room.flags.includes('SAFE')) {
    return { ok: true, trainerName: 'the Guild Instructor' };
  }

  return { ok: false, trainerName: '' };
}

export function registerTrainPracticeCommands(registry: CommandRegistry): void {
  registry.register(
    'train',
    async (player, args, world) => {
      const { ok, trainerName } = findTrainerOrSanctuary(player, world);
      if (!ok) {
        player.session.sendLine(
          'There is no trainer here. Visit Town Square (#1), a Safe Sanctuary, or a Guildmaster.',
        );
        return;
      }

      const statArg = args.trim().toLowerCase();
      if (!statArg) {
        player.session.sendLine('\r\n{Y=== Attribute & Vital Training ==={x');
        player.session.sendLine(`  Available Training Sessions: {G${player.trains}{x`);
        player.session.sendLine(
          `  {Cstr{x : ${player.stats.str}/${MAX_STAT_VALUE}   {Cdex{x : ${player.stats.dex}/${MAX_STAT_VALUE}   {Ccon{x : ${player.stats.con}/${MAX_STAT_VALUE}`,
        );
        player.session.sendLine(
          `  {Cint{x : ${player.stats.int}/${MAX_STAT_VALUE}   {Cwis{x : ${player.stats.wis}/${MAX_STAT_VALUE}`,
        );
        player.session.sendLine(`  {Ghp {x : +20 Max HP (Current Base: ${player.maxHp})`);
        player.session.sendLine(`  {Bmana{x: +20 Max Mana (Current Base: ${player.maxMana})`);
        player.session.sendLine('\r\nUsage: `train <str|dex|con|int|wis|hp|mana>`');
        return;
      }

      if (player.trains <= 0) {
        player.session.sendLine('{RYou have no training sessions remaining! Gain levels to earn more.{x');
        return;
      }

      const coreStats = ['str', 'dex', 'con', 'int', 'wis'] as const;
      type CoreStat = (typeof coreStats)[number];

      if (coreStats.includes(statArg as CoreStat)) {
        const key = statArg as CoreStat;
        if (player.stats[key] >= MAX_STAT_VALUE) {
          player.session.sendLine(
            `{YYour ${key.toUpperCase()} is already at the natural limit of ${MAX_STAT_VALUE}.{x`,
          );
          return;
        }
        player.trains -= 1;
        player.stats[key] += 1;
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(
          `{G${trainerName} drills you rigorously! Your ${key.toUpperCase()} increases to ${player.stats[key]}! (${player.trains} train(s) left){x`,
        );
        return;
      }

      if (statArg === 'hp') {
        player.trains -= 1;
        player.maxHp += 20;
        player.hp += 20;
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(
          `{G${trainerName} toughens your endurance! Base Max HP increases by +20 to ${player.maxHp}! (${player.trains} train(s) left){x`,
        );
        return;
      }

      if (statArg === 'mana') {
        player.trains -= 1;
        player.maxMana += 20;
        player.mana += 20;
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(
          `{C${trainerName} expands your arcane reserves! Base Max Mana increases by +20 to ${player.maxMana}! (${player.trains} train(s) left){x`,
        );
        return;
      }

      player.session.sendLine('Valid options: `str`, `dex`, `con`, `int`, `wis`, `hp`, or `mana`.');
    },
    [],
    { category: 'General' },
  );

  registry.register(
    'practice',
    async (player, args, world) => {
      const { ok, trainerName } = findTrainerOrSanctuary(player, world);
      if (!ok) {
        player.session.sendLine(
          'There is no Guildmaster here to practice with. Visit Town Square (#1) or a Safe Sanctuary.',
        );
        return;
      }

      const retained = new Set(getRetainedSkills(player));
      const knownAbilities = Object.values(ABILITIES).filter(
        (a) =>
          (a.classes.includes(player.characterClass as CharacterClass) && player.level >= a.minLevel) ||
          retained.has(a.name),
      );

      const query = args.trim().toLowerCase();
      if (!query) {
        player.session.sendLine('\r\n{Y=== Skill & Spell Proficiency ==={x');
        player.session.sendLine(`  Available Practice Sessions: {G${player.practices}{x`);
        for (const ab of knownAbilities) {
          const prof = getSkillProficiency(player, ab.name);
          const color = prof >= 100 ? '{Y' : prof >= 75 ? '{G' : '{W';
          const tag = ab.passive ? '{D[Passive]{x' : '{C[Active] {x';
          player.session.sendLine(`  ${tag} ${ab.name.padEnd(20)} ${color}${String(prof).padStart(3)}%{x`);
        }
        player.session.sendLine('\r\nUsage: `practice <skillOrSpellName>` (raises proficiency up to 100%)');
        return;
      }

      const ability = knownAbilities.find((a) => a.name.toLowerCase().startsWith(query));
      if (!ability) {
        player.session.sendLine(`You have not unlocked any skill or spell matching '${args.trim()}'.`);
        return;
      }

      if (player.practices <= 0) {
        player.session.sendLine('{RYou have no practice sessions left! Gain levels to earn more.{x');
        return;
      }

      const currentProf = getSkillProficiency(player, ability.name);
      if (currentProf >= 100) {
        player.session.sendLine(`{YYou have already mastered ${ability.name} (100%)!{x`);
        return;
      }

      // Higher INT/WIS grants +12% to +18% per practice session
      const mentalStat = ability.manaCost > 0 ? player.stats.int : player.stats.wis;
      const gain = Math.min(20, Math.max(10, 10 + Math.floor((mentalStat - 10) / 2)));
      const nextProf = Math.min(100, currentProf + gain);

      player.practices -= 1;
      player.skillProficiency.set(ability.name.toLowerCase(), nextProf);
      await PlayerPersistence.savePlayer(player);

      player.session.sendLine(
        `{GYou practice ${ability.name} with ${trainerName}! Proficiency rises from ${currentProf}% to ${nextProf}% (${player.practices} practice(s) left).{x`,
      );
    },
    ['prac'],
    { category: 'General' },
  );
}
