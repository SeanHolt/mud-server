import { CommandRegistry } from "./CommandRegistry.js";
import { LiveItem, LivePlayer } from "../world/Entities.js";
import { World } from "../world/World.js";
import { formatTierSummary, getEquipmentSetDef, getEquippedSetCounts } from "../world/EquipmentSets.js";
import { addKeyToKeyring } from "./KeyringCommands.js";
import { groupItemsForDisplay } from "../world/ItemStacker.js";

function matchKeyword(
  items: LiveItem[],
  keyword: string,
): LiveItem | undefined {
  const kw = keyword.toLowerCase();
  return items.find((i) =>
    i.keywords
      .toLowerCase()
      .split(/\s+/)
      .some((k) => k.startsWith(kw)),
  );
}

function findContainer(
  player: LivePlayer,
  keyword: string,
  world: World,
): LiveItem | undefined {
  const room = world.rooms.get(player.roomId);
  const candidates: LiveItem[] = [
    ...player.inventory,
    ...Object.values(player.equipment),
    ...(room ? room.items : []),
  ];
  return matchKeyword(candidates, keyword);
}

export function registerContainerCommands(registry: CommandRegistry): void {
  registry.register(
    "examine",
    (player, args, world) => {
      if (!args) {
        player.session.sendLine("Examine what?");
        return;
      }

      const target = findContainer(player, args, world);
      if (!target) {
        player.session.sendLine("You don't see that here.");
        return;
      }

      player.session.sendLine(`\r\n{Y${target.shortDesc}{x`);
      player.session.sendLine(`  ${target.longDesc}`);
      player.session.sendLine(
        `  Type: {C${target.itemType}{x | Slot: {C${target.wearSlot ?? "NONE"}{x`,
      );
      if (typeof target.properties.minLevel === 'number' && target.properties.minLevel > 1) {
        player.session.sendLine(`  Required Level: {Y${target.properties.minLevel}{x`);
      }
      if (target.properties.bound) {
        player.session.sendLine(`  Status: {M[Soulbound]{x`);
      } else if (target.properties.bindOnEquip) {
        player.session.sendLine(`  Status: {C[Binds on Equip]{x`);
      }
      if (target.setName) {
        const def = getEquipmentSetDef(target.setName);
        const wornCount = getEquippedSetCounts(player).get(target.setName.trim().toLowerCase())?.count ?? 0;
        player.session.sendLine(`  Equipment Set: ${def ? def.displayName : `{Y${target.setName}{x`} (${wornCount} equipped)`);
        if (def) {
          for (const tier of def.tiers) {
            const active = wornCount >= tier.piecesRequired ? '{G[ACTIVE]{x' : '{D[LOCKED]{x';
            player.session.sendLine(`    (${tier.piecesRequired} pcs) ${active} ${formatTierSummary(tier)}`);
          }
        }
      }
      const p = target.properties;
      const statParts: string[] = [];
      if (typeof p.damageDice === "string")
        statParts.push(`Damage: ${p.damageDice}`);
      if (typeof p.ac === "number") statParts.push(`AC: +${p.ac}`);
      if (typeof p.hitroll === "number")
        statParts.push(`Hitroll: +${p.hitroll}`);
      if (typeof p.damroll === "number")
        statParts.push(`Damroll: +${p.damroll}`);
      if (typeof p.str === "number") statParts.push(`STR: +${p.str}`);
      if (typeof p.dex === "number") statParts.push(`DEX: +${p.dex}`);
      if (typeof p.con === "number") statParts.push(`CON: +${p.con}`);
      if (typeof p.int === "number") statParts.push(`INT: +${p.int}`);
      if (typeof p.wis === "number") statParts.push(`WIS: +${p.wis}`);
      if (typeof p.maxHp === "number") statParts.push(`MaxHP: +${p.maxHp}`);
      if (typeof p.maxMana === "number")
        statParts.push(`MaxMana: +${p.maxMana}`);
      if (statParts.length > 0) {
        player.session.sendLine(`  Stats: {G${statParts.join(", ")}{x`);
      }


      if (typeof p.wearSpell === "string") {
        player.session.sendLine(`  Wear Spell: {M${p.wearSpell}{x`);
      }
      if (Array.isArray(p.wearAffects) && p.wearAffects.length > 0) {
        player.session.sendLine(
          `  Wear Affects: {M${p.wearAffects.join(", ")}{x`,
        );
      }
      if (typeof p.procSpell === "string") {
        player.session.sendLine(
          `  Weapon Proc: {R${p.procSpell} (${p.procChance ?? 15}% chance){x`,
        );
      }

      if (target.itemType === "CONTAINER") {
        player.session.sendLine("{CContents:{x");
        const hasGold = (target.gold ?? 0) > 0;
        const items = target.contents ?? [];

        if (!hasGold && items.length === 0) {
          player.session.sendLine("  Nothing.");
          return;
        }
        if (hasGold) {
          player.session.sendLine(`  {Y${target.gold} gold coins{x`);
        }
        const stacked = groupItemsForDisplay(items);
        for (const entry of stacked) {
          const boundTag = entry.representative.properties.bound ? ' {C(Soulbound){x' : '';
          player.session.sendLine(`  ${entry.displayText}${boundTag}`);
        }
      }
    },
    ["exam", "exa", "lookin"],
  );

  registry.register("put", (player, args, world) => {
    const parts = args.trim().split(/\s+/);
    if (parts.length < 2) {
      player.session.sendLine(
        "Put what in what? (Usage: put <item> <container>)",
      );
      return;
    }

    const [itemKw, containerKw] = parts;
    const item = matchKeyword(player.inventory, itemKw);
    if (!item) {
      player.session.sendLine("You aren't carrying that.");
      return;
    }
    if (item.properties.bound) {
      player.session.sendLine(`{R${item.shortDesc} is soulbound and cannot be placed inside containers.{x`);
      return;
    }

    const container = findContainer(player, containerKw, world);
    if (!container || container.itemType !== "CONTAINER") {
      player.session.sendLine("You don't see a container like that.");
      return;
    }
    if (container === item) {
      player.session.sendLine("You can't put an item inside itself.");
      return;
    }
    if (!container.contents) container.contents = [];
    const maxCap =
      typeof container.properties.capacity === "number"
        ? container.properties.capacity
        : 10;
    if (container.contents.length >= maxCap) {
      player.session.sendLine(
        `${container.shortDesc} is full (max ${maxCap} items).`,
      );
      return;
    }
    player.inventory = player.inventory.filter((i) => i !== item);
    if (!container.contents) container.contents = [];
    container.contents.push(item);

    player.session.sendLine(
      `You put ${item.shortDesc} into ${container.shortDesc}.`,
    );
  });

  registry.register("loot", (player, args, world) => {
    const parts = args.trim().split(/\s+/);
    if (parts.length < 2) {
      player.session.sendLine("Usage: loot <item|all> <container>");
      return;
    }
    takeFromContainer(player, parts[0], parts[1], world);
  });
}

export function takeFromContainer(
  player: LivePlayer,
  itemKw: string,
  containerKw: string,
  world: World,
): void {
  const container = findContainer(player, containerKw, world);
  if (!container || container.itemType !== "CONTAINER") {
    player.session.sendLine("You don't see that container here.");
    return;
  }

  if (!container.contents) container.contents = [];

  if (itemKw.toLowerCase() === "all") {
    let tookAnything = false;

    if ((container.gold ?? 0) > 0) {
      const coins = container.gold!;
      player.gold += coins;
      container.gold = 0;
      player.session.sendLine(
        `{YYou take ${coins} gold coins from ${container.shortDesc}.{x`,
      );
      tookAnything = true;
    }

    while (container.contents.length > 0) {
      const next = container.contents.shift()!;
      if (!addKeyToKeyring(player, next)) {
        player.inventory.push(next);
        player.session.sendLine(`You take ${next.shortDesc} from ${container.shortDesc}.`);
      }
      tookAnything = true;
    }

    if (!tookAnything) {
      player.session.sendLine(`${container.shortDesc} is empty.`);
    }
    return;
  }

  if (itemKw.toLowerCase() === "gold" && (container.gold ?? 0) > 0) {
    const coins = container.gold!;
    player.gold += coins;
    container.gold = 0;
    player.session.sendLine(
      `{YYou take ${coins} gold coins from ${container.shortDesc}.{x`,
    );
    return;
  }

  const found = matchKeyword(container.contents, itemKw);
  if (!found) {
    player.session.sendLine(
      `You don't see that inside ${container.shortDesc}.`,
    );
    return;
  }

  container.contents = container.contents.filter((i) => i !== found);
  if (!addKeyToKeyring(player, found)) {
    player.inventory.push(found);
    player.session.sendLine(`You take ${found.shortDesc} from ${container.shortDesc}.`);
  }
}
