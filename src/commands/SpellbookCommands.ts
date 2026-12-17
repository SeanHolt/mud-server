import { ABILITIES, type AbilityDef } from '../combat/Skills.js';
import { PlayerPersistence } from '../db/PlayerPersistence.js';
import { sprintf } from '../utils/sprintf.js';
import type { LivePlayer } from '../world/Entities.js';
import type { CommandRegistry } from './CommandRegistry.js';
import { getPlayerTier, getRetainedSkills } from './RemortCommands.js';

export const WIZARD_SPELLBOOK_CONFIG = {
  maxScribedBase: 12,
  scribedPerLevels: 5,
  maxMemorizedBase: 4,
  memorizedPerLevels: 10,
};

export function getMaxScribedSpells(player: LivePlayer): number {
  return (
    WIZARD_SPELLBOOK_CONFIG.maxScribedBase +
    Math.floor(player.level / WIZARD_SPELLBOOK_CONFIG.scribedPerLevels)
  );
}

export function getMaxMemorizedSpells(player: LivePlayer): number {
  return (
    WIZARD_SPELLBOOK_CONFIG.maxMemorizedBase +
    Math.floor(player.level / WIZARD_SPELLBOOK_CONFIG.memorizedPerLevels)
  );
}

export function isWizardSpellbookEligible(ability: AbilityDef): boolean {
  return (
    ability.manaCost > 0 &&
    !ability.passive &&
    (ability.classes.includes('WIZARD') || ability.classes.includes('MAGE'))
  );
}

export function canWizardCastSpell(player: LivePlayer, abilityName: string): boolean {
  if (player.characterClass !== 'WIZARD') return true;
  if (getRetainedSkills(player).includes(abilityName)) return true;
  return player.spellbook.memorizedSpells.has(abilityName);
}

