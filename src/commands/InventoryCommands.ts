import { CommandRegistry } from "./CommandRegistry.js";
import { LiveItem, LivePlayer } from "../world/Entities.js";
import { World } from "../world/World.js";
import { takeFromContainer } from "./ContainerCommands.js";
import { ItemStats } from "../world/ItemStats.js";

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

  registry.register(
    "get",
    (player, args, world) => {
      if (!args) {
        player.session.sendLine("Get what?");
        return;
      }
      const parts = args.trim().split(/\s+/);
      if (parts.length >= 2) {
        takeFromContainer(player, parts[0], parts[1], world);
        return;
      }
      const room = world.rooms.get(player.roomId);
      if (!room) return;

      const item = matchItem(room.items, args);
      if (!item) {
        player.session.sendLine("You don't see that here.");
        return;
      }

      room.items = room.items.filter((i) => i !== item);
      player.inventory.push(item);
      player.session.sendLine(`You pick up ${item.shortDesc}.`);
      room.broadcast(
        `${player.name} picks up ${item.shortDesc}.`,
        player.characterId,
      );
    },
    ["take"],
  );

  registry.register("drop", (player, args, world) => {
    if (!args) {
      player.session.sendLine("Drop what?");
      return;
    }
    const room = world.rooms.get(player.roomId);
    if (!room) return;

    const item = matchItem(player.inventory, args);
    if (!item) {
      player.session.sendLine("You aren't carrying that.");
      return;
    }

    player.inventory = player.inventory.filter((i) => i !== item);
    room.items.push(item);
    player.session.sendLine(`You drop ${item.shortDesc}.`);
    room.broadcast(
      `${player.name} drops ${item.shortDesc}.`,
      player.characterId,
    );
  });

  registry.register(
    "wear",
    (player, args, world) => {
      if (!args) {
        player.session.sendLine("Wear or wield what?");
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

      let targetSlot = item.wearSlot;
      if (targetSlot === "FINGER") {
        targetSlot = !player.equipment["FINGER_L"]
          ? "FINGER_L"
          : !player.equipment["FINGER_R"]
            ? "FINGER_R"
            : "FINGER_L";
      } else if (targetSlot === "WRIST") {
        targetSlot = !player.equipment["WRIST_L"]
          ? "WRIST_L"
          : !player.equipment["WRIST_R"]
            ? "WRIST_R"
            : "WRIST_L";
      }

      const existing = player.equipment[targetSlot];
      if (existing) {
        delete player.equipment[targetSlot];
        player.inventory.push(existing);
        ItemStats.removeWearEffects(player, existing);
      }

      player.inventory = player.inventory.filter((i) => i !== item);
      player.equipment[targetSlot] = item;
      ItemStats.applyWearEffects(player, item);

      const verb = item.wearSlot === "WIELD" ? "wield" : "wear";
      player.session.sendLine(`You ${verb} ${item.shortDesc}.`);
      world.rooms
        .get(player.roomId)
        ?.broadcast(
          `${player.name} ${verb}s ${item.shortDesc}.`,
          player.characterId,
        );
    },
    ["wield"],
  );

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
