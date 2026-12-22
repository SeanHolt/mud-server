import { PlayerPersistence } from '../db/PlayerPersistence.js';
import type { LiveItem } from '../world/Entities.js';
import { findInventoryItem, isAtServiceHub } from '../world/PlayerUtils.js';
import { LOOK_AND_FEEL_STYLES, WardrobeManager } from '../world/WardrobeManager.js';
import type { CommandRegistry } from './CommandRegistry.js';

export function registerTransmogCommands(registry: CommandRegistry): void {
  registry.register(
    'wardrobe',
    async (player, args) => {
      const slotFilter = args.trim().toUpperCase();
      const unlocked = await WardrobeManager.getUnlockedStyleKeys(player.accountId);

      player.session.sendLine('\r\n{M=== Account-Wide Appearance Wardrobe ==={x');
      const styles = Object.values(LOOK_AND_FEEL_STYLES).filter(
        (st) => unlocked.has(st.key) && (!slotFilter || st.slot === slotFilter),
      );

      if (styles.length === 0) {
        player.session.sendLine('  {DNo unlocked appearances matching that slot filter.{x');
        return;
      }

      for (const st of styles) {
        const tag = st.isDefaultGeneric ? '{D[Default]{x' : '{C[Unlocked]{x';
        player.session.sendLine(
          `  ${tag} {W[${st.slot.padEnd(6)}]{x {Y${st.key.padEnd(22)}{x -> ${st.transmogShortDesc}`,
        );
      }

      player.session.sendLine(
        '\r\n{DUsage: `transmog <slot|itemKeyword> <styleKey>` | `transmog clear <slot|itemKeyword>`{x',
      );
    },
    ['appearances', 'styles'],
    {
      category: 'Equipment',
      usage: 'wardrobe [slot]',
      description: 'Lists all unlocked account-wide Look-and-Feel styles available for transmogrification.',
    },
  );

  registry.register(
    'transmog',
    async (player, args, world) => {
      if (!isAtServiceHub(player, world, ['SAFE', 'FORGE', 'ALCHEMY'])) {
        player.session.sendLine('Visit Town Square (#1) or a Crafting Hall to transmogrify gear.');
        return;
      }

      const tokens = args.trim().split(/\s+/).filter(Boolean);
      if (tokens.length < 2) {
        player.session.sendLine(
          'Usage: `transmog <slot|itemKeyword> <styleKey>` or `transmog clear <slot|itemKeyword>`',
        );
        return;
      }

      const resolveTargetItem = (targetRaw: string): LiveItem | undefined => {
        const upperSlot = targetRaw.toUpperCase();
        if (player.equipment[upperSlot]) return player.equipment[upperSlot];
        return (
          Object.values(player.equipment).find((it) =>
            it.keywords.toLowerCase().includes(targetRaw.toLowerCase()),
          ) ?? findInventoryItem(player, targetRaw.toLowerCase())
        );
      };

      if (tokens[0].toLowerCase() === 'clear' || tokens[0].toLowerCase() === 'remove') {
        const target = resolveTargetItem(tokens.slice(1).join(' '));
        if (!target) {
          player.session.sendLine("You aren't wearing or carrying any item matching that slot or name.");
          return;
        }
        if (!WardrobeManager.clearTransmog(target)) {
          player.session.sendLine(`${target.shortDesc} is not currently transmogrified.`);
          return;
        }
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(`{YRestored original appearance: ${target.shortDesc}.{x`);
        return;
      }

      const styleKey = tokens[tokens.length - 1].toLowerCase();
      const targetQuery = tokens.slice(0, -1).join(' ');
      const target = resolveTargetItem(targetQuery);
      if (!target) {
        player.session.sendLine("You aren't wearing or carrying any item matching that slot or name.");
        return;
      }

      const style = LOOK_AND_FEEL_STYLES[styleKey];
      if (!style) {
        player.session.sendLine(
          `{RUnknown appearance style '${styleKey}'. Type \`wardrobe\` to see unlocked styles.{x`,
        );
        return;
      }

      const unlocked = await WardrobeManager.getUnlockedStyleKeys(player.accountId);
      if (!unlocked.has(style.key)) {
        player.session.sendLine(
          `{RYou have not unlocked '${style.label}' on your account yet. Equip or disenchant an item with that look first!{x`,
        );
        return;
      }

      if ((target.wearSlot ?? '').toUpperCase() !== style.slot) {
        player.session.sendLine(
          `{RSlot mismatch: '${style.label}' is for ${style.slot} gear, whereas ${target.shortDesc} goes in ${target.wearSlot ?? 'NONE'}.{x`,
        );
        return;
      }

      const itemLvl = typeof target.properties.minLevel === 'number' ? target.properties.minLevel : 1;
      const cost = 50 + itemLvl * 5;
      if (player.gold < cost) {
        player.session.sendLine(
          `{RTransmogrifying ${target.shortDesc} costs ${cost} gold (you have ${player.gold}g).{x`,
        );
        return;
      }

      player.gold -= cost;
      WardrobeManager.applyTransmog(target, style);
      await PlayerPersistence.savePlayer(player);
      player.session.sendLine(
        `{M*** Transmogrified gear for ${cost}g -> ${target.shortDesc} (all stats, enchants, and gems preserved)! ***{x`,
      );
    },
    ['xmog', 'glamour'],
    {
      category: 'Equipment',
      usage: 'transmog <slot|item> <styleKey> | transmog clear <slot|item>',
      description:
        'Projects an unlocked account-wide Look-and-Feel appearance onto equipped or carried gear.',
    },
  );
}
