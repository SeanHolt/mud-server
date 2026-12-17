import { ScriptRunner } from '../engine/ScriptRunner.js';
import type { LiveMob, LivePlayer } from '../world/Entities.js';
import { FACTIONS, FactionManager } from '../world/FactionManager.js';
import { ItemStats } from '../world/ItemStats.js';
import { createLiveItemFromPrototype } from '../world/PlayerUtils.js';
import type { ItemTemplate, World } from '../world/World.js';
import type { CommandRegistry } from './CommandRegistry.js';

function findShopkeeper(player: LivePlayer, world: World): LiveMob | undefined {
  const room = world.rooms.get(player.roomId);
  if (!room) return undefined;
  return Array.from(room.mobs.values()).find((m) => m.aiFlags.includes('SHOPKEEPER'));
}

function getShopStock(shopkeeper: LiveMob, world: World): ItemTemplate[] {
  const stock: ItemTemplate[] = [];
  for (const flag of shopkeeper.aiFlags) {
    if (flag.startsWith('SHOP_')) {
      const id = Number.parseInt(flag.slice(5), 10);
      const proto = world.itemPrototypes.get(id);
      if (proto) stock.push(proto);
    }
  }
  return stock;
}

function getItemValue(props: Record<string, unknown>): number {
  return typeof props.value === 'number' ? props.value : 10;
}
function checkVendorStanding(
  player: LivePlayer,
  keeper: LiveMob,
  world: World,
): { allowed: boolean; multiplier: number; factionLabel?: string } {
  const faction = FactionManager.getMobFaction(keeper, world);
  if (!faction) return { allowed: true, multiplier: 1.0 };
  const tier = FactionManager.getPlayerTierForFaction(player, faction);
  const fName = FACTIONS[faction].name;
  if (!tier.canTrade) {
    player.session.sendLine(
      `{R${keeper.shortDesc} glares at you: 'We do not deal with ${tier.name} enemies of ${fName}!' ({x`,
    );
    return { allowed: false, multiplier: tier.priceMultiplier };
  }
  return { allowed: true, multiplier: tier.priceMultiplier, factionLabel: `${fName} — ${tier.name}` };
}

