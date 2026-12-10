import { CommandRegistry } from './CommandRegistry.js';
import { ABILITIES, CharacterClass, CLASS_CONFIG } from '../combat/Skills.js';
import { PlayerPersistence } from '../db/PlayerPersistence.js';
import { LivePlayer } from '../world/Entities.js';
import { MAX_PLAYER_LEVEL } from '../combat/CombatManager.js';
import { FeatureFlags } from '../engine/FeatureFlags.js';
import { MAX_TOTAL_TALENT_POINTS, TalentManager } from '../combat/Talents.js';

const VALID_CLASSES = ['WARRIOR', 'MAGE', 'CLERIC', 'ROGUE'] as const;
type PlayerClass = (typeof VALID_CLASSES)[number];

export function getRemortCount(player: LivePlayer): number {
  return Number(player.flags['remortCount'] ?? 0);
}

export function getRetainedSkills(player: LivePlayer): string[] {
  const raw = player.flags['remortSkills'];
  return Array.isArray(raw) ? (raw as string[]) : [];
}

export function registerRemortCommands(registry: CommandRegistry): void {
  registry.register('remort', async (player, args, world) => {
    if (!FeatureFlags.isEnabled('REMORT')) {
      player.session.sendLine('{YRemort ascension is temporarily disabled by administrators.{x');
      return;
    }

    const room = world.rooms.get(player.roomId);
    if (!room || (!room.flags.includes('BANK') && room.id !== 1)) {
      player.session.sendLine('{YYou must visit the Temple of the Dawn (or Town Square) to undergo Remort ascension.{x');
      return;
    }

    if (player.targetId) {
      player.session.sendLine('{RYou cannot remort while in combat!{x');
      return;
    }

    const currentRemorts = getRemortCount(player);
    const retained = getRetainedSkills(player);

    if (player.level < MAX_PLAYER_LEVEL) {
      player.session.sendLine(
        `{YYou must reach Level ${MAX_PLAYER_LEVEL} to Remort (Current: Level ${player.level}, Remort Tier: ${currentRemorts}).{x`
      );
      return;
    }

    const parts = args.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) {
      const classSkills = Object.values(ABILITIES)
        .filter((a) => a.classes.includes(player.characterClass as CharacterClass) && !a.passive)
        .map((a) => a.name);

      player.session.sendLine('\r\n{Y=== Remort & Multiclass Ascension ==={x');
      player.session.sendLine(`  Current Tier: {MRemort ${currentRemorts}{x -> Ascending to {MRemort ${currentRemorts + 1}{x`);
      player.session.sendLine('  {GBenefits:{x');
      player.session.sendLine('    - Resets Level to 1 with +2 to ALL base stats (STR, DEX, CON, INT, WIS)');
      player.session.sendLine('    - Grants permanent +25 Max HP and +20 Max Mana');
      player.session.sendLine('    - Choose any class and keep up to 2 active skills/spells from your current class!');
      player.session.sendLine(`  {CAvailable ${player.characterClass} abilities to keep:{x ${classSkills.join(', ')}`);
      player.session.sendLine('\r\nUsage: {Wremort <WARRIOR|MAGE|CLERIC|ROGUE> [skill1] [skill2]{x');
      player.session.sendLine('  (Use quotes for multi-word spells, e.g. `remort WARRIOR heal sanctuary`)');
      return;
    }

    const chosenClass = parts[0].toUpperCase() as PlayerClass;
    if (!VALID_CLASSES.includes(chosenClass)) {
      player.session.sendLine(`{RInvalid class. Choose from: ${VALID_CLASSES.join(', ')}{x`);
      return;
    }

    // Parse up to 2 optional skill/spell names (supports quoted multi-word names)
    const skillArgsRaw = args.trim().slice(parts[0].length).trim();
    const requestedSkills: string[] = [];
    const tokenRegex = /'([^']+)'|"([^"]+)"|(\S+)/g;
    let match: RegExpExecArray | null;
    while ((match = tokenRegex.exec(skillArgsRaw)) !== null) {
      const name = (match[1] ?? match[2] ?? match[3]).toLowerCase();
      if (!requestedSkills.includes(name)) requestedSkills.push(name);
    }

    if (requestedSkills.length > 2) {
      player.session.sendLine('{RYou may select at most 2 abilities to carry over per remort.{x');
      return;
    }

    for (const skName of requestedSkills) {
      const def = ABILITIES[skName];
      if (!def || def.passive || !def.classes.includes(player.characterClass as CharacterClass)) {
        player.session.sendLine(`{R'${skName}' is not a valid active ability from your current class (${player.characterClass}).{x`);
        return;
      }
    }

    // Unequip all gear into inventory so class/level restrictions stay clean
    for (const [slot, item] of Object.entries(player.equipment)) {
      delete player.equipment[slot];
      player.inventory.push(item);
    }

    const nextRemort = currentRemorts + 1;
    const statBonus = nextRemort * 2;
    const baseCfg = CLASS_CONFIG[chosenClass];

    player.characterClass = chosenClass;
    player.level = 1;
    player.exp = 0;
    player.maxHp = baseCfg.baseHp + nextRemort * 25;
    player.hp = player.maxHp;
    player.maxMana = baseCfg.baseMana + nextRemort * 20;
    player.mana = player.maxMana;
    player.moves = player.maxMoves;
    player.stats = {
      str: baseCfg.stats.str + statBonus,
      dex: baseCfg.stats.dex + statBonus,
      con: baseCfg.stats.con + statBonus,
      int: baseCfg.stats.int + statBonus,
      wis: baseCfg.stats.wis + statBonus,
    };

    const mergedSkills = Array.from(new Set([...retained, ...requestedSkills])).slice(-4);
    player.flags['remortCount'] = nextRemort;
    player.flags['remortSkills'] = mergedSkills;

    if (TalentManager.getTotalEarnedPoints(player) < MAX_TOTAL_TALENT_POINTS) {
      player.talentPoints = Math.min(
        MAX_TOTAL_TALENT_POINTS - TalentManager.getSpentPoints(player),
        player.talentPoints + 2
      );
    }

    await PlayerPersistence.savePlayer(player);

    player.session.sendLine(`\r\n{M*** CONGRATULATIONS! YOU HAVE ASCENDED TO REMORT TIER ${nextRemort}! ***{x`);
    player.session.sendLine(`{GYou are reborn as a Level 1 ${chosenClass} with +${statBonus} permanent stats!{x`);
    if (mergedSkills.length > 0) {
      player.session.sendLine(`{CRetained Multiclass Abilities:{x ${mergedSkills.join(', ')}`);
    }

    for (const other of world.players.values()) {
      if (other.characterId !== player.characterId) {
        other.session.sendLine(`\r\n{Y[ANNOUNCEMENT] ${player.name} has ascended to Remort Tier ${nextRemort} as a ${chosenClass}!{x`);
      }
    }
  }, ['ascend'], { category: 'General' });
}
