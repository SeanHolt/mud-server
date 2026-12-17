import { getActiveMonkStance, MONK_STANCES, type MonkStanceDef } from '../combat/MonkStances.js';
import { ItemStats } from '../world/ItemStats.js';
import { findInventoryItem, getEffectiveItemMinLevel, hasRequiredLevel } from '../world/PlayerUtils.js';
import type { CommandRegistry } from './CommandRegistry.js';
import { getPlayerTier } from './RemortCommands.js';

const DUAL_WIELD_CLASSES = new Set(['WARRIOR', 'ROGUE', 'RANGER', 'PALADIN']);

export function registerStanceCommands(registry: CommandRegistry): void {
  registry.register(
    'stance',
    (player, args) => {
      if (player.characterClass !== 'MONK') {
        player.session.sendLine('Only Monks have mastered the animal & astral martial-arts stances.');
        return;
      }

      const sub = args.trim().toLowerCase();
      const active = getActiveMonkStance(player);

      if (!sub || sub === 'status' || sub === 'list') {
        player.session.sendLine('\r\n{Y=== Monk Martial Arts Stances ==={x');
        player.session.sendLine(
          `  Active Stance: {C${active ? `${active.name} (${active.damageType})` : 'None (Default Bludgeoning)'}{x\r\n`,
        );
        for (const st of Object.values(MONK_STANCES)) {
          const unlocked = player.level >= st.minLevel ? '{GReady{x' : `{RLvl ${st.minLevel}{x`;
          player.session.sendLine(
            `  {W%-8s{x [${unlocked}] %-24s | Type: {C%-8s{x (%s)`,
            st.key,
            st.name,
            st.damageType,
            st.description,
          );
        }
        player.session.sendLine('\r\nUsage: `stance <mantis|crane|tiger|dragon|none>`');
        return;
      }

      if (sub === 'none' || sub === 'clear' || sub === 'off') {
        delete player.flags['monk_stance'];
        player.session.sendLine('{YYou relax your martial posture and return to a neutral stance.{x');
        return;
      }

      const chosen = MONK_STANCES[sub as MonkStanceDef['key']];
      if (!chosen) {
        player.session.sendLine('Valid Monk stances: `mantis`, `crane`, `tiger`, `dragon`, or `none`.');
        return;
      }

      if (!hasRequiredLevel(player, chosen.minLevel)) {
        player.session.sendLine(`{RYou must reach Level ${chosen.minLevel} to adopt ${chosen.name}.{x`);
        return;
      }

      player.flags['monk_stance'] = chosen.key;
      player.session.sendLine(
        `{GYou shift into ${chosen.name}! Your strikes now inflict ${chosen.damageType} (${chosen.weaponAnalogue}) damage.{x`,
      );
    },
    ['stances'],
    {
      category: 'Combat',
      usage: 'stance [mantis|crane|tiger|dragon|none]',
      description:
        'Monk-only combat stances changing strike damage type (PIERCE, SLASH, BLUDGEON, FORCE) and posture bonuses.',
    },
  );

  registry.register(
    'second',
    (player, args, world) => {
      if (!DUAL_WIELD_CLASSES.has(player.characterClass)) {
        player.session.sendLine(
          'Only Warriors, Rogues, Rangers, and Paladins are trained in off-hand dual-wielding.',
        );
        return;
      }
      const query = args.trim();
      if (!query) {
        player.session.sendLine(
          'Usage: `second <weaponKeyword>` (equips a weapon in your off-hand SECOND slot)',
        );
        return;
      }
      if (!player.equipment['WIELD']) {
        player.session.sendLine('You must wield a primary weapon in your main hand first.');
        return;
      }
      if (player.equipment['SHIELD'] || player.equipment['HOLD']) {
        player.session.sendLine('Remove your shield or held item before wielding an off-hand weapon.');
        return;
      }

      const item = findInventoryItem(player, query, 'WEAPON');
      if (!item) {
        player.session.sendLine('You are not carrying a weapon by that name.');
        return;
      }

      const tier = getPlayerTier(player);
      const effMinLevel = getEffectiveItemMinLevel(item, tier);
      if (!hasRequiredLevel(player, effMinLevel)) {
        player.session.sendLine(
          `{RYou must be at least Level ${effMinLevel} to off-hand ${item.shortDesc}.{x`,
        );
        return;
      }

      const existing = player.equipment['SECOND'];
      if (existing) {
        delete player.equipment['SECOND'];
        player.inventory.push(existing);
        ItemStats.removeWearEffects(player, existing);
      }

      if (item.properties.bindOnEquip && !item.properties.bound) {
        item.properties.bound = true;
        player.session.sendLine(`{M${item.shortDesc} binds itself to your soul!{x`);
      }

      player.inventory = player.inventory.filter((i) => i !== item);
      player.equipment['SECOND'] = item;
      ItemStats.applyWearEffects(player, item);
      player.session.sendLine(`You wield ${item.shortDesc} in your off-hand.`);
      world.rooms
        .get(player.roomId)
        ?.broadcast(`${player.name} wields ${item.shortDesc} in their off-hand.`, player.characterId);
    },
    ['dualwield', 'offhand'],
    {
      category: 'Inventory',
      usage: 'second <weaponKeyword>',
      description: 'Equips a secondary weapon in your off-hand slot for extra dual-wield strikes in combat.',
    },
  );
}