export function registerShopCommands(registry: CommandRegistry): void {
  registry.register('list', (player, _args, world) => {
    const keeper = findShopkeeper(player, world);
    if (!keeper) {
      player.session.sendLine('There is no shopkeeper here.');
      return;
    }
    const standing = checkVendorStanding(player, keeper, world);
    if (!standing.allowed) return;

    const stock = getShopStock(keeper, world);
    const repNote = standing.factionLabel
      ? ` {D(${standing.factionLabel}: ${Math.round(standing.multiplier * 100)}% price){x`
      : '';
    player.session.sendLine(`\r\n{Y=== ${keeper.shortDesc}'s Wares ==={x${repNote}`);
    if (stock.length === 0) {
      player.session.sendLine('  Nothing for sale right now.');
      return;
    }

    stock.forEach((item, idx) => {
      const price = Math.max(1, Math.round(getItemValue(item.properties) * standing.multiplier));
      player.session.sendLine(`  [{G${idx + 1}{x] ${item.shortDesc.padEnd(32)} - {Y${price} gold{x`);
    });
  });

  registry.register('buy', (player, args, world) => {
    const keeper = findShopkeeper(player, world);
    if (!keeper) return player.session.sendLine('There is no shopkeeper here.');
    const standing = checkVendorStanding(player, keeper, world);
    if (!standing.allowed) return;
    if (!args) return player.session.sendLine('Buy what?');

    const stock = getShopStock(keeper, world);
    const num = Number.parseInt(args, 10);
    const proto = !Number.isNaN(num)
      ? stock[num - 1]
      : stock.find((i) => i.keywords.toLowerCase().includes(args.toLowerCase()));

    if (!proto) return player.session.sendLine(`${keeper.shortDesc} doesn't sell that.`);

    const price = Math.max(1, Math.round(getItemValue(proto.properties) * standing.multiplier));
    if (player.gold < price) {
      player.session.sendLine(`{RYou need ${price} gold, but only have ${player.gold}.{x`);
      return;
    }

    player.gold -= price;
    player.inventory.push(createLiveItemFromPrototype(proto));

    player.session.sendLine(`{GYou buy ${proto.shortDesc} for ${price} gold.{x`);
  });

  registry.register('sell', (player, args, world) => {
    const keeper = findShopkeeper(player, world);
    if (!keeper) return player.session.sendLine('There is no shopkeeper here.');
    const standing = checkVendorStanding(player, keeper, world);
    if (!standing.allowed) return;
    if (!args) return player.session.sendLine('Sell what?');

    const kw = args.toLowerCase();
    const item = player.inventory.find((i) =>
      i.keywords
        .toLowerCase()
        .split(/\s+/)
        .some((k) => k.startsWith(kw)),
    );
    if (!item) return player.session.sendLine("You aren't carrying that.");
    if (item.properties.bound) {
      player.session.sendLine(`{R${item.shortDesc} is soulbound to you and cannot be sold.{x`);
      return;
    }

    const offer = Math.max(1, Math.floor(getItemValue(item.properties) * 0.5));
    player.inventory = player.inventory.filter((i) => i !== item);
    player.gold += offer;

    player.session.sendLine(`{YYou sell ${item.shortDesc} to ${keeper.shortDesc} for ${offer} gold.{x`);
  });

  registry.register(
    'quaff',
    async (player, args, world) => {
      if (!args) return player.session.sendLine('Drink or quaff what?');

      const kw = args.toLowerCase();
      const item = player.inventory.find((i) =>
        i.keywords
          .toLowerCase()
          .split(/\s+/)
          .some((k) => k.startsWith(kw)),
      );
      if (!item) return player.session.sendLine("You aren't carrying that.");

      const hasUseScript = world.activeScripts.some(
        (s) =>
          s.isActive &&
          s.trigger === 'ON_USE' &&
          s.targetType === 'ITEM' &&
          s.targetTemplateId === item.templateId,
      );

      if (item.itemType !== 'CONSUMABLE' && !hasUseScript) {
        player.session.sendLine("You can't drink or use that!");
        return;
      }

      if (item.itemType === 'CONSUMABLE') {
        player.inventory = player.inventory.filter((i) => i !== item);
      }

      const healHp = typeof item.properties.healHp === 'number' ? item.properties.healHp : 0;
      const healMana = typeof item.properties.healMana === 'number' ? item.properties.healMana : 0;

      if (healHp > 0) player.hp = Math.min(ItemStats.getEffectiveMaxHp(player), player.hp + healHp);
      if (healMana > 0) player.mana = Math.min(ItemStats.getEffectiveMaxMana(player), player.mana + healMana);

      const room = world.rooms.get(player.roomId);
      player.session.sendLine(`{GYou use ${item.shortDesc}.{x`);
      room?.broadcast(`${player.name} uses ${item.shortDesc}.`, player.characterId);

      if (room) {
        await ScriptRunner.trigger('ON_USE', 'ITEM', item.templateId, {
          world,
          room,
          player,
          item,
        });
      }
    },
    ['drink', 'use'],
  );
  registry.register(
    'value',
    (player, args, world) => {
      const keeper = findShopkeeper(player, world);
      if (!keeper) return player.session.sendLine('There is no shopkeeper here.');
      if (!args) return player.session.sendLine('Appraise what?');

      const kw = args.toLowerCase();
      const item = player.inventory.find((i) =>
        i.keywords
          .toLowerCase()
          .split(/\s+/)
          .some((k) => k.startsWith(kw)),
      );
      if (!item) return player.session.sendLine("You aren't carrying that.");

      const offer = Math.max(1, Math.floor(getItemValue(item.properties) * 0.5));
      player.session.sendLine(
        `{C${keeper.shortDesc} inspects ${item.shortDesc} and says, 'I'll give you ${offer} gold for it.'{x`,
      );
    },
    ['appraise'],
    { category: 'Shops' },
  );
}
