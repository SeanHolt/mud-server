import { CommandRegistry } from "./CommandRegistry.js";
import { LiveItem } from "../world/Entities.js";
import { takeFromContainer } from "./ContainerCommands.js";
import { ItemStats } from "../world/ItemStats.js";
import { addKeyToKeyring } from './KeyringCommands.js';

function matchItem(items: LiveItem[], keyword: string): LiveItem | undefined {
  const kw = keyword.toLowerCase();
  return items.find((item) =>
    item.keywords
      .toLowerCase()
      .split(/\s+/)
      .some((k) => k.startsWith(kw)),
  );
}

export function registerInventoryCommands(registry: CommandRegistry): void {
  registry.register(
    "inventory",
    (player) => {
      player.session.sendLine("\r\n{Y=== You are carrying ==={x");
      if (player.inventory.length === 0) {
        player.session.sendLine("  Nothing.");
        return;
      }
      for (const item of player.inventory) {
        player.session.sendLine(`  ${item.shortDesc}`);
      }
    },
    ["inv", "i"],
  );

  registry.register(
    "equipment",
    (player) => {
      player.session.sendLine("\r\n{Y=== You are using ==={x");
      const entries = Object.entries(player.equipment);
      if (entries.length === 0) {
        player.session.sendLine("  Nothing equipped.");
        return;
      }
      for (const [slot, item] of entries) {
        player.session.sendLine(`  <{C${slot.padEnd(8)}{x> ${item.shortDesc}`);
      }
    },
    ["eq"],
  );

  registry.register('get', (player, args, world) => {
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

    if (args.trim().toLowerCase() === 'all') {
      const takeable = room.items.filter((i) => i.templateId !== 0); // skip corpses
      if (takeable.length === 0) {
        player.session.sendLine('There is nothing here you can pick up.');
        return;
      }
      for (const item of takeable) {
        room.items = room.items.filter((i) => i !== item);
        if (!addKeyToKeyring(player, item)) {
          player.inventory.push(item);
          player.session.sendLine(`You pick up ${item.shortDesc}.`);
        }
      }
      room.broadcast(`${player.name} gathers up the items on the ground.`, player.characterId);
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
  }, ['take'], { category: 'Items' });

  registry.register('drop', (player, args, world) => {
    if (!args) {
      player.session.sendLine('Drop what?');
      return;
    }
    const room = world.rooms.get(player.roomId);
    if (!room) return;

    if (args.trim().toLowerCase() === 'all') {
      const droppable = player.inventory.filter((i) => !i.properties.bound);
      if (droppable.length === 0) {
        player.session.sendLine('You have no unbound items to drop.');
        return;
      }
      for (const item of droppable) {
        player.inventory = player.inventory.filter((i) => i !== item);
        room.items.push(item);
        player.session.sendLine(`You drop ${item.shortDesc}.`);
      }
      room.broadcast(`${player.name} drops their unbound items.`, player.characterId);
      return;
    }

    const item = matchItem(player.inventory, args);
    if (!item) {
      player.session.sendLine("You aren't carrying that.");
      return;
    }
    if (item.properties.bound) {
      player.session.sendLine(`{R${item.shortDesc} is soulbound to you and cannot be dropped!{x`);
      return;
    }
    player.inventory = player.inventory.filter((i) => i !== item);
    room.items.push(item);
    player.session.sendLine(`You drop ${item.shortDesc}.`);
    room.broadcast(`${player.name} drops ${item.shortDesc}.`, player.characterId);
  }, [], { category: 'Items' });

  registry.register('wear', (player, args, world) => {
    if (!args) {
      player.session.sendLine('Wear or wield what?');
      return;
    }

    const equipSingle = (item: LiveItem) => {
      if (!item.wearSlot) return;
      let targetSlot = item.wearSlot;
      if (targetSlot === 'FINGER') {
        targetSlot = !player.equipment['FINGER_L'] ? 'FINGER_L' : (!player.equipment['FINGER_R'] ? 'FINGER_R' : 'FINGER_L');
      } else if (targetSlot === 'WRIST') {
        targetSlot = !player.equipment['WRIST_L'] ? 'WRIST_L' : (!player.equipment['WRIST_R'] ? 'WRIST_R' : 'WRIST_L');
      }

      const existing = player.equipment[targetSlot];
      if (existing) {
        delete player.equipment[targetSlot];
        player.inventory.push(existing);
        ItemStats.removeWearEffects(player, existing);
      }
      const minLevel = typeof item.properties.minLevel === 'number' ? item.properties.minLevel : 1;
      if (player.level < minLevel && player.role === 'PLAYER') {
        player.session.sendLine(`{RYou must be at least Level ${minLevel} to wield or wear ${item.shortDesc}.{x`);
        return;
      }

      if (item.properties.bindOnEquip && !item.properties.bound) {
        item.properties.bound = true;
        player.session.sendLine(`{M${item.shortDesc} binds itself to your soul!{x`);
      }
      player.inventory = player.inventory.filter((i) => i !== item);
      player.equipment[targetSlot] = item;
      ItemStats.applyWearEffects(player, item);

      const verb = targetSlot === 'WIELD' ? 'wield' : 'wear';
      player.session.sendLine(`You ${verb} ${item.shortDesc}.`);
      world.rooms.get(player.roomId)?.broadcast(`${player.name} ${verb}s ${item.shortDesc}.`, player.characterId);
    };

    if (args.trim().toLowerCase() === 'all') {
      const wearables = player.inventory.filter((i) => Boolean(i.wearSlot));
      if (wearables.length === 0) {
        player.session.sendLine('You have nothing wearable in your inventory.');
        return;
      }
      for (const item of wearables) equipSingle(item);
      return;
    }

    const item = matchItem(player.inventory, args);
    if (!item) {
      player.session.sendLine("You aren't carrying that.");
      return;
    }
    if (!item.wearSlot) {
      player.session.sendLine("You can't wear or wield that.");
      return;
    }
    equipSingle(item);
  }, ['wield'], { category: 'Items' });

  registry.register("remove", (player, args, world) => {
    if (!args) {
      player.session.sendLine("Remove what?");
      return;
    }
    const equippedItems = Object.entries(player.equipment);
    const kw = args.toLowerCase();
    const match = equippedItems.find(([, item]) =>
      item.keywords
        .toLowerCase()
        .split(/\s+/)
        .some((k) => k.startsWith(kw)),
    );

    if (!match) {
      player.session.sendLine("You aren't wearing or wielding that.");
      return;
    }

    const [slot, item] = match;
    delete player.equipment[slot];
    player.inventory.push(item);
    ItemStats.removeWearEffects(player, item);
    player.session.sendLine(`You stop using ${item.shortDesc}.`);
    world.rooms
      .get(player.roomId)
      ?.broadcast(
        `${player.name} stops using ${item.shortDesc}.`,
        player.characterId,
      );
  });
}
