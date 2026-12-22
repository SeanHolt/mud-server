import { PlayerPersistence } from '../db/PlayerPersistence.js';
import type { LivePlayer } from '../world/Entities.js';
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
import { findInventoryItem, findInventoryItemWithIndex, isAtServiceHub } from '../world/PlayerUtils.js';
import {
  getPlayerWowProfessions,
  WOW_PROFESSIONS,
  type WowPrimaryProfession,
  type WowProfessionId,
  type WowSecondaryProfession,
} from '../world/ProfessionCatalog.js';
import { WardrobeManager } from '../world/WardrobeManager.js';
import type { RecipeRecord, World } from '../world/World.js';
import type { CommandRegistry } from './CommandRegistry.js';
import { findGearsetsContainingItem } from './GearsetCommands.js';
import { grantMaterial, handleWowCraftCommand } from './ProfessionCommands.js';

const roomGatherCooldowns: Map<number, number> = new Map();

function hasIngredients(player: LivePlayer, recipe: RecipeRecord): boolean {
  for (const req of recipe.ingredients) {
    const owned = player.inventory.filter((i) => i.templateId === req.itemTemplateId).length;
    if (owned < req.count) return false;
  }
  return true;
}
function isAtTrainerOrStation(player: LivePlayer, world: World, requiredStation?: string): boolean {
  const flags = ['SAFE', 'FORGE', 'ALCHEMY'];
  if (requiredStation && !flags.includes(requiredStation)) flags.push(requiredStation);
  return isAtServiceHub(player, world, flags);
}
function trySkillUpWowProf(player: LivePlayer, profId: WowProfessionId, chance: number): boolean {
  const state = getPlayerWowProfessions(player);
  const def = WOW_PROFESSIONS[profId];
  const entry =
    def.category === 'SECONDARY'
      ? state.secondary[profId as WowSecondaryProfession]
      : state.primary[profId as WowPrimaryProfession];
  if (!entry || entry.skill >= entry.maxSkill) return false;
  if (Math.random() >= chance) return false;

  entry.skill += 1;
  player.session.sendLine(
    `{C[Skill Up] Your skill in ${def.name} has increased to ${entry.skill}/${entry.maxSkill}!{x`,
  );
  return true;
}
export function registerCraftingCommands(registry: CommandRegistry): void {
  registry.register('recipes', (player, _args, world) => {
    player.session.sendLine('\r\n{Y=== Crafting Recipes ==={x');
    if (world.recipes.size === 0) {
      player.session.sendLine('  No recipes are known in the realm yet.');
      return;
    }

    for (const r of world.recipes.values()) {
      const resultProto = world.itemPrototypes.get(r.resultItemId);
      const station = r.stationFlag ? ` [{CRequires: ${r.stationFlag}{x]` : '';
      const ingText = r.ingredients
        .map(
          (ing) =>
            `${ing.count}x ${world.itemPrototypes.get(ing.itemTemplateId)?.shortDesc ?? `Item #${ing.itemTemplateId}`}`,
        )
        .join(', ');
      player.session.sendLine(
        `  [{G#${r.id}{x] {W${r.name}{x -> ${resultProto?.shortDesc ?? 'Unknown'} (Lvl ${r.minLevel})${station}`,
      );
      player.session.sendLine(`       Needs: ${ingText || 'Nothing'}`);
    }
  });

  registry.register('craft', async (player, args, world) => {
    if (await handleWowCraftCommand(player, args, world)) {
      return;
    }
    if (!args) {
      player.session.sendLine("Craft what? Type 'recipes' to view known recipes.");
      return;
    }

    const room = world.rooms.get(player.roomId);
    if (!room) return;

    const kw = args.toLowerCase();
    const num = Number.parseInt(kw, 10);
    const recipe = !Number.isNaN(num)
      ? world.recipes.get(num)
      : Array.from(world.recipes.values()).find((r) => r.name.toLowerCase().includes(kw));

    if (!recipe) {
      player.session.sendLine("You don't know a recipe by that name.");
      return;
    }
    if (player.level < recipe.minLevel) {
      player.session.sendLine(`You need to be level ${recipe.minLevel} to craft ${recipe.name}.`);
      return;
    }
    if (recipe.stationFlag && !room.flags.includes(recipe.stationFlag)) {
      player.session.sendLine(`{YYou must be at a ${recipe.stationFlag} to craft that.{x`);
      return;
    }
    if (!hasIngredients(player, recipe)) {
      player.session.sendLine('{RYou are missing required ingredients.{x');
      return;
    }

    const resultProto = world.itemPrototypes.get(recipe.resultItemId);
    if (!resultProto) {
      player.session.sendLine('{RThat recipe points to an invalid result item.{x');
      return;
    }

    // Consume ingredients
    for (const req of recipe.ingredients) {
      let toRemove = req.count;
      player.inventory = player.inventory.filter((item) => {
        if (item.templateId === req.itemTemplateId && toRemove > 0) {
          toRemove--;
          return false;
        }
        return true;
      });
    }

    // Create crafted items
    for (let i = 0; i < recipe.resultCount; i++) {
      player.inventory.push({
        templateId: resultProto.id,
        keywords: resultProto.keywords,
        shortDesc: resultProto.shortDesc,
        longDesc: resultProto.longDesc,
        itemType: resultProto.itemType,
        wearSlot: resultProto.wearSlot,
        properties: { ...resultProto.properties },
      });
    }

    player.waitTicks = 6;
    player.session.sendLine(`{GYou skillfully craft ${recipe.resultCount}x ${resultProto.shortDesc}!{x`);
    room.broadcast(`${player.name} crafts ${resultProto.shortDesc}.`, player.characterId);
  });

  registry.register(
    'gather',
    (player, _args, world) => {
      const room = world.rooms.get(player.roomId);
      if (!room) return;

      const gatherFlag = room.flags.find((f) => f.startsWith('GATHER_'));
      if (!gatherFlag) {
        player.session.sendLine('There are no raw materials to gather here.');
        return;
      }

      const now = Date.now();
      const readyAt = roomGatherCooldowns.get(room.id) ?? 0;
      if (now < readyAt) {
        const secs = Math.ceil((readyAt - now) / 1000);
        player.session.sendLine(`The resources here are depleted. Try again in ${secs}s.`);
        return;
      }

      const itemId = Number.parseInt(gatherFlag.slice(7), 10);
      const proto = world.itemPrototypes.get(itemId);
      if (!proto) {
        player.session.sendLine('Nothing useful turns up.');
        return;
      }

      roomGatherCooldowns.set(room.id, now + 30_000);
      player.waitTicks = 6;
      player.inventory.push({
        templateId: proto.id,
        keywords: proto.keywords,
        shortDesc: proto.shortDesc,
        longDesc: proto.longDesc,
        itemType: proto.itemType,
        wearSlot: proto.wearSlot,
        properties: { ...proto.properties },
      });

      player.session.sendLine(`{GYou gather ${proto.shortDesc}!{x`);
      room.broadcast(`${player.name} gathers ${proto.shortDesc}.`, player.characterId);
    },
    ['forage'],
  );

  registry.register(
    'disenchant',
    async (player, args, world) => {
      if (!args) {
        player.session.sendLine('Disenchant or salvage which weapon or armor piece in your inventory?');
        return;
      }
      if (!isAtTrainerOrStation(player, world)) {
        player.session.sendLine('Visit Town Square (#1), a Forge, or an Alchemy Lab to disenchant gear.');
        return;
      }
      const rawTrim = args.trim();
      const hasConfirm = rawTrim.toLowerCase().endsWith(' confirm');
      const itemQuery = hasConfirm ? rawTrim.slice(0, -' confirm'.length).trim() : rawTrim;

      const found = findInventoryItemWithIndex(player, itemQuery.toLowerCase());
      if (!found) {
        player.session.sendLine("You aren't carrying anything matching that name.");
        return;
      }
      const { item, index: itemIdx } = found;
      if (item.itemType !== 'WEAPON' && item.itemType !== 'ARMOR') {
        player.session.sendLine('Only weapons and armor can be disenchanted or salvaged.');
        return;
      }
      if (item.properties.bound) {
        player.session.sendLine(`{R${item.shortDesc} is soulbound and cannot be destroyed.{x`);
        return;
      }
      const gearsets = findGearsetsContainingItem(player, item);
      if (gearsets.length > 0 && !hasConfirm) {
        player.session.sendLine(
          `{YWarning: ${item.shortDesc} is saved in gearset(s) [${gearsets.join(', ')}]! Type 'disenchant ${itemQuery} confirm' to destroy it.{x`,
        );
        return;
      }

      player.inventory.splice(itemIdx, 1);
      const minLvl = getItemMinLevel(item);
      const hasEnch = Boolean(getPlayerWowProfessions(player).primary.ENCHANTING);
      const isMagic = Boolean(
        item.properties.wearSpell ||
          item.properties.procSpell ||
          (Array.isArray(item.properties.wearAffects) && item.properties.wearAffects.length > 0),
      );

      player.session.sendLine(`{YYou break down ${item.shortDesc} into raw components:{x`);
      if (hasEnch || isMagic) {
        grantMaterial(player, 'arcane_dust', 1 + Math.floor(minLvl / 8));
        if (minLvl >= 15) grantMaterial(player, 'astral_shard', 1);
        if (hasEnch) trySkillUpWowProf(player, 'ENCHANTING', 0.5);
      } else {
        grantMaterial(player, 'iron_ingot', 1 + Math.floor(minLvl / 8));
        if (minLvl >= 18) grantMaterial(player, 'wyrm_scale', 1);
      }
      WardrobeManager.unlockItemAppearance(player, item);
      await PlayerPersistence.savePlayer(player);
    },
    ['salvage'],
    {
      category: 'Crafting',
      usage: 'disenchant item',
      description: 'Disenchants or salvages gear into Arcane Dust, Astral Shards, or Ingots.',
    },
  );

  registry.register(
    'enchant',
    async (player, args, world) => {
      const ench = getPlayerWowProfessions(player).primary.ENCHANTING;
      if (!ench) {
        player.session.sendLine('{RYou must learn Enchanting (learnprof enchanting) to enchant items.{x');
        return;
      }
      if (!isAtTrainerOrStation(player, world, 'ALCHEMY')) {
        player.session.sendLine('Visit Town Square (#1) or an Alchemy Hall to enchant items.');
        return;
      }
      const itemKw = args.trim().toLowerCase();
      if (!itemKw) {
        player.session.sendLine('Usage: enchant inventoryItem (requires 2x Arcane Dust + 1x Astral Shard)');
        return;
      }

      const found = findInventoryItemWithIndex(player, itemKw);
      if (!found) {
        player.session.sendLine("You aren't carrying any item matching that name.");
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
          `{R${item.shortDesc} (Item Lvl ${getItemMinLevel(item)}) has already reached its max enchant (+${maxEnchants}).{x`,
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

      if (dustHave - 2 <= 0) player.materials.delete('arcane_dust');
      else player.materials.set('arcane_dust', dustHave - 2);
      if (shardHave - 1 <= 0) player.materials.delete('astral_shard');
      else player.materials.set('astral_shard', shardHave - 1);

      const res = attemptItemEnchant(item, Math.ceil(ench.skill / 4.5));
      if (res.destroyed) {
        player.inventory.splice(itemIdx, 1);
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(
          `\r\n{R*** CATASTROPHIC FAILURE! (Roll ${res.roll} vs ${res.successChance}%) Unstable arcane energy shatters ${item.shortDesc}! ***{x`,
        );
        return;
      }

      if (!res.success) {
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(
          `{YEnchantment fizzled (Roll ${res.roll} vs ${res.successChance}%), safe wards (+1..+${safeEnchants}) saved ${item.shortDesc}.{x`,
        );
        return;
      }

      trySkillUpWowProf(player, 'ENCHANTING', 0.75);
      await PlayerPersistence.savePlayer(player);
      player.session.sendLine(
        `\r\n{G*** ENCHANT SUCCESS! (Roll ${res.roll}/${res.successChance}%) ${item.shortDesc} gained: ${res.upgradedStats.join(', ')}! ***{x`,
      );
    },
    [],
    { category: 'Crafting', usage: 'enchant item', description: 'Enchants gear up to its item-level cap.' },
  );
  registry.register(
    'punchsocket',
    async (player, args, world) => {
      const pri = getPlayerWowProfessions(player).primary;
      if (!pri.BLACKSMITHING && !pri.JEWELCRAFTING) {
        player.session.sendLine('{RRequires Blacksmithing or Jewelcrafting (learnprof blacksmithing).{x');
        return;
      }
      if (!isAtTrainerOrStation(player, world, 'FORGE')) {
        player.session.sendLine('Visit Town Square (#1) or a Forge to punch sockets.');
        return;
      }
      const item = findInventoryItem(player, args.trim().toLowerCase());
      if (!item || (item.itemType !== 'WEAPON' && item.itemType !== 'ARMOR')) {
        player.session.sendLine('Specify a weapon or armor piece in your inventory.');
        return;
      }

      const { socketCount } = getItemSockets(item);
      const maxSockets = getMaxSocketsForItem(item);
      if (socketCount >= maxSockets) {
        player.session.sendLine(`{R${item.shortDesc} already has the maximum ${maxSockets} socket(s).{x`);
        return;
      }

      const ingotHave = player.materials.get('iron_ingot') ?? 0;
      const gemHave = player.materials.get('rough_gem') ?? 0;
      if (ingotHave < 2 || gemHave < 1) {
        player.session.sendLine(
          `{RRequires 2x Iron Ingot (have ${ingotHave}) and 1x Rough Gem (have ${gemHave}).{x`,
        );
        return;
      }

      if (ingotHave - 2 <= 0) player.materials.delete('iron_ingot');
      else player.materials.set('iron_ingot', ingotHave - 2);
      if (gemHave - 1 <= 0) player.materials.delete('rough_gem');
      else player.materials.set('rough_gem', gemHave - 1);

      item.properties.socketCount = socketCount + 1;
      if (!Array.isArray(item.properties.socketedGems)) item.properties.socketedGems = [];
      trySkillUpWowProf(player, pri.BLACKSMITHING ? 'BLACKSMITHING' : 'JEWELCRAFTING', 0.5);
      await PlayerPersistence.savePlayer(player);
      player.session.sendLine(
        `{G*** You punch a socket into ${item.shortDesc} (${socketCount + 1}/${maxSockets})! ***{x`,
      );
    },
    [],
    {
      category: 'Crafting',
      usage: 'punchsocket item',
      description: 'Punches a gem socket into a weapon or armor piece.',
    },
  );

  registry.register(
    'socket',
    async (player, args, world) => {
      const pri = getPlayerWowProfessions(player).primary;
      if (!pri.ENCHANTING && !pri.JEWELCRAFTING) {
        player.session.sendLine('{RRequires Jewelcrafting or Enchanting (learnprof jewelcrafting).{x');
        return;
      }
      if (!isAtTrainerOrStation(player, world)) {
        player.session.sendLine('Visit Town Square (#1), a Forge, or an Alchemy Hall to socket gems.');
        return;
      }

      const [gemKwRaw, ...itemRest] = args.trim().split(/\s+/);
      const gemKw = (gemKwRaw ?? '').toLowerCase();
      const itemKw = itemRest.join(' ').trim().toLowerCase();
      if (!gemKw || !itemKw) {
        player.session.sendLine('Usage: socket gemKeyword inventoryItem');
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
      if (socketCount <= 0 || socketedGems.length >= socketCount) {
        player.session.sendLine(`{R${targetItem.shortDesc} has no open sockets.{x`);
        return;
      }

      const itemLvl = getItemMinLevel(targetItem);
      const reqLvl =
        typeof foundGem.item.properties.requiredItemLevel === 'number'
          ? foundGem.item.properties.requiredItemLevel
          : 1;
      if (itemLvl < reqLvl) {
        player.session.sendLine(
          `{R${foundGem.item.shortDesc} requires an item of at least Level ${reqLvl}.{x`,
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
      await PlayerPersistence.savePlayer(player);
      player.session.sendLine(
        `{G*** You set ${foundGem.item.shortDesc} into ${targetItem.shortDesc} (${socketedGems.length + 1}/${socketCount})! ***{x`,
      );
    },
    [],
    {
      category: 'Crafting',
      usage: 'socket gem item',
      description: 'Sockets a gem into an open socket on gear.',
    },
  );

  registry.register(
    'unsocket',
    async (player, args, world) => {
      if (!isAtTrainerOrStation(player, world)) {
        player.session.sendLine('Visit Town Square (#1), a Forge, or an Alchemy Hall to unsocket gems.');
        return;
      }
      const targetItem = findInventoryItem(player, args.trim().toLowerCase());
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
        if (def) player.inventory.push(createGemItemFromDef(def, baseProtoId));
      }
      targetItem.properties.socketedGems = [];
      await PlayerPersistence.savePlayer(player);
      player.session.sendLine(
        `{YExtracted ${socketedGems.length} socketed gem(s) from ${targetItem.shortDesc}.{x`,
      );
    },
    [],
    { category: 'Crafting', usage: 'unsocket item', description: 'Extracts all socketed gems from an item.' },
  );
}