export function registerSpellbookCommands(registry: CommandRegistry): void {
  registry.register(
    'spellbook',
    (player) => {
      if (player.characterClass !== 'WIZARD') {
        player.session.sendLine(
          'Only Wizards maintain a Vancian Spellbook. Use `spells` to view your innate class spells.',
        );
        return;
      }

      const maxScribed = getMaxScribedSpells(player);
      const maxMem = getMaxMemorizedSpells(player);
      const scribed = Array.from(player.spellbook.scribedSpells).sort();
      const memorized = player.spellbook.memorizedSpells;

      player.session.sendLine('\r\n{M=== Arcane Spellbook & Memorized Grimoire ==={x');
      player.session.sendLine(
        `  Scribed Capacity   : {C${scribed.length}/${maxScribed}{x   |   Memorized Slots: {G${memorized.size}/${maxMem}{x`,
      );

      if (scribed.length === 0) {
        player.session.sendLine(
          '\r\n  Your spellbook pages are blank. Use `scribe <spellName>` to copy eligible Wizard/Mage spells!',
        );
        return;
      }

      player.session.sendLine('\r\n  {WScribed Spells:{x');
      for (const key of scribed) {
        const def = ABILITIES[key];
        const isMem = memorized.has(key);
        const tag = isMem ? '{G[MEMORIZED]{x' : '{D[Scribed]  {x';
        player.session.sendLine(
          sprintf(
            '    %s {C%-20.20s{x (%3d Mana) — %s',
            tag,
            key,
            def?.manaCost ?? 0,
            def?.description ?? '',
          ),
        );
      }
      player.session.sendLine('\r\nCommands: `scribe <spell>`, `memorize <spell>`, `forget <spell>`');
    },
    ['grimoire'],
    { category: 'Magic' },
  );

  registry.register(
    'scribe',
    async (player, args) => {
      if (player.characterClass !== 'WIZARD') {
        player.session.sendLine('Only Wizards can scribe spells into a spellbook.');
        return;
      }
      const query = args.trim().toLowerCase();
      if (!query) {
        const tier = getPlayerTier(player);
        const available = Object.values(ABILITIES)
          .filter((a) => isWizardSpellbookEligible(a) && player.level >= Math.max(1, a.minLevel - tier * 5))
          .map((a) => `${a.name} (Lvl ${Math.max(1, a.minLevel - tier * 5)})`);
        player.session.sendLine('Usage: `scribe <spellName>`');
        player.session.sendLine(
          `{CEligible Arcane Spells at Your Level:{x ${available.join(', ') || 'None'}`,
        );
        return;
      }

      const def = ABILITIES[query];
      if (!def || !isWizardSpellbookEligible(def)) {
        player.session.sendLine(
          `'${args.trim()}' is not an arcane spell that can be scribed into a Wizard's spellbook.`,
        );
        return;
      }

      const tier = getPlayerTier(player);
      const reqLvl = Math.max(1, def.minLevel - tier * 5);
      if (player.level < reqLvl) {
        player.session.sendLine(`{RYou must reach Level ${reqLvl} to decipher and scribe ${def.name}.{x`);
        return;
      }

      if (player.spellbook.scribedSpells.has(def.name)) {
        player.session.sendLine(`You have already scribed '${def.name}' into your spellbook.`);
        return;
      }

      const maxScribed = getMaxScribedSpells(player);
      if (player.spellbook.scribedSpells.size >= maxScribed) {
        player.session.sendLine(
          `{RYour spellbook is full (${player.spellbook.scribedSpells.size}/${maxScribed} scribed spells)! Level up to expand capacity.{x`,
        );
        return;
      }

      player.spellbook.scribedSpells.add(def.name);
      if (player.spellbook.memorizedSpells.size < getMaxMemorizedSpells(player)) {
        player.spellbook.memorizedSpells.add(def.name);
      }
      await PlayerPersistence.savePlayer(player);
      player.session.sendLine(
        `{GYou carefully scribe '${def.name}' into your spellbook (${player.spellbook.scribedSpells.size}/${maxScribed} scribed, ${player.spellbook.memorizedSpells.size}/${getMaxMemorizedSpells(player)} memorized).{x`,
      );
    },
    [],
    { category: 'Magic' },
  );

  registry.register(
    'memorize',
    async (player, args) => {
      if (player.characterClass !== 'WIZARD') {
        player.session.sendLine('Only Wizards memorize spells from a spellbook.');
        return;
      }
      if (player.targetId) {
        player.session.sendLine('{RYou cannot study and memorize spells while in combat!{x');
        return;
      }
      const query = args.trim().toLowerCase();
      if (!query) {
        player.session.sendLine('Usage: `memorize <scribedSpellName>`');
        return;
      }
      if (!player.spellbook.scribedSpells.has(query)) {
        player.session.sendLine(
          `You do not have '${query}' scribed in your spellbook. Use \`scribe ${query}\` first.`,
        );
        return;
      }
      if (player.spellbook.memorizedSpells.has(query)) {
        player.session.sendLine(`You already have '${query}' memorized.`);
        return;
      }
      const maxMem = getMaxMemorizedSpells(player);
      if (player.spellbook.memorizedSpells.size >= maxMem) {
        player.session.sendLine(
          `{RAll ${maxMem} memorization slots are full! Use \`forget <spell>\` first to free a slot.{x`,
        );
        return;
      }

      player.spellbook.memorizedSpells.add(query);
      await PlayerPersistence.savePlayer(player);
      player.session.sendLine(
        `{CYou study your grimoire and memorize '${query}' (${player.spellbook.memorizedSpells.size}/${maxMem} slots used).{x`,
      );
    },
    ['prep', 'prepare'],
    { category: 'Magic' },
  );

  registry.register(
    'forget',
    async (player, args) => {
      if (player.characterClass !== 'WIZARD') {
        player.session.sendLine('Only Wizards manage memorized spellbook slots.');
        return;
      }
      const query = args.trim().toLowerCase();
      if (!query || !player.spellbook.memorizedSpells.has(query)) {
        player.session.sendLine(`You do not currently have '${args.trim()}' memorized.`);
        return;
      }

      player.spellbook.memorizedSpells.delete(query);
      await PlayerPersistence.savePlayer(player);
      player.session.sendLine(
        `{YYou clear '${query}' from your active memory (${player.spellbook.memorizedSpells.size}/${getMaxMemorizedSpells(player)} slots used).{x`,
      );
    },
    ['unmemorize'],
    { category: 'Magic' },
  );
}
