import { PlayerPersistence } from '../db/PlayerPersistence.js';
import type { LiveItem, LivePlayer } from '../world/Entities.js';
import {
  attemptItemEnchant,
  createGemItemFromDef,
  GEM_CATALOG,
  getItemMinLevel,
  getItemSockets,
  getMaxEnchantsForItem,
  getMaxSocketsForItem,
  getSafeEnchantsForItem,
  type SocketedGemEntry,
} from '../world/GemAndEnchantSystem.js';
import {
  findInventoryItem,
  findInventoryItemWithIndex,
  findRoomPlayer,
  isAtServiceHub,
} from '../world/PlayerUtils.js';
import {
  awardProfessionExp,
  GUILD_INFO,
  GUILD_RECIPES,
  type GuildRecipeDef,
  getProfessionExpForNextLevel,
  isRecipeKnownByPlayer,
  MATERIALS,
  type ProfessionKey,
} from '../world/ProfessionCatalog.js';
import type { World } from '../world/World.js';
import type { CommandRegistry } from './CommandRegistry.js';

const MAX_ENHANCEMENTS_PER_ITEM = 3;

function isAtGuildHall(player: LivePlayer, world: World, requiredStation?: string): boolean {
  const flags = ['SAFE', 'FORGE', 'ALCHEMY'];
  if (requiredStation && !flags.includes(requiredStation)) flags.push(requiredStation);
  return isAtServiceHub(player, world, flags);
}

export function grantMaterial(player: LivePlayer, materialKey: string, qty: number): void {
  if (qty <= 0 || !(materialKey in MATERIALS)) return;
  const cur = player.materials.get(materialKey) ?? 0;
  player.materials.set(materialKey, cur + qty);
  const matName = MATERIALS[materialKey].name;
  player.session.sendLine(`{C[Reagent] +${qty}x ${matName} added to your material pouch.{x`);
}

