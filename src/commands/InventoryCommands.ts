import { ScriptRunner } from '../engine/ScriptRunner.js';
import type { LiveItem } from '../world/Entities.js';
import { formatTierSummary, getEquipmentSetDef, getEquippedSetCounts } from '../world/EquipmentSets.js';
import { groupItemsForDisplay } from '../world/ItemStacker.js';
import { ItemStats } from '../world/ItemStats.js';
import { getBonusMountCapacity } from '../world/MountCatalog.js';
import { getEffectiveItemMinLevel, hasRequiredLevel, resolveWearSlot } from '../world/PlayerUtils.js';
import { WardrobeManager } from '../world/WardrobeManager.js';
import type { CommandRegistry } from './CommandRegistry.js';
import { takeFromContainer } from './ContainerCommands.js';
import { findGearsetsContainingItem } from './GearsetCommands.js';
import { addKeyToKeyring } from './KeyringCommands.js';
import { getPlayerTier } from './RemortCommands.js';

function matchItem(items: LiveItem[], keyword: string): LiveItem | undefined {
  const kw = keyword.trim().toLowerCase();
  return items.find((item) => {
    const cleanShort = item.shortDesc
      .replace(/\{[a-zA-Z]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ');
    const searchable = `${item.keywords.toLowerCase()} ${cleanShort}`;
    return searchable.split(/\s+/).some((k) => k.startsWith(kw));
  });
}
const EQUIPMENT_DISPLAY_ORDER: Array<{ slot: string; label: string }> = [
  { slot: 'LIGHT', label: '<used as light>' },
  { slot: 'HEAD', label: '<worn on head>' },
  { slot: 'NECK', label: '<worn around neck>' },
  { slot: 'BODY', label: '<worn on body>' },
  { slot: 'BACK', label: '<worn about body>' },
  { slot: 'ARMS', label: '<worn on arms>' },
  { slot: 'HANDS', label: '<worn on hands>' },
  { slot: 'WRIST_L', label: '<worn on left wrist>' },
  { slot: 'WRIST_R', label: '<worn on right wrist>' },
  { slot: 'FINGER_L', label: '<worn on left finger>' },
  { slot: 'FINGER_R', label: '<worn on right finger>' },
  { slot: 'WAIST', label: '<worn about waist>' },
  { slot: 'LEGS', label: '<worn on legs>' },
  { slot: 'FEET', label: '<worn on feet>' },
  { slot: 'WIELD', label: '<wielded>' },
  { slot: 'SECOND', label: '<wielded off-hand>' },
  { slot: 'SHIELD', label: '<worn as shield>' },
  { slot: 'HOLD', label: '<held>' },
];

export function registerInventoryCommands(registry: CommandRegistry): void {
  registry.register(
    'inventory',
    (player) => {
      player.session.sendLine('\r\n{Y=== You are carrying ==={x');
      if (player.inventory.length === 0) {
        player.session.sendLine('  Nothing.');
        return;
      }
      const stacked = groupItemsForDisplay(player.inventory);
      for (const entry of stacked) {
        const boundTag = entry.representative.properties.bound ? ' {C(Soulbound){x' : '';
        player.session.sendLine(`  ${entry.displayText}${boundTag}`);
      }
    },
    ['inv', 'i'],
  );

  registry.register(
    'equipment',
    (player) => {
      player.session.sendLine('\r\n{Y=== You are using: ==={x');
      for (const { slot, label } of EQUIPMENT_DISPLAY_ORDER) {
        const item = player.equipment[slot];
        const paddedLabel = label.padEnd(23);
        if (item) {
          const boundTag = item.properties.bound ? ' {C(Soulbound){x' : '';
          player.session.sendLine(`  {c${paddedLabel}{x ${item.shortDesc}${boundTag}`);
        } else {
          player.session.sendLine(`  {c${paddedLabel}{x {D<empty>{x`);
        }
      }
    },
    ['eq'],
    { category: 'Inventory' },
  );

  registry.register(
    'get',
    (player, args, world) => {
      if (!args) {
        player.session.sendLine('Get what?');
        return;
      }

      const parts = args.trim().split(/\s+/);
      if (parts.length >= 2) {
        takeFromContainer(player, parts[0], parts[1], world);
        return;
      }

      const room = world.rooms.get(player.roomId);
      if (!room) return;

      const trimmedGet = args.trim().toLowerCase();
      if (trimmedGet === 'all' || trimmedGet.startsWith('all.')) {
        const subFilter = trimmedGet.startsWith('all.') ? trimmedGet.slice(4).trim() : '';
        const takeable = room.items.filter((i) => {
          if (i.templateId === 0 && i.itemType === 'CONTAINER' && !i.wearSlot) return false; // skip corpses
          if (!subFilter) return true;
          return matchItem([i], subFilter) !== undefined;
        });

        if (takeable.length === 0) {
          player.session.sendLine(
            subFilter
              ? `There is nothing matching '${subFilter}' here to pick up.`
              : 'There is nothing here you can pick up.',
          );
          return;
        }

        const maxItems = 25 + player.stats.str + getBonusMountCapacity(player);
        let pickedCount = 0;

        for (const item of takeable) {
          if (item.properties.isResourceNode) {
            const cmdHint = item.properties.nodeKind === 'MINING' ? 'mine' : 'herb';
            player.session.sendLine(
              `{YThat resource node is embedded in the terrain—use \`${cmdHint}\` to harvest it!{x`,
            );
            return;
          }

          if (player.inventory.length >= maxItems) {
            player.session.sendLine(
              `{YYou cannot carry any more items (Limit: ${maxItems} — ride a mount or drop/store gear).{x`,
            );
            break;
          }
          room.items = room.items.filter((i) => i !== item);
          if (!addKeyToKeyring(player, item)) {
            player.inventory.push(item);
            player.session.sendLine(`You pick up ${item.shortDesc}.`);
          }
          pickedCount++;
        }

        if (pickedCount > 0) {
          room.broadcast(
            `${player.name} gathers up ${subFilter ? `${subFilter} items` : 'the items'} on the ground.`,
            player.characterId,
          );
        }
        return;
      }

      const item = matchItem(room.items, args);
      if (!item) {
        player.session.sendLine("You don't see that here.");
        return;
      }
      if (item.templateId === 0 && item.itemType === 'CONTAINER') {
        player.session.sendLine("It's far too heavy to carry a corpse around.");
        return;
      }

      room.items = room.items.filter((i) => i !== item);
      if (!addKeyToKeyring(player, item)) {
        player.inventory.push(item);
        player.session.sendLine(`You pick up ${item.shortDesc}.`);
      }
      room.broadcast(`${player.name} picks up ${item.shortDesc}.`, player.characterId);
    },
    ['take'],
    { category: 'Items' },
  );
  registry.register(
    'identify',
    (player, args) => {
      if (!args) {
        player.session.sendLine('Identify which item in your inventory?');
        return;
      }

      const item = matchItem(player.inventory, args);
      if (!item) {
        player.session.sendLine("You aren't carrying any item matching that name.");
        return;
      }

      const p = item.properties;
      const minLevel = typeof p.minLevel === 'number' ? p.minLevel : 1;
      const goldValue = typeof p.value === 'number' ? p.value : 0;

      player.session.sendLine(`\r\n{Y=== Item Identification ==={x`);
      player.session.sendLine(`  Name       : {W${item.shortDesc}{x`);
      player.session.sendLine(`  Keywords   : {D${item.keywords}{x`);
      player.session.sendLine(`  Type       : {C${item.itemType}{x`);
      player.session.sendLine(`  Wear Slot  : {C${item.wearSlot ?? 'NONE (Cannot Equip)'}{x`);
      player.session.sendLine(
        `  Min Level  : ${player.level >= minLevel ? `{G${minLevel}{x` : `{R${minLevel} (Requires Level ${minLevel}){x`}`,
      );
      player.session.sendLine(
        `  Value      : {Y${goldValue} gold{x (Shop sell offer: ~${Math.max(1, Math.floor(goldValue * 0.5))}g)`,
      );

      if (p.bound) {
        player.session.sendLine(`  Binding    : {M[Soulbound — Cannot Drop, Trade, or Auction]{x`);
      } else if (p.bindOnEquip) {
        player.session.sendLine(`  Binding    : {C[Binds on Equip]{x`);
      }

      // Weapon Damage Dice + Average Damage
      if (typeof p.damageDice === 'string') {
        const match = /^(\d+)d(\d+)([+-]\d+)?$/i.exec(p.damageDice.trim());
        let avgText = '';
        if (match) {
          const count = Number(match[1]);
          const sides = Number(match[2]);
          const bonus = Number(match[3] ?? 0);
          const avg = ((count * (sides + 1)) / 2 + bonus).toFixed(1);
          avgText = ` (Avg: ${avg} damage)`;
        }
        player.session.sendLine(`  Damage     : {R${p.damageDice}${avgText}{x`);
      }

      // Armor & Combat Modifiers
      const combatStats: string[] = [];
      if (typeof p.ac === 'number' && p.ac !== 0) combatStats.push(`AC ${p.ac > 0 ? '+' : ''}${p.ac}`);
      if (typeof p.hitroll === 'number' && p.hitroll !== 0)
        combatStats.push(`Hitroll ${p.hitroll > 0 ? '+' : ''}${p.hitroll}`);
      if (typeof p.damroll === 'number' && p.damroll !== 0)
        combatStats.push(`Damroll ${p.damroll > 0 ? '+' : ''}${p.damroll}`);
      if (combatStats.length > 0) {
        player.session.sendLine(`  Combat     : {G${combatStats.join(', ')}{x`);
      }

      // Primary Attribute & Vital Modifiers
      const attrStats: string[] = [];
      if (typeof p.str === 'number' && p.str !== 0) attrStats.push(`STR ${p.str > 0 ? '+' : ''}${p.str}`);
      if (typeof p.dex === 'number' && p.dex !== 0) attrStats.push(`DEX ${p.dex > 0 ? '+' : ''}${p.dex}`);
      if (typeof p.con === 'number' && p.con !== 0) attrStats.push(`CON ${p.con > 0 ? '+' : ''}${p.con}`);
      if (typeof p.int === 'number' && p.int !== 0) attrStats.push(`INT ${p.int > 0 ? '+' : ''}${p.int}`);
      if (typeof p.wis === 'number' && p.wis !== 0) attrStats.push(`WIS ${p.wis > 0 ? '+' : ''}${p.wis}`);
      if (typeof p.maxHp === 'number' && p.maxHp !== 0)
        attrStats.push(`MaxHP ${p.maxHp > 0 ? '+' : ''}${p.maxHp}`);
      if (typeof p.maxMana === 'number' && p.maxMana !== 0)
        attrStats.push(`MaxMana ${p.maxMana > 0 ? '+' : ''}${p.maxMana}`);
      if (attrStats.length > 0) {
        player.session.sendLine(`  Attributes : {G${attrStats.join(', ')}{x`);
      }

      // Consumable / Container / Key Special Properties
      if (typeof p.healHp === 'number' && p.healHp > 0) {
        player.session.sendLine(`  Consumable : {GRestores ${p.healHp} HP when quaffed{x`);
      }
      if (typeof p.healMana === 'number' && p.healMana > 0) {
        player.session.sendLine(`  Consumable : {CRestores ${p.healMana} Mana when quaffed{x`);
      }
      if (item.itemType === 'CONTAINER') {
        player.session.sendLine(
          `  Capacity   : Holds up to ${typeof p.capacity === 'number' ? p.capacity : 10} items`,
        );
      }
      if (item.itemType === 'KEY' && typeof p.keyId === 'number') {
        player.session.sendLine(`  Key Lock ID: #${p.keyId} (Automatically added to keyring when looted)`);
      }

      // Magical Wear Spells, Affects & Weapon Procs
      if (typeof p.wearSpell === 'string') {
        player.session.sendLine(`  Wear Spell : {MGrants '${p.wearSpell}' while equipped{x`);
      }
      if (Array.isArray(p.wearAffects) && p.wearAffects.length > 0) {
        player.session.sendLine(`  Wear Buffs : {M${p.wearAffects.join(', ')}{x`);
      }
      if (typeof p.procSpell === 'string') {
        player.session.sendLine(
          `  Weapon Proc: {R${p.procChance ?? 15}% chance on hit to cast '${p.procSpell}'{x`,
        );
      }

      // Equipment Set Breakdown
      if (item.setName) {
        const def = getEquipmentSetDef(item.setName);
        const wornCount = getEquippedSetCounts(player).get(item.setName.trim().toLowerCase())?.count ?? 0;
        player.session.sendLine(
          `  Equip Set  : ${def ? def.displayName : `{Y${item.setName}{x`} (${wornCount} piece(s) currently worn)`,
        );
        if (def) {
          for (const tier of def.tiers) {
            const active = wornCount >= tier.piecesRequired ? '{G[ACTIVE]{x' : '{D[LOCKED]{x';
            player.session.sendLine(`    (${tier.piecesRequired} pcs) ${active} ${formatTierSummary(tier)}`);
          }
        }
      }

      player.session.sendLine(`  Description: ${item.longDesc}`);
    },
    ['id', 'lore'],
    { category: 'Items' },
  );

  registry.register(
    'drop',
    (player, args, world) => {
      if (!args) {
        player.session.sendLine('Drop what?');
        return;
      }
      const room = world.rooms.get(player.roomId);
      if (!room) return;

      const trimmedDrop = args.trim().toLowerCase();
      if (trimmedDrop === 'all' || trimmedDrop.startsWith('all.')) {
        const subFilter = trimmedDrop.startsWith('all.') ? trimmedDrop.slice(4).trim() : '';
        const matching = subFilter
          ? player.inventory.filter((i) => matchItem([i], subFilter) !== undefined)
          : player.inventory;

        if (matching.length === 0) {
          player.session.sendLine(
            subFilter ? `You aren't carrying any '${subFilter}'.` : "You aren't carrying anything.",
          );
          return;
        }

        const droppable = matching.filter(
          (i) => !i.properties.bound && findGearsetsContainingItem(player, i).length === 0,
        );
        const skippedGearsetCount = matching.filter(
          (i) => !i.properties.bound && findGearsetsContainingItem(player, i).length > 0,
        ).length;

        if (droppable.length === 0) {
          player.session.sendLine(
            skippedGearsetCount > 0
              ? `{YSkipped ${skippedGearsetCount} item(s) saved in your gearsets. Drop them individually with 'drop <item> confirm'.{x`
              : subFilter
                ? `All '${subFilter}' items you carry are soulbound and cannot be dropped.`
                : 'You have no unbound items to drop.',
          );
          return;
        }

        for (const item of droppable) {
          player.inventory = player.inventory.filter((i) => i !== item);
          room.items.push(item);
          player.session.sendLine(`You drop ${item.shortDesc}.`);
        }
        if (skippedGearsetCount > 0) {
          player.session.sendLine(
            `{Y(Kept ${skippedGearsetCount} gearset-saved item(s) safely in your pack.){x`,
          );
        }
        room.broadcast(
          `${player.name} drops ${subFilter ? `their ${subFilter} items` : 'their unbound items'}.`,
          player.characterId,
        );
        return;
      }

      const hasConfirm = trimmedDrop.endsWith(' confirm');
      const itemQuery = hasConfirm ? args.trim().slice(0, -' confirm'.length).trim() : args.trim();
      const item = matchItem(player.inventory, itemQuery);
      if (!item) {
        player.session.sendLine("You aren't carrying that.");
        return;
      }
      if (item.properties.bound) {
        player.session.sendLine(`{R${item.shortDesc} is soulbound to you and cannot be dropped!{x`);
        return;
      }
      const gearsets = findGearsetsContainingItem(player, item);
      if (gearsets.length > 0 && !hasConfirm) {
        player.session.sendLine(
          `{YWarning: ${item.shortDesc} is saved in gearset(s) [${gearsets.join(', ')}]. Type 'drop ${itemQuery} confirm' to drop it.{x`,
        );
        return;
      }
      player.inventory = player.inventory.filter((i) => i !== item);
      room.items.push(item);
      player.session.sendLine(`You drop ${item.shortDesc}.`);
      room.broadcast(`${player.name} drops ${item.shortDesc}.`, player.characterId);
      ScriptRunner.trigger('ON_DROP', 'ROOM', room.id, {
        world,
        room,
        player,
        item,
      });
      ScriptRunner.trigger('ON_DROP', 'ITEM', item.templateId, {
        world,
        room,
        player,
        item,
      });
    },
    [],
    { category: 'Items' },
  );

  registry.register(
    'junk',
    (player, args) => {
      const trimmed = args.trim();
      if (!trimmed) {
        player.session.sendLine('Usage: `junk <item> confirm` (Admins: `junk soulbound` or `junk <item>`)');
        return;
      }

      const isAdmin = player.role === 'ADMIN';
      const lower = trimmed.toLowerCase();

      // Admin bulk cleanup: `junk soulbound` (or `junk all soulbound`)
      if (lower === 'soulbound' || lower === 'all soulbound') {
        if (!isAdmin) {
          player.session.sendLine('{ROnly Admins can bulk-junk all soulbound items at once.{x');
          return;
        }
        const boundItems = player.inventory.filter((i) => Boolean(i.properties.bound));
        if (boundItems.length === 0) {
          player.session.sendLine('You have no soulbound items in your inventory.');
          return;
        }
        player.inventory = player.inventory.filter((i) => !i.properties.bound);
        player.session.sendLine(
          `{Y[Admin Junk] Destroyed ${boundItems.length} soulbound item(s) from your inventory.{x`,
        );
        return;
      }

      const hasConfirm = lower.endsWith(' confirm');
      const itemQuery = hasConfirm ? trimmed.slice(0, -' confirm'.length).trim() : trimmed;
      const item = matchItem(player.inventory, itemQuery);
      if (!item) {
        player.session.sendLine("You aren't carrying that.");
        return;
      }

      const gearsets = findGearsetsContainingItem(player, item);
      if (!hasConfirm && (!isAdmin || gearsets.length > 0)) {
        const gearsetNote = gearsets.length > 0 ? ` AND is saved in gearset(s) [${gearsets.join(', ')}]` : '';
        player.session.sendLine(
          `{YWarning: Permanently destroying ${item.shortDesc} cannot be undone${gearsetNote}. Type 'junk ${itemQuery} confirm' to proceed.{x`,
        );
        return;
      }

      player.inventory = player.inventory.filter((i) => i !== item);
      player.session.sendLine(`{YYou permanently destroy ${item.shortDesc}.{x`);
    },
    ['destroy'],
    { category: 'Items' },
  );

  registry.register(
    'wear',
    (player, args, world) => {
      if (!args) {
        player.session.sendLine('Wear or wield what?');
        return;
      }

      const equipSingle = (item: LiveItem, onlyEmptySlot = false): boolean => {
        if (!item.wearSlot) return false;
        const targetSlot = resolveWearSlot(player.equipment, item.wearSlot, onlyEmptySlot);
        if (!targetSlot) return false;

        const existing = player.equipment[targetSlot];
        const tier = getPlayerTier(player);
        const rawMinLevel = typeof item.properties.minLevel === 'number' ? item.properties.minLevel : 1;
        const effectiveMinLevel = getEffectiveItemMinLevel(item, tier);
        if (!hasRequiredLevel(player, effectiveMinLevel)) {
          if (!onlyEmptySlot) {
            const tierNote = tier > 0 ? ` (Tier ${tier} reduced from Lvl ${rawMinLevel})` : '';
            player.session.sendLine(
              `{RYou must be at least Level ${effectiveMinLevel}${tierNote} to wield or wear ${item.shortDesc}.{x`,
            );
          }
          return false;
        }

        if (existing) {
          delete player.equipment[targetSlot];
          player.inventory.push(existing);
          ItemStats.removeWearEffects(player, existing);
        }

        if (item.properties.bindOnEquip && !item.properties.bound) {
          item.properties.bound = true;
          player.session.sendLine(`{M${item.shortDesc} binds itself to your soul!{x`);
        }
        player.inventory = player.inventory.filter((i) => i !== item);
        player.equipment[targetSlot] = item;
        ItemStats.applyWearEffects(player, item);
        WardrobeManager.unlockItemAppearance(player, item);

        const verb = targetSlot === 'WIELD' ? 'wield' : 'wear';
        player.session.sendLine(`You ${verb} ${item.shortDesc}.`);
        const curRoom = world.rooms.get(player.roomId);
        curRoom?.broadcast(`${player.name} ${verb}s ${item.shortDesc}.`, player.characterId);
        if (curRoom) {
          ScriptRunner.trigger('ON_EQUIP', 'ITEM', item.templateId, {
            world,
            room: curRoom,
            player,
            item,
          });
        }
        return true;
      };

      const playerTier = getPlayerTier(player);
      const scoreWearable = (it: LiveItem): number => {
        const p = it.properties;
        const minLvl = typeof p.minLevel === 'number' ? p.minLevel : 1;
        const floorScale = typeof p.spireFloorScale === 'number' ? p.spireFloorScale : 0;
        const ac = typeof p.ac === 'number' ? p.ac : 0;
        const hit = typeof p.hitroll === 'number' ? p.hitroll : 0;
        const dam = typeof p.damroll === 'number' ? p.damroll : 0;
        const hp = typeof p.maxHp === 'number' ? p.maxHp : 0;
        const mana = typeof p.maxMana === 'number' ? p.maxMana : 0;
        let avgDmg = 0;
        if (typeof p.damageDice === 'string') {
          const m = /^(\d+)d(\d+)(?:\+(\d+))?$/i.exec(p.damageDice.trim());
          if (m) {
            avgDmg = Number(m[1]) * ((Number(m[2]) + 1) / 2) + Number(m[3] ?? 0);
          }
        }
        let statSum = 0;
        for (const k of ['str', 'dex', 'con', 'int', 'wis']) {
          if (typeof p[k] === 'number') statSum += p[k] as number;
        }
        return (
          minLvl * 100 +
          floorScale * 25 +
          ac * 8 +
          avgDmg * 6 +
          (hit + dam) * 12 +
          statSum * 15 +
          Math.floor((hp + mana) / 20)
        );
      };

      const canEquipLevel = (it: LiveItem): boolean =>
        hasRequiredLevel(player, getEffectiveItemMinLevel(it, playerTier));

      if (args.trim().toLowerCase() === 'all') {
        const wearables = player.inventory
          .filter((i) => Boolean(i.wearSlot))
          .sort((a, b) => scoreWearable(b) - scoreWearable(a));
        if (wearables.length === 0) {
          player.session.sendLine('You have nothing wearable in your inventory.');
          return;
        }
        let equippedAny = false;
        for (const item of wearables) {
          if (equipSingle(item, true)) equippedAny = true;
        }
        if (!equippedAny) {
          player.session.sendLine('You have no empty equipment slots for the items in your pack.');
        }
        return;
      }

      const cleanQuery = args.trim().toLowerCase();
      const allMatches = player.inventory.filter((it) => {
        const cleanShort = it.shortDesc
          .replace(/\{[a-zA-Z]/g, '')
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ');
        const searchable = `${it.keywords.toLowerCase()} ${cleanShort}`;
        return searchable.split(/\s+/).some((k) => k.startsWith(cleanQuery));
      });

      if (allMatches.length === 0) {
        player.session.sendLine("You aren't carrying that.");
        return;
      }

      const wearableMatches = allMatches.filter((i) => Boolean(i.wearSlot));
      if (wearableMatches.length === 0) {
        player.session.sendLine("You can't wear or wield that.");
        return;
      }

      const eligibleMatches = wearableMatches.filter(canEquipLevel);
      const pool = eligibleMatches.length > 0 ? eligibleMatches : wearableMatches;
      pool.sort((a, b) => scoreWearable(b) - scoreWearable(a));

      equipSingle(pool[0]);
    },
    ['wield'],
    { category: 'Items' },
  );

  registry.register('remove', (player, args, world) => {
    if (!args) {
      player.session.sendLine('Remove what?');
      return;
    }
    const equippedItems = Object.entries(player.equipment);
    const kw = args.trim().toLowerCase();

    if (kw === 'all') {
      if (equippedItems.length === 0) {
        player.session.sendLine('You are not wearing or wielding anything.');
        return;
      }
      for (const [slot, item] of equippedItems) {
        delete player.equipment[slot];
        player.inventory.push(item);
        ItemStats.removeWearEffects(player, item);
        player.session.sendLine(`You stop using ${item.shortDesc}.`);
      }
      world.rooms
        .get(player.roomId)
        ?.broadcast(`${player.name} removes all of their equipment.`, player.characterId);
      return;
    }

    const match = equippedItems.find(([slot, item]) => {
      if (slot.toLowerCase() === kw) return true;
      const cleanShort = item.shortDesc
        .replace(/\{[a-zA-Z]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ');
      const searchable = `${item.keywords.toLowerCase()} ${cleanShort}`;
      return searchable.split(/\s+/).some((k) => k.startsWith(kw));
    });

    if (!match) {
      player.session.sendLine("You aren't wearing or wielding that.");
      return;
    }

    const [slot, item] = match;
    delete player.equipment[slot];
    player.inventory.push(item);
    ItemStats.removeWearEffects(player, item);
    player.session.sendLine(`You stop using ${item.shortDesc}.`);
    const curRoom = world.rooms.get(player.roomId);
    curRoom?.broadcast(`${player.name} stops using ${item.shortDesc}.`, player.characterId);
    if (curRoom) {
      ScriptRunner.trigger('ON_REMOVE', 'ITEM', item.templateId, {
        world,
        room: curRoom,
        player,
        item,
      });
    }
  });
  registry.register(
    'give',
    (player, args, world) => {
      const parts = args.trim().split(/\s+/).filter(Boolean);
      if (parts.length < 2) {
        player.session.sendLine('Usage: `give <item> <player>` or `give <amount> gold <player>`');
        return;
      }

      const room = world.rooms.get(player.roomId);
      if (!room) return;

      // 1. Check gold transfer: `give <amount> gold <player>` or `give <amount> coins <player>`
      if (parts.length >= 3 && (parts[1].toLowerCase() === 'gold' || parts[1].toLowerCase() === 'coins')) {
        const amount = Number.parseInt(parts[0], 10);
        if (Number.isNaN(amount) || amount <= 0) {
          player.session.sendLine('Specify a positive amount of gold to give.');
          return;
        }
        if (player.gold < amount) {
          player.session.sendLine(`{RYou only have ${player.gold} gold on hand.{x`);
          return;
        }

        const targetKw = parts[2].toLowerCase();
        const recipient = Array.from(room.players.values()).find((p) =>
          p.name.toLowerCase().startsWith(targetKw),
        );
        if (recipient) {
          if (recipient.characterId === player.characterId) {
            player.session.sendLine('You already hold your own gold.');
            return;
          }

          player.gold -= amount;
          recipient.gold += amount;

          player.session.sendLine(`{YYou give ${amount} gold to ${recipient.name}.{x`);
          recipient.session.sendLine(`{Y${player.name} gives you ${amount} gold.{x`);
          room.broadcast(`${player.name} gives some gold to ${recipient.name}.`, player.characterId);
          return;
        }

        const targetMob = Array.from(room.mobs.values()).find((m) =>
          m.keywords
            .toLowerCase()
            .split(/\s+/)
            .some((k) => k.startsWith(targetKw)),
        );
        if (!targetMob) {
          player.session.sendLine("They aren't here.");
          return;
        }

        player.gold -= amount;
        player.session.sendLine(`{YYou give ${amount} gold to ${targetMob.shortDesc}.{x`);
        room.broadcast(`${player.name} gives some gold to ${targetMob.shortDesc}.`, player.characterId);
        ScriptRunner.trigger('ON_GIVE', 'MOB', targetMob.templateId, {
          world,
          room,
          player,
          mob: targetMob,
          givenGold: amount,
        });
        return;
      }

      // 2. Item transfer: `give <itemKeyword> <player|mob> [confirm]`
      const hasConfirm = parts[parts.length - 1].toLowerCase() === 'confirm';
      const activeParts = hasConfirm ? parts.slice(0, -1) : parts;
      if (activeParts.length < 2) {
        player.session.sendLine('Usage: give <item> <player> [confirm]');
        return;
      }
      const targetKw = activeParts[activeParts.length - 1].toLowerCase();
      const itemKw = activeParts.slice(0, -1).join(' ');

      const item = matchItem(player.inventory, itemKw);
      if (!item) {
        player.session.sendLine("You aren't carrying any item matching that name.");
        return;
      }
      if (item.properties.bound) {
        player.session.sendLine(`{R${item.shortDesc} is soulbound to you and cannot be given away!{x`);
        return;
      }
      const gearsets = findGearsetsContainingItem(player, item);
      if (gearsets.length > 0 && !hasConfirm) {
        player.session.sendLine(
          `{YWarning: ${item.shortDesc} is saved in gearset(s) [${gearsets.join(', ')}]. Type 'give ${itemKw} ${targetKw} confirm' to give it away.{x`,
        );
        return;
      }

      const recipient = Array.from(room.players.values()).find((p) =>
        p.name.toLowerCase().startsWith(targetKw),
      );
      if (recipient) {
        if (recipient.characterId === player.characterId) {
          player.session.sendLine('You already have that item.');
          return;
        }

        player.inventory = player.inventory.filter((i) => i !== item);
        recipient.inventory.push(item);

        player.session.sendLine(`{GYou give ${item.shortDesc} to ${recipient.name}.{x`);
        recipient.session.sendLine(`{G${player.name} gives you ${item.shortDesc}.{x`);
        room.broadcast(`${player.name} gives ${item.shortDesc} to ${recipient.name}.`, player.characterId);
        return;
      }

      const targetMob = Array.from(room.mobs.values()).find((m) =>
        m.keywords
          .toLowerCase()
          .split(/\s+/)
          .some((k) => k.startsWith(targetKw)),
      );
      if (!targetMob) {
        player.session.sendLine("They aren't here.");
        return;
      }

      player.inventory = player.inventory.filter((i) => i !== item);
      player.session.sendLine(`{GYou give ${item.shortDesc} to ${targetMob.shortDesc}.{x`);
      room.broadcast(`${player.name} gives ${item.shortDesc} to ${targetMob.shortDesc}.`, player.characterId);
      ScriptRunner.trigger('ON_GIVE', 'MOB', targetMob.templateId, {
        world,
        room,
        player,
        mob: targetMob,
        item,
      });
    },
    [],
    { category: 'Items' },
  );
}