export function applyUpgradeToItem(item: LiveItem, recipe: GuildRecipeDef): void {
  const b = recipe.bonus;
  const p = item.properties;

  const addStat = (key: string, val?: number) => {
    if (!val) return;
    const prev = typeof p[key] === 'number' ? (p[key] as number) : 0;
    p[key] = prev + val;
  };

  addStat('ac', b.ac);
  addStat('hitroll', b.hitroll);
  addStat('damroll', b.damroll);
  addStat('str', b.str);
  addStat('dex', b.dex);
  addStat('con', b.con);
  addStat('int', b.int);
  addStat('wis', b.wis);
  addStat('maxHp', b.maxHp);
  addStat('maxMana', b.maxMana);

  if (b.procSpell && item.itemType === 'WEAPON') {
    p.procSpell = b.procSpell;
    p.procChance = b.procChance ?? 20;
  }

  if (b.wearAffect) {
    const existing = Array.isArray(p.wearAffects) ? [...(p.wearAffects as string[])] : [];
    if (!existing.includes(b.wearAffect)) existing.push(b.wearAffect);
    p.wearAffects = existing;
  }

  const prevCount = typeof p.enhancementCount === 'number' ? p.enhancementCount : 0;
  const nextCount = prevCount + 1;
  p.enhancementCount = nextCount;

  const cleanBase = item.shortDesc.replace(/\s*\{G\[\+\d+\]\{x$/, '');
  item.shortDesc = `${cleanBase} {G[+${nextCount}]{x`;
}

export function registerProfessionCommands(registry: CommandRegistry): void {
  registry.register(
    'guild',
    async (player, args, world) => {
      const [subCmd, arg] = args.trim().split(/\s+/);
      const action = (subCmd || 'status').toLowerCase();

      if (action === 'status') {
        player.session.sendLine('\r\n{Y=== Crafting Guilds & Specialization ==={x');
        if (!player.profession) {
          player.session.sendLine('  Current Guild: {DNone (Characters may join 1 Crafting Guild){x\r\n');
          for (const [key, info] of Object.entries(GUILD_INFO) as Array<
            [ProfessionKey, (typeof GUILD_INFO)[ProfessionKey]]
          >) {
            player.session.sendLine(`  {G${key.padEnd(14)}{x - {W${info.title}{x: ${info.summary}`);
          }
          player.session.sendLine(
            '\r\nType "guild join <blacksmithing|enchanting|alchemy|artificing>" at Town Square (#1).',
          );
          return;
        }

        const info = GUILD_INFO[player.profession.profession];
        const nextXp = getProfessionExpForNextLevel(player.profession.level);
        player.session.sendLine(`  Guild        : {G${info.title}{x (${player.profession.profession})`);
        player.session.sendLine(
          `  Rank / Level : {YLevel ${player.profession.level}/100{x (XP: ${player.profession.exp}/${nextXp})`,
        );
        player.session.sendLine('\r\n  {CKnown Recipes:{x');

        const guildRecipes = Object.values(GUILD_RECIPES).filter(
          (r) => r.profession === player.profession!.profession,
        );
        for (const r of guildRecipes) {
          const known = isRecipeKnownByPlayer(player, r);
          const badge = known
            ? '{G[KNOWN]  {x'
            : r.source === 'VENDOR'
              ? `{Y[${r.vendorGoldCost}g]{x`
              : '{M[BOSS]   {x';
          const matList = Object.entries(r.materials)
            .map(([k, q]) => `${q}x ${MATERIALS[k]?.name ?? k}`)
            .join(', ');
          player.session.sendLine(
            `    ${badge} {W${r.key.padEnd(20)}{x (Lvl ${r.requiredProfLevel}) - ${r.name}`,
          );
          player.session.sendLine(`             Requires: ${matList} -> ${r.description}`);
        }

        player.session.sendLine(
          '\r\nCommands: enhance <recipeKey> <item> | salvage <item> | guild buy <recipeKey> | guild leave',
        );
        return;
      }

      if (action === 'join') {
        if (player.profession) {
          player.session.sendLine(
            `{RYou are already a member of ${GUILD_INFO[player.profession.profession].title}. Use "guild leave" first.{x`,
          );
          return;
        }
        if (!isAtGuildHall(player, world)) {
          player.session.sendLine('Visit Town Square (#1) or a Forge/Alchemy Hall to join a Crafting Guild.');
          return;
        }
        const chosen = (arg || '').toUpperCase() as ProfessionKey;
        if (!(chosen in GUILD_INFO)) {
          player.session.sendLine('Valid guilds: blacksmithing, enchanting, alchemy, artificing.');
          return;
        }

        player.profession = { profession: chosen, level: 1, exp: 0 };
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(
          `{G*** Welcome to the ${GUILD_INFO[chosen].title}! Type "guild" to view your starter recipes. ***{x`,
        );
        return;
      }

      if (action === 'leave') {
        if (!player.profession) {
          player.session.sendLine('You do not belong to a Crafting Guild.');
          return;
        }
        if ((arg || '').toLowerCase() !== 'confirm') {
          player.session.sendLine(
            `{YLeaving ${GUILD_INFO[player.profession.profession].title} will reset your profession rank to 0. Type "guild leave confirm" to proceed.{x`,
          );
          return;
        }
        player.profession = null;
        player.knownRecipes.clear();
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine('{YYou have resigned from your Crafting Guild.{x');
        return;
      }

      if (action === 'buy') {
        if (!player.profession) {
          player.session.sendLine('Join a Crafting Guild first (guild join <name>).');
          return;
        }
        if (!isAtGuildHall(player, world)) {
          player.session.sendLine(
            'Visit Town Square (#1) or a Forge/Alchemy Hall to purchase Guild Recipes.',
          );
          return;
        }
        const key = (arg || '').toLowerCase();
        const recipe = GUILD_RECIPES[key];
        if (!recipe || recipe.profession !== player.profession.profession) {
          player.session.sendLine(`No vendor recipe matching '${arg || ''}' for your guild.`);
          return;
        }
        if (recipe.source !== 'VENDOR') {
          player.session.sendLine(
            recipe.source === 'AUTO'
              ? 'That recipe is learned automatically once you reach its required profession level.'
              : '{MThat rare schematic cannot be bought — it drops exclusively from Raid, Dungeon, and Rift bosses!{x',
          );
          return;
        }
        if (player.knownRecipes.has(recipe.key)) {
          player.session.sendLine('You already know that recipe.');
          return;
        }
        if (player.gold < recipe.vendorGoldCost) {
          player.session.sendLine(
            `{RThat master recipe costs ${recipe.vendorGoldCost} gold (You have ${player.gold}g).{x`,
          );
          return;
        }

        player.gold -= recipe.vendorGoldCost;
        player.knownRecipes.add(recipe.key);
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(
          `{G[Guild Vendor] Purchased and learned '${recipe.name}' for ${recipe.vendorGoldCost} gold!{x`,
        );
        return;
      }

      player.session.sendLine(
        'Usage: guild | guild join <name> | guild buy <recipeKey> | guild leave confirm',
      );
    },
    ['profession', 'prof'],
    { category: 'Crafting' },
  );
  registry.register(
    'materials',
    (player) => {
      player.session.sendLine('\r\n{Y=== Crafting Reagent & Material Pouch ==={x');
      const entries = Array.from(player.materials.entries()).filter(([, q]) => q > 0);
      if (entries.length === 0) {
        player.session.sendLine(
          '  Your reagent pouch is empty. Slay monsters or salvage <item> to collect materials!',
        );
        return;
      }

      for (const [key, qty] of entries) {
        const def = MATERIALS[key];
        const color = def?.rarity === 'EPIC' ? '{M' : def?.rarity === 'RARE' ? '{C' : '{W';
        player.session.sendLine(
          `  ${color}${String(qty).padStart(3)}x ${key.padEnd(16)}{x - ${def ? `${def.name}: ${def.description}` : key}`,
        );
      }
      player.session.sendLine(
        '\r\nTrade reagents to crafters with: trademat <materialKey> <amount> <player>',
      );
    },
    ['mats', 'reagents'],
    { category: 'Crafting' },
  );

  registry.register(
    'trademat',
    async (player, args, world) => {
      const [matKeyRaw, qtyStr, targetKw] = args.trim().split(/\s+/);
      const matKey = (matKeyRaw || '').toLowerCase();
      const qty = Number.parseInt(qtyStr ?? '', 10);

      if (!matKey || Number.isNaN(qty) || qty <= 0 || !targetKw) {
        player.session.sendLine('Usage: trademat <materialKey> <amount> <playerName>');
        return;
      }

      const owned = player.materials.get(matKey) ?? 0;
      if (owned < qty) {
        player.session.sendLine(`{RYou only have ${owned}x ${matKey}.{x`);
        return;
      }

      const room = world.rooms.get(player.roomId);
      const recipient = room ? findRoomPlayer(room, targetKw, player.characterId) : undefined;

      if (!recipient || recipient.characterId === player.characterId) {
        player.session.sendLine("They aren't here.");
        return;
      }

      player.materials.set(matKey, owned - qty);
      if (owned - qty <= 0) player.materials.delete(matKey);
      recipient.materials.set(matKey, (recipient.materials.get(matKey) ?? 0) + qty);

      await PlayerPersistence.savePlayer(player);
      await PlayerPersistence.savePlayer(recipient);

      const name = MATERIALS[matKey]?.name ?? matKey;
      player.session.sendLine(`{GYou hand ${qty}x ${name} to ${recipient.name}.{x`);
      recipient.session.sendLine(`{G${player.name} hands you ${qty}x ${name}.{x`);
    },
    [],
    { category: 'Crafting' },
  );

  registry.register(
    'salvage',
    async (player, args, world) => {
      if (!args) {
        player.session.sendLine('Salvage which weapon or armor piece in your inventory?');
        return;
      }
      if (!isAtGuildHall(player, world)) {
        player.session.sendLine('Visit Town Square (#1), a Forge, or an Alchemy Lab to salvage gear.');
        return;
      }

      const kw = args.trim().toLowerCase();
      const found = findInventoryItemWithIndex(player, kw);
      if (!found) {
        player.session.sendLine("You aren't carrying anything matching that name.");
        return;
      }

      const { item, index: itemIdx } = found;
      if (item.itemType !== 'WEAPON' && item.itemType !== 'ARMOR') {
        player.session.sendLine('Only weapons and armor can be salvaged for materials.');
        return;
      }
      if (item.properties.bound) {
        player.session.sendLine(`{R${item.shortDesc} is soulbound and cannot be salvaged.{x`);
        return;
      }

      player.inventory.splice(itemIdx, 1);

      const minLvl = typeof item.properties.minLevel === 'number' ? item.properties.minLevel : 1;
      const isMagic = Boolean(
        item.properties.wearSpell ||
          item.properties.procSpell ||
          (Array.isArray(item.properties.wearAffects) && item.properties.wearAffects.length > 0),
      );

      player.session.sendLine(`{YYou break down ${item.shortDesc} into raw crafting components:{x`);
      if (isMagic || player.profession?.profession === 'ENCHANTING') {
        grantMaterial(player, 'arcane_dust', 1 + Math.floor(minLvl / 8));
        if (minLvl >= 15) grantMaterial(player, 'astral_shard', 1);
      } else {
        grantMaterial(player, 'iron_ingot', 1 + Math.floor(minLvl / 8));
        if (minLvl >= 18) grantMaterial(player, 'wyrm_scale', 1);
      }

      if (player.profession) {
        awardProfessionExp(player, 15 + Math.floor(minLvl / 2));
      }
      await PlayerPersistence.savePlayer(player);
    },
    ['disenchant'],
    { category: 'Crafting' },
  );
  registry.register(
    'learn',
    async (player, args) => {
      if (!args) {
        player.session.sendLine('Learn which schematic scroll from your inventory?');
        return;
      }
      if (!player.profession) {
        player.session.sendLine('Join a Crafting Guild (guild join <name>) before studying schematics.');
        return;
      }

      const kw = args.trim().toLowerCase();
      const found = findInventoryItemWithIndex(player, kw);
      if (!found) {
        player.session.sendLine("You aren't carrying any schematic scroll matching that name.");
        return;
      }

      const { item: scroll, index: idx } = found;
      if (idx === -1) {
        player.session.sendLine("You aren't carrying any schematic matching that name.");
        return;
      }

      const recipeKey = typeof scroll.properties.recipeKey === 'string' ? scroll.properties.recipeKey : '';
      const recipe = GUILD_RECIPES[recipeKey];
      if (!recipe) {
        player.session.sendLine('That item is not a readable crafting schematic.');
        return;
      }
      if (recipe.profession !== player.profession.profession) {
        player.session.sendLine(
          `{RThis schematic belongs to ${GUILD_INFO[recipe.profession].title} (you are in ${GUILD_INFO[player.profession.profession].title}).{x`,
        );
        return;
      }
      if (player.knownRecipes.has(recipe.key)) {
        player.session.sendLine('You already know this schematic!');
        return;
      }

      player.inventory.splice(idx, 1);
      player.knownRecipes.add(recipe.key);
      await PlayerPersistence.savePlayer(player);
      player.session.sendLine(
        `{M*** You study ${scroll.shortDesc} and permanently learn '${recipe.name}'! ***{x`,
      );
    },
    [],
    { category: 'Crafting' },
  );

  registry.register(
    'enhance',
    async (player, args, world) => {
      if (!player.profession) {
        player.session.sendLine('Join a Crafting Guild first (guild join <name>).');
        return;
      }

      const [recipeKeyRaw, ...itemRest] = args.trim().split(/\s+/);
      const recipeKey = (recipeKeyRaw || '').toLowerCase();
      const itemKw = itemRest.join(' ').trim().toLowerCase();

      if (!recipeKey) {
        player.session.sendLine(
          'Usage: enhance <recipeKey> [inventoryItemKeyword] (type "guild" to list known recipes)',
        );
        return;
      }

      const recipe = GUILD_RECIPES[recipeKey];
      if (!recipe || !isRecipeKnownByPlayer(player, recipe)) {
        player.session.sendLine(
          `You do not know recipe '${recipeKey}' or lack the required profession rank.`,
        );
        return;
      }

      const station = GUILD_INFO[player.profession.profession].stationFlag;
      if (!isAtGuildHall(player, world, station)) {
        player.session.sendLine(`Visit Town Square (#1) or a ${station} station to perform this work.`);
        return;
      }

      for (const [matKey, reqQty] of Object.entries(recipe.materials)) {
        const have = player.materials.get(matKey) ?? 0;
        if (have < reqQty) {
          player.session.sendLine(
            `{RMissing materials: requires ${reqQty}x ${MATERIALS[matKey]?.name ?? matKey} (you have ${have}).{x`,
          );
          return;
        }
      }

      if (recipe.upgradeType === 'ELIXIR') {
        const basePotion =
          Array.from(world.itemPrototypes.values()).find((it) => it.itemType === 'CONSUMABLE') ??
          Array.from(world.itemPrototypes.values())[0];
        if (!basePotion) {
          player.session.sendLine('{RNo base consumable template exists in the world database.{x');
          return;
        }

        for (const [matKey, reqQty] of Object.entries(recipe.materials)) {
          const nextQty = (player.materials.get(matKey) ?? 0) - reqQty;
          if (nextQty <= 0) player.materials.delete(matKey);
          else player.materials.set(matKey, nextQty);
        }

        player.inventory.push({
          templateId: basePotion.id,
          keywords: `elixir draught ${recipe.key}`,
          shortDesc: `{C${recipe.name}{x`,
          longDesc: `A masterfully distilled alchemical draught (${recipe.description}).`,
          itemType: 'CONSUMABLE',
          wearSlot: null,
          properties: {
            healHp: recipe.bonus.elixirHealHp ?? 250,
            healMana: recipe.bonus.elixirHealMana ?? 250,
            value: 150,
          },
        });

        awardProfessionExp(player, recipe.expGain);
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(`{G*** You distill ${recipe.name} and place it in your pack! ***{x`);
        return;
      }

      if (!itemKw) {
        player.session.sendLine(
          `Specify which weapon or armor piece in your inventory to upgrade: enhance ${recipe.key} <item>`,
        );
        return;
      }
      const targetItem = findInventoryItem(player, itemKw);
      if (!targetItem) {
        player.session.sendLine(
          "You aren't carrying any item matching that name (unequip it first if worn).",
        );
        return;
      }
      if (targetItem.itemType !== 'WEAPON' && targetItem.itemType !== 'ARMOR') {
        player.session.sendLine('Only weapons and armor can be enhanced.');
        return;
      }

      const curEnhancements =
        typeof targetItem.properties.enhancementCount === 'number'
          ? targetItem.properties.enhancementCount
          : 0;
      if (curEnhancements >= MAX_ENHANCEMENTS_PER_ITEM) {
        player.session.sendLine(
          `{R${targetItem.shortDesc} has already reached the maximum of +${MAX_ENHANCEMENTS_PER_ITEM} enhancements!{x`,
        );
        return;
      }

      for (const [matKey, reqQty] of Object.entries(recipe.materials)) {
        const nextQty = (player.materials.get(matKey) ?? 0) - reqQty;
        if (nextQty <= 0) player.materials.delete(matKey);
        else player.materials.set(matKey, nextQty);
      }

      applyUpgradeToItem(targetItem, recipe);
      awardProfessionExp(player, recipe.expGain);
      await PlayerPersistence.savePlayer(player);

      player.session.sendLine(`{G*** Success! You apply '${recipe.name}' to ${targetItem.shortDesc}! ***{x`);
    },
    ['temper'],
    { category: 'Crafting' },
  );
  registry.register(
    'enchant',
    async (player, args, world) => {
      if (player.profession?.profession !== 'ENCHANTING') {
        player.session.sendLine(
          "{RYou must belong to the Enchanters' Conclave (`guild join enchanting`) to enchant items.{x",
        );
        return;
      }
      if (!isAtGuildHall(player, world, 'ALCHEMY')) {
        player.session.sendLine('Visit Town Square (#1) or an Alchemy/Enchanting Hall to enchant items.');
        return;
      }
      const itemKw = args.trim().toLowerCase();
      if (!itemKw) {
        player.session.sendLine(
          'Usage: `enchant <inventoryItem>` (requires 2x Arcane Dust + 1x Astral Shard)',
        );
        return;
      }

      const found = findInventoryItemWithIndex(player, itemKw);
      if (!found) {
        player.session.sendLine(
          "You aren't carrying any item matching that name (unequip it first if worn).",
        );
        return;
      }
      const { item, index: itemIdx } = found;
      if (item.itemType !== 'WEAPON' && item.itemType !== 'ARMOR') {
        player.session.sendLine('Only weapons and armor can be enchanted.');
        return;
      }

      const curEnchant = typeof item.properties.enchantLevel === 'number' ? item.properties.enchantLevel : 0;
      const maxEnchants = getMaxEnchantsForItem(item);
      const safeEnchants = getSafeEnchantsForItem(item);
      if (curEnchant >= maxEnchants) {
        player.session.sendLine(
          `{R${item.shortDesc} (Item Lvl ${getItemMinLevel(item)}) has already reached its maximum enchant cap (+${maxEnchants}).{x`,
        );
        return;
      }

      const dustHave = player.materials.get('arcane_dust') ?? 0;
      const shardHave = player.materials.get('astral_shard') ?? 0;
      if (dustHave < 2 || shardHave < 1) {
        player.session.sendLine(
          `{REnchanting requires 2x Arcane Dust (have ${dustHave}) and 1x Astral Shard (have ${shardHave}).{x`,
        );
        return;
      }

      // Consume reagents
      if (dustHave - 2 <= 0) player.materials.delete('arcane_dust');
      else player.materials.set('arcane_dust', dustHave - 2);
      if (shardHave - 1 <= 0) player.materials.delete('astral_shard');
      else player.materials.set('astral_shard', shardHave - 1);

      const res = attemptItemEnchant(item, player.profession.level);
      if (res.destroyed) {
        player.inventory.splice(itemIdx, 1);
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(
          `\r\n{R*** CATASTROPHIC FAILURE! (Roll ${res.roll} vs ${res.successChance}%) Unstable arcane energy shatters ${item.shortDesc} into dust! ***{x`,
        );
        return;
      }

      if (!res.success) {
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(
          `{Y[Enchanting] The enchantment fizzled (Roll ${res.roll} vs ${res.successChance}%), but safe-tier wards (+1..+${safeEnchants}) protected ${item.shortDesc}.{x`,
        );
        return;
      }

      awardProfessionExp(player, 25 + res.newEnchantLevel * 5);
      await PlayerPersistence.savePlayer(player);
      player.session.sendLine(
        `\r\n{G*** ENCHANT SUCCESS! (Roll ${res.roll}/${res.successChance}%) ${item.shortDesc} gained: ${res.upgradedStats.join(', ')}! ***{x`,
      );
    },
    [],
    {
      category: 'Crafting',
      usage: 'enchant <item>',
      description:
        'Enchants an item up to its item-level cap (+1 per 10 item levels). First 25% of enchants are safe; higher failures destroy the item!',
    },
  );

  registry.register(
    'punchsocket',
    async (player, args, world) => {
      if (
        player.profession?.profession !== 'BLACKSMITHING' &&
        player.profession?.profession !== 'ARTIFICING'
      ) {
        player.session.sendLine(
          '{RYou must belong to the Blacksmithing or Artificing guild to punch sockets into gear.{x',
        );
        return;
      }
      if (!isAtGuildHall(player, world, 'FORGE')) {
        player.session.sendLine('Visit Town Square (#1) or a Forge to punch sockets.');
        return;
      }
      const itemKw = args.trim().toLowerCase();
      if (!itemKw) {
        player.session.sendLine(
          'Usage: `punchsocket <inventoryItem>` (requires 2x Iron Ingot + 1x Rough Gem)',
        );
        return;
      }

      const item = findInventoryItem(player, itemKw);
      if (!item || (item.itemType !== 'WEAPON' && item.itemType !== 'ARMOR')) {
        player.session.sendLine('Specify a weapon or armor piece in your inventory (unequip it first).');
        return;
      }

      const { socketCount } = getItemSockets(item);
      const maxSockets = getMaxSocketsForItem(item);
      if (socketCount >= maxSockets) {
        player.session.sendLine(
          `{R${item.shortDesc} (Item Lvl ${getItemMinLevel(item)}) already has the maximum ${maxSockets} socket(s).{x`,
        );
        return;
      }

      const ingotHave = player.materials.get('iron_ingot') ?? 0;
      const gemHave = player.materials.get('rough_gem') ?? 0;
      if (ingotHave < 2 || gemHave < 1) {
        player.session.sendLine(
          `{RPunching a socket requires 2x Iron Ingot (have ${ingotHave}) and 1x Rough Gem (have ${gemHave}).{x`,
        );
        return;
      }

      if (ingotHave - 2 <= 0) player.materials.delete('iron_ingot');
      else player.materials.set('iron_ingot', ingotHave - 2);
      if (gemHave - 1 <= 0) player.materials.delete('rough_gem');
      else player.materials.set('rough_gem', gemHave - 1);

      item.properties.socketCount = socketCount + 1;
      if (!Array.isArray(item.properties.socketedGems)) item.properties.socketedGems = [];
      awardProfessionExp(player, 20);
      await PlayerPersistence.savePlayer(player);
      player.session.sendLine(
        `{G*** You punch a precision socket into ${item.shortDesc} (${socketCount + 1}/${maxSockets} sockets)! ***{x`,
      );
    },
    [],
    {
      category: 'Crafting',
      usage: 'punchsocket <item>',
      description: 'Adds a gem socket to a weapon or armor piece (max 1-3 sockets based on item level).',
    },
  );

  registry.register(
    'socket',
    async (player, args, world) => {
      if (player.profession?.profession !== 'ENCHANTING' && player.profession?.profession !== 'ARTIFICING') {
        player.session.sendLine(
          '{RYou must belong to the Enchanting or Artificing guild to socket gems into gear.{x',
        );
        return;
      }
      if (!isAtGuildHall(player, world)) {
        player.session.sendLine('Visit Town Square (#1), a Forge, or an Alchemy Hall to socket gems.');
        return;
      }

      const [gemKwRaw, ...itemRest] = args.trim().split(/\s+/);
      const gemKw = (gemKwRaw ?? '').toLowerCase();
      const itemKw = itemRest.join(' ').trim().toLowerCase();
      if (!gemKw || !itemKw) {
        player.session.sendLine('Usage: `socket <gemKeyword> <inventoryItem>`');
        return;
      }

      const foundGem = findInventoryItemWithIndex(player, gemKw);
      if (!foundGem?.item.properties.isSocketGem) {
        player.session.sendLine("You aren't carrying any socketable gem matching that name.");
        return;
      }

      const targetItem = findInventoryItem(player, itemKw);
      if (!targetItem || (targetItem.itemType !== 'WEAPON' && targetItem.itemType !== 'ARMOR')) {
        player.session.sendLine("You aren't carrying any socketable weapon or armor matching that name.");
        return;
      }

      const { socketCount, socketedGems } = getItemSockets(targetItem);
      if (socketCount <= 0) {
        player.session.sendLine(
          `{R${targetItem.shortDesc} has no sockets! Have a Blacksmith or Artificer run \`punchsocket\` first.{x`,
        );
        return;
      }
      if (socketedGems.length >= socketCount) {
        player.session.sendLine(
          `{RAll ${socketCount} socket(s) on ${targetItem.shortDesc} are already filled. Use \`unsocket\` first.{x`,
        );
        return;
      }

      const itemLvl = getItemMinLevel(targetItem);
      const reqLvl =
        typeof foundGem.item.properties.requiredItemLevel === 'number'
          ? foundGem.item.properties.requiredItemLevel
          : 1;
      if (itemLvl < reqLvl) {
        player.session.sendLine(
          `{R${foundGem.item.shortDesc} requires an item of at least Level ${reqLvl} (${targetItem.shortDesc} is Level ${itemLvl}).{x`,
        );
        return;
      }

      player.inventory.splice(foundGem.index, 1);
      const entry: SocketedGemEntry = {
        name: foundGem.item.shortDesc,
        quality: (foundGem.item.properties.gemQuality as SocketedGemEntry['quality']) ?? 'CHIPPED',
        requiredItemLevel: reqLvl,
        bonuses: (foundGem.item.properties.gemBonuses as SocketedGemEntry['bonuses']) ?? {},
        ...(typeof foundGem.item.properties.gemWearAffect === 'string'
          ? { wearAffect: foundGem.item.properties.gemWearAffect }
          : {}),
      };
      targetItem.properties.socketedGems = [...socketedGems, entry];

      awardProfessionExp(player, 25);
      await PlayerPersistence.savePlayer(player);
      player.session.sendLine(
        `{G*** You set ${foundGem.item.shortDesc} into ${targetItem.shortDesc} (${socketedGems.length + 1}/${socketCount} sockets)! ***{x`,
      );
    },
    [],
    {
      category: 'Crafting',
      usage: 'socket <gem> <item>',
      description:
        'Sockets a gem into an open socket on a weapon or armor piece matching the gem quality item-level requirement.',
    },
  );

  registry.register(
    'unsocket',
    async (player, args, world) => {
      if (!isAtGuildHall(player, world)) {
        player.session.sendLine(
          'Visit Town Square (#1), a Forge, or an Alchemy Hall to extract socketed gems.',
        );
        return;
      }
      const itemKw = args.trim().toLowerCase();
      if (!itemKw) {
        player.session.sendLine('Usage: `unsocket <inventoryItem>`');
        return;
      }
      const targetItem = findInventoryItem(player, itemKw);
      if (!targetItem) {
        player.session.sendLine("You aren't carrying any item matching that name.");
        return;
      }
      const { socketedGems } = getItemSockets(targetItem);
      if (socketedGems.length === 0) {
        player.session.sendLine(`${targetItem.shortDesc} has no socketed gems.`);
        return;
      }
      const baseProtoId =
        Array.from(world.itemPrototypes.values()).find((it) => it.itemType === 'MISC')?.id ?? 1;
      for (const sg of socketedGems) {
        const def = GEM_CATALOG.find((g) => g.name === sg.name);
        if (def) {
          player.inventory.push(createGemItemFromDef(def, baseProtoId));
        }
      }
      targetItem.properties.socketedGems = [];
      await PlayerPersistence.savePlayer(player);
      player.session.sendLine(
        `{YYou carefully extract ${socketedGems.length} socketed gem(s) from ${targetItem.shortDesc} into your pack.{x`,
      );
    },
    [],
    {
      category: 'Crafting',
      usage: 'unsocket ',
      description: 'Extracts all socketed gems from a weapon or armor piece back into your inventory.',
    },
  );
}
