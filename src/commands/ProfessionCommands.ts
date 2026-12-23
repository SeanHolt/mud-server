import { PlayerPersistence } from '../db/PlayerPersistence.js';
import type { LivePlayer } from '../world/Entities.js';
import { createGemItemFromDef, GEM_CATALOG } from '../world/GemAndEnchantSystem.js';
import { findInventoryItemWithIndex, isAtServiceHub } from '../world/PlayerUtils.js';
import {
  getPlayerWowProfessions,
  getRankTitleForCap,
  getRecipeDifficultyColor,
  MATERIALS,
  MAX_PRIMARY_PROFESSIONS,
  WOW_PROFESSIONS,
  WOW_RANK_TIERS,
  WOW_RECIPES,
  type WowPrimaryProfession,
  type WowProfessionId,
  type WowSecondaryProfession,
} from '../world/ProfessionCatalog.js';
import { ResourceNodeManager } from '../world/ResourceNodeManager.js';
import type { World } from '../world/World.js';
import type { CommandRegistry } from './CommandRegistry.js';

function isAtTrainerOrStation(player: LivePlayer, world: World, requiredStation?: string): boolean {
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

export async function handleWowCraftCommand(
  player: LivePlayer,
  args: string,
  world: World,
): Promise<boolean> {
  const tokens = args.trim().split(/\s+/).filter(Boolean);
  const state = getPlayerWowProfessions(player);
  const learnedIds: WowProfessionId[] = [
    ...(Object.keys(state.primary) as WowPrimaryProfession[]),
    ...(Object.keys(state.secondary) as WowSecondaryProfession[]),
  ];

  const firstTokenUpper = (tokens[0] ?? '').toUpperCase();
  const matchedProf =
    firstTokenUpper.length > 0 ? learnedIds.find((id) => id.startsWith(firstTokenUpper)) : undefined;
  const recipeArg = matchedProf ? (tokens[1] ?? '').toLowerCase() : (tokens[0] ?? '').toLowerCase();

  // If user specified a specific recipe key that isn't a WoW recipe, let legacy DB recipes handle it
  if (recipeArg && !WOW_RECIPES[recipeArg]) {
    return false;
  }

  if (learnedIds.length === 0) {
    player.session.sendLine('You have no professions yet. Type `learnprof <name>` at Town Square (#1).');
    return true;
  }

  if (!recipeArg) {
    player.session.sendLine('\r\n{Y=== Profession Recipe Book (WoW Color Difficulty) ==={x');
    for (const r of Object.values(WOW_RECIPES)) {
      if (matchedProf && r.profession !== matchedProf) continue;
      const profEntry =
        WOW_PROFESSIONS[r.profession].category === 'SECONDARY'
          ? state.secondary[r.profession as WowSecondaryProfession]
          : state.primary[r.profession as WowPrimaryProfession];
      if (!profEntry) continue;
      const isLearnedRare = Boolean(r.bossDropOnly && player.knownRecipes.has(r.key));
      if (r.bossDropOnly && !isLearnedRare) continue;
      if (!isLearnedRare && profEntry.skill < r.minSkill) continue;

      const diff = getRecipeDifficultyColor(profEntry.skill, r);
      const mats = Object.entries(r.materials)
        .map(([k, q]) => {
          const have = player.materials.get(k) ?? 0;
          return `${have >= q ? '{G' : '{R'}${have}/${q}{x ${MATERIALS[k]?.name ?? k}`;
        })
        .join(', ');
      const skillLockNote = profEntry.skill < r.minSkill ? ` {R[Requires Skill ${r.minSkill}]{x` : '';
      player.session.sendLine(
        `  ${diff.color}[${diff.label.padEnd(6)}]{x {W${r.key.padEnd(26)}{x (${WOW_PROFESSIONS[r.profession].name} ${r.minSkill}) — ${r.name}${skillLockNote}`,
      );
      player.session.sendLine(`             Reagents: ${mats} -> ${r.summary}`);
    }
    player.session.sendLine('\r\n{DUsage: `craft <recipeKey>`{x');
    return true;
  }

  const recipe = WOW_RECIPES[recipeArg];
  const profDef = WOW_PROFESSIONS[recipe.profession];
  const profEntry =
    profDef.category === 'SECONDARY'
      ? state.secondary[recipe.profession as WowSecondaryProfession]
      : state.primary[recipe.profession as WowPrimaryProfession];

  if (!profEntry) {
    player.session.sendLine(
      `{RYou must learn ${profDef.name} first (\`learnprof ${profDef.name.toLowerCase()}\`).{x`,
    );
    return true;
  }
  if (recipe.bossDropOnly && !player.knownRecipes.has(recipe.key)) {
    player.session.sendLine(
      `{M'${recipe.name}' is an ultra-rare Boss Drop recipe! Find its schematic scroll and use \`learn\` first.{x`,
    );
    return true;
  }

  if (profEntry.skill < recipe.minSkill) {
    player.session.sendLine(
      `{RRequires ${profDef.name} skill ${recipe.minSkill} (you have ${profEntry.skill}).{x`,
    );
    return true;
  }
  if (profDef.stationFlag && !isAtTrainerOrStation(player, world, profDef.stationFlag)) {
    player.session.sendLine(
      `Visit Town Square (#1) or a ${profDef.stationFlag} station to craft ${recipe.name}.`,
    );
    return true;
  }

  for (const [matKey, reqQty] of Object.entries(recipe.materials)) {
    const have = player.materials.get(matKey) ?? 0;
    if (have < reqQty) {
      player.session.sendLine(
        `{RMissing reagents: requires ${reqQty}x ${MATERIALS[matKey]?.name ?? matKey} (you have ${have}).{x`,
      );
      return true;
    }
  }

  for (const [matKey, reqQty] of Object.entries(recipe.materials)) {
    const next = (player.materials.get(matKey) ?? 0) - reqQty;
    if (next <= 0) player.materials.delete(matKey);
    else player.materials.set(matKey, next);
  }

  const baseProtoId = Array.from(world.itemPrototypes.values()).find((it) => it.itemType === 'MISC')?.id ?? 1;

  if (recipe.outputKind === 'CUT_GEM' && recipe.gemKey) {
    const gemDef = GEM_CATALOG.find((g) => g.key === recipe.gemKey);
    if (gemDef) {
      const cutGem = createGemItemFromDef(gemDef, baseProtoId);
      player.inventory.push(cutGem);
      player.session.sendLine(`{G*** You cut and polish ${cutGem.shortDesc}! ***{x`);
    }
  } else if (recipe.outputKind === 'FOOD_BUFF') {
    const healHp = Math.max(50, Math.floor(player.maxHp * 0.35));
    const healMana = Math.max(50, Math.floor(player.maxMana * 0.35));
    player.hp = Math.min(player.maxHp, player.hp + healHp);
    player.mana = Math.min(player.maxMana, player.mana + healMana);
    player.session.sendLine(
      `{G*** You prepare and feast on ${recipe.name}, restoring ${healHp} HP & ${healMana} Mana! ***{x`,
    );
  } else if (recipe.outputKind === 'BANDAGE') {
    const heal = 250 + profEntry.skill * 2;
    player.hp = Math.min(player.maxHp, player.hp + heal);
    player.session.sendLine(`{G*** You apply a ${recipe.name}, dressing your wounds for ${heal} HP! ***{x`);
  } else if (recipe.itemTemplate) {
    player.inventory.push({
      templateId: baseProtoId,
      keywords: recipe.itemTemplate.keywords,
      shortDesc: recipe.itemTemplate.shortDesc,
      longDesc: recipe.itemTemplate.longDesc,
      itemType: recipe.itemTemplate.itemType,
      wearSlot: recipe.itemTemplate.wearSlot,
      properties: { ...recipe.itemTemplate.properties },
    });
    player.session.sendLine(`{G*** You craft ${recipe.itemTemplate.shortDesc}! ***{x`);
  }

  const diff = getRecipeDifficultyColor(profEntry.skill, recipe);
  trySkillUpWowProf(player, recipe.profession, diff.skillUpChance);
  await PlayerPersistence.savePlayer(player);
  return true;
}
export function registerProfessionCommands(registry: CommandRegistry): void {
  registry.register(
    'learn',
    async (player, args) => {
      const kw = args.trim().toLowerCase();
      if (!kw) {
        player.session.sendLine('Learn which schematic, plans, recipe, or pattern scroll in your inventory?');
        return;
      }

      const cleanStr = (s: string) => s.replace(/\{[a-zA-Z]/g, '').toLowerCase();
      const found =
        findInventoryItemWithIndex(player, kw) ??
        (() => {
          const idx = player.inventory.findIndex((it) => cleanStr(it.shortDesc).includes(kw));
          return idx === -1 ? undefined : { item: player.inventory[idx], index: idx };
        })();
      if (!found) {
        player.session.sendLine("You aren't carrying any schematic scroll matching that name.");
        return;
      }

      const { item: scroll, index: idx } = found;
      const recipeKey =
        typeof scroll.properties.wowRecipeKey === 'string' ? scroll.properties.wowRecipeKey : '';
      const recipe = WOW_RECIPES[recipeKey];
      if (!recipe) {
        player.session.sendLine('That item is not a readable profession schematic.');
        return;
      }

      const profDef = WOW_PROFESSIONS[recipe.profession];
      const state = getPlayerWowProfessions(player);
      const profEntry =
        profDef.category === 'SECONDARY'
          ? state.secondary[recipe.profession as WowSecondaryProfession]
          : state.primary[recipe.profession as WowPrimaryProfession];

      if (!profEntry) {
        player.session.sendLine(
          `{RYou must learn ${profDef.name} (\`learnprof ${profDef.name.toLowerCase()}\`) before studying ${scroll.shortDesc}.{x`,
        );
        return;
      }

      if (player.knownRecipes.has(recipe.key)) {
        player.session.sendLine(`You already know '${recipe.name}'!`);
        return;
      }

      player.inventory.splice(idx, 1);
      player.knownRecipes.add(recipe.key);
      await PlayerPersistence.savePlayer(player);
      player.session.sendLine(
        `\r\n{M*** You study ${scroll.shortDesc} and permanently unlock '${recipe.name}' (${profDef.name} ${recipe.minSkill})! ***{x`,
      );
    },
    ['studyrecipe'],
    {
      category: 'Crafting',
      usage: 'learn <scrollKeyword>',
      description:
        'Studies an ultra-rare boss-dropped schematic scroll to permanently unlock its Grand Master recipe.',
    },
  );

  registry.register(
    'professions',
    (player) => {
      const state = getPlayerWowProfessions(player);
      const primaryEntries = Object.entries(state.primary) as Array<
        [WowPrimaryProfession, { skill: number; maxSkill: number }]
      >;
      const secondaryEntries = Object.entries(state.secondary) as Array<
        [WowSecondaryProfession, { skill: number; maxSkill: number }]
      >;

      player.session.sendLine('\r\n{Y=== Professions & Trade Skills (WoW 1-450 System) ==={x');
      player.session.sendLine(
        `  {CPrimary Professions (${primaryEntries.length}/${MAX_PRIMARY_PROFESSIONS} Slots):{x`,
      );
      if (primaryEntries.length === 0) {
        player.session.sendLine(
          '    {DNone learned yet. Type `learnprof <name>` at Town Square or a Forge/Lab.{x',
        );
      } else {
        for (const [id, data] of primaryEntries) {
          const info = WOW_PROFESSIONS[id];
          const rank = getRankTitleForCap(data.maxSkill);
          player.session.sendLine(
            `    - {W${info.name.padEnd(16)}{x [{G${rank}{x] Skill: {Y${data.skill}/${data.maxSkill}{x — ${info.summary}`,
          );
        }
      }

      player.session.sendLine('\r\n  {CSecondary Professions (Unlimited):{x');
      if (secondaryEntries.length === 0) {
        player.session.sendLine(
          '    {DNone learned yet. Learn Cooking, First Aid, and Fishing with `learnprof <name>`.{x',
        );
      } else {
        for (const [id, data] of secondaryEntries) {
          const info = WOW_PROFESSIONS[id];
          const rank = getRankTitleForCap(data.maxSkill);
          player.session.sendLine(
            `    - {W${info.name.padEnd(16)}{x [{G${rank}{x] Skill: {Y${data.skill}/${data.maxSkill}{x — ${info.summary}`,
          );
        }
      }

      player.session.sendLine(
        '\r\n{DCommands: `learnprof <name>` | `trainprof <name>` | `unlearn <name>` | `craft [prof] [recipe]` | `mine` | `herb` | `skin` | `fish` | `cook` | `bandage`{x',
      );
    },
    ['tradeskills', 'profession', 'prof'],
    {
      category: 'Crafting',
      usage: 'professions',
      description: 'Displays your 2 Primary Professions, Secondary Professions, and WoW 1-450 skill ranks.',
    },
  );

  registry.register(
    'learnprof',
    async (player, args, world) => {
      const raw = args.trim().toUpperCase().replace(/\s+/g, '_');
      if (!raw) {
        player.session.sendLine(
          `Available Professions: ${Object.values(WOW_PROFESSIONS)
            .map((p) => p.name)
            .join(', ')}`,
        );
        return;
      }
      if (!isAtTrainerOrStation(player, world)) {
        player.session.sendLine('Visit Town Square (#1) or a Forge/Alchemy Hall to train professions.');
        return;
      }

      const def = WOW_PROFESSIONS[raw as WowProfessionId];
      if (!def) {
        player.session.sendLine(
          `{RUnknown profession '${args.trim()}'. Type \`learnprof\` to see all 13 professions.{x`,
        );
        return;
      }

      const state = getPlayerWowProfessions(player);
      if (def.category === 'SECONDARY') {
        const secKey = def.id as WowSecondaryProfession;
        if (state.secondary[secKey]) {
          player.session.sendLine(
            `You already know ${def.name}! Use \`trainprof ${def.name.toLowerCase()}\` to raise your rank cap.`,
          );
          return;
        }
        if (player.gold < 25) {
          player.session.sendLine('{RApprentice training costs 25 gold.{x');
          return;
        }
        player.gold -= 25;
        state.secondary[secKey] = { skill: 1, maxSkill: 75 };
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(`{G*** You have learned Apprentice ${def.name} (1/75)! ***{x`);
        return;
      }

      const priKey = def.id as WowPrimaryProfession;
      if (state.primary[priKey]) {
        player.session.sendLine(`You already know ${def.name}!`);
        return;
      }
      if (Object.keys(state.primary).length >= MAX_PRIMARY_PROFESSIONS) {
        player.session.sendLine(
          `{RYou already have ${MAX_PRIMARY_PROFESSIONS} Primary Professions! Use \`unlearn <name>\` first.{x`,
        );
        return;
      }
      if (player.gold < 25) {
        player.session.sendLine('{RApprentice training costs 25 gold.{x');
        return;
      }

      player.gold -= 25;
      state.primary[priKey] = { skill: 1, maxSkill: 75 };
      await PlayerPersistence.savePlayer(player);
      player.session.sendLine(`{G*** You have learned Apprentice ${def.name} (1/75)! ***{x`);
    },
    [],
    {
      category: 'Crafting',
      usage: 'learnprof <professionName>',
      description: 'Learns up to 2 Primary Professions or any Secondary Profession at a trainer.',
    },
  );

  registry.register(
    'trainprof',
    async (player, args, world) => {
      const raw = args.trim().toUpperCase().replace(/\s+/g, '_');
      if (!raw || !(raw in WOW_PROFESSIONS)) {
        player.session.sendLine(
          'Usage: `trainprof <professionName>` (at Town Square or a Forge/Alchemy Hall)',
        );
        return;
      }
      if (!isAtTrainerOrStation(player, world)) {
        player.session.sendLine(
          'Visit Town Square (#1) or a Forge/Alchemy Hall to advance your profession rank.',
        );
        return;
      }

      const def = WOW_PROFESSIONS[raw as WowProfessionId];
      const state = getPlayerWowProfessions(player);
      const entry =
        def.category === 'SECONDARY'
          ? state.secondary[def.id as WowSecondaryProfession]
          : state.primary[def.id as WowPrimaryProfession];

      if (!entry) {
        player.session.sendLine(
          `You haven't learned ${def.name} yet. Use \`learnprof ${def.name.toLowerCase()}\`.`,
        );
        return;
      }

      const nextTier = WOW_RANK_TIERS.find((t) => t.cap > entry.maxSkill);
      if (!nextTier) {
        player.session.sendLine(
          `{YYou have already reached Grand Master ${def.name} (${entry.skill}/450)!{x`,
        );
        return;
      }
      const reqSkill = entry.maxSkill - 25;
      if (entry.skill < reqSkill) {
        player.session.sendLine(
          `{RYou need at least ${reqSkill} skill in ${def.name} before training ${nextTier.rankName} (currently ${entry.skill}).{x`,
        );
        return;
      }
      if (player.level < nextTier.requiredPlayerLevel) {
        player.session.sendLine(
          `{R${nextTier.rankName} ${def.name} requires character Level ${nextTier.requiredPlayerLevel}.{x`,
        );
        return;
      }
      if (player.gold < nextTier.trainCostGold) {
        player.session.sendLine(
          `{RTraining ${nextTier.rankName} ${def.name} costs ${nextTier.trainCostGold} gold (you have ${player.gold}g).{x`,
        );
        return;
      }

      player.gold -= nextTier.trainCostGold;
      entry.maxSkill = nextTier.cap;
      await PlayerPersistence.savePlayer(player);
      player.session.sendLine(
        `{G*** You have trained ${nextTier.rankName} ${def.name} (New Skill Cap: ${entry.maxSkill})! ***{x`,
      );
    },
    [],
    {
      category: 'Crafting',
      usage: 'trainprof <professionName>',
      description:
        'Promotes your profession rank cap (Apprentice -> Journeyman -> Expert -> Artisan -> Master -> Grand Master).',
    },
  );

  registry.register(
    'unlearn',
    async (player, args) => {
      const raw = args.trim().toUpperCase().replace(/\s+/g, '_');
      const def = WOW_PROFESSIONS[raw as WowProfessionId];
      if (!def) {
        player.session.sendLine('Usage: `unlearn <professionName>`');
        return;
      }
      const state = getPlayerWowProfessions(player);
      if (def.category === 'SECONDARY') {
        delete state.secondary[def.id as WowSecondaryProfession];
      } else {
        delete state.primary[def.id as WowPrimaryProfession];
      }
      await PlayerPersistence.savePlayer(player);
      player.session.sendLine(`{YYou have unlearned ${def.name}.{x`);
    },
    [],
    {
      category: 'Crafting',
      usage: 'unlearn <professionName>',
      description: 'Forgets a profession to free up one of your 2 Primary Profession slots.',
    },
  );
  registry.register(
    'materials',
    (player) => {
      player.session.sendLine('\r\n{Y=== Crafting Material & Reagent Pouch ==={x');
      if (player.materials.size === 0) {
        player.session.sendLine(
          '  {DYour material pouch is empty. Gather nodes (`mine`, `herb`, `skin`, `fish`), `disenchant` gear, or defeat monsters.{x',
        );
        return;
      }

      for (const [key, qty] of player.materials.entries()) {
        if (qty <= 0) continue;
        const def = MATERIALS[key];
        const name = def?.name ?? key;
        const rarityColor = def?.rarity === 'EPIC' ? '{M' : def?.rarity === 'RARE' ? '{C' : '{W';
        const desc = def?.description ? ` {D— ${def.description}{x` : '';
        player.session.sendLine(
          `  ${rarityColor}${String(qty).padStart(3)}x{x ${rarityColor}${name.padEnd(24)}{x (${key})${desc}`,
        );
      }
    },
    ['mats', 'pouch', 'reagents'],
    {
      category: 'Crafting',
      usage: 'materials',
      description:
        'Lists all gathered ores, herbs, leather, fish, dust, shards, and gems in your material pouch.',
    },
  );

  registry.register(
    'mine',
    async (player, _args, world) => {
      const mining = getPlayerWowProfessions(player).primary.MINING;
      if (!mining) {
        player.session.sendLine('{RYou must learn Mining (learnprof mining) before mining ore veins.{x');
        return;
      }
      const room = world.rooms.get(player.roomId);
      if (!room) return;
      const harvested = ResourceNodeManager.consumeNode(room, 'MINING');
      if (!harvested) {
        player.session.sendLine(
          '{YThere is no unmined ore vein here. Look for gleaming veins in mountains, caverns, mines, and ridges.{x',
        );
        return;
      }
      if (player.moves < 5) {
        ResourceNodeManager.spawnNodeInRoom(room, world, 'MINING');
        player.session.sendLine('{YYou are too exhausted to mine (requires 5 moves).{x');
        return;
      }
      player.moves -= 5;
      room.broadcast(
        `${player.name} swings a pickaxe into the ore vein, breaking loose raw ore!`,
        player.characterId,
      );
      grantMaterial(player, 'iron_ingot', 1 + Math.floor(mining.skill / 150));
      if ((harvested.isHighTier || mining.skill >= 125) && Math.random() < 0.55) {
        grantMaterial(player, 'mithril_bar', 1);
      }
      if (Math.random() < 0.4) grantMaterial(player, 'rough_gem', 1);
      trySkillUpWowProf(player, 'MINING', mining.skill < 250 ? 0.8 : 0.45);
      await PlayerPersistence.savePlayer(player);
    },
    [],
    {
      category: 'Crafting',
      usage: 'mine',
      description: 'Mines an ore vein present in the room using your Mining skill.',
    },
  );

  registry.register(
    'herb',
    async (player, _args, world) => {
      const herbalism = getPlayerWowProfessions(player).primary.HERBALISM;
      if (!herbalism) {
        player.session.sendLine(
          '{RYou must learn Herbalism (learnprof herbalism) before harvesting herbs.{x',
        );
        return;
      }
      const room = world.rooms.get(player.roomId);
      if (!room) return;
      const harvested = ResourceNodeManager.consumeNode(room, 'HERBALISM');
      if (!harvested) {
        player.session.sendLine(
          '{YThere are no harvestable herbs growing here. Look for blooming herb nodes in forests, groves, meadows, and fens.{x',
        );
        return;
      }
      if (player.moves < 5) {
        ResourceNodeManager.spawnNodeInRoom(room, world, 'HERBALISM');
        player.session.sendLine('{YYou are too exhausted to gather herbs (requires 5 moves).{x');
        return;
      }
      player.moves -= 5;
      room.broadcast(`${player.name} carefully harvests fresh herbs from the ground.`, player.characterId);
      grantMaterial(player, 'wild_herb', 1 + Math.floor(herbalism.skill / 150));
      if ((harvested.isHighTier || herbalism.skill >= 175) && Math.random() < 0.45) {
        grantMaterial(player, 'black_lotus', 1);
      }
      trySkillUpWowProf(player, 'HERBALISM', herbalism.skill < 250 ? 0.8 : 0.45);
      await PlayerPersistence.savePlayer(player);
    },
    [],
    {
      category: 'Crafting',
      usage: 'herb',
      description: 'Harvests a blooming herb node present in the room using your Herbalism skill.',
    },
  );

  registry.register(
    'skin',
    async (player, _args, world) => {
      const state = getPlayerWowProfessions(player);
      const skinning = state.primary.SKINNING;
      if (!skinning) {
        player.session.sendLine(
          '{RYou must learn Skinning (`learnprof skinning`) before skinning corpses.{x',
        );
        return;
      }
      const room = world.rooms.get(player.roomId);
      if (!room) return;
      const corpseIdx = room.items.findIndex((it) => it.keywords.toLowerCase().includes('corpse'));
      if (corpseIdx === -1) {
        player.session.sendLine('There is no corpse here to skin.');
        return;
      }
      const corpse = room.items[corpseIdx];
      if (corpse.properties.skinned) {
        player.session.sendLine('That corpse has already been skinned.');
        return;
      }
      corpse.properties.skinned = true;
      grantMaterial(player, 'rugged_leather', 1 + Math.floor(skinning.skill / 150));
      if (skinning.skill >= 150 && Math.random() < 0.4) {
        grantMaterial(player, 'wyrm_scale', 1);
      }
      trySkillUpWowProf(player, 'SKINNING', skinning.skill < 250 ? 0.8 : 0.45);
      await PlayerPersistence.savePlayer(player);
    },
    [],
    {
      category: 'Crafting',
      usage: 'skin',
      description: 'Skins a slain creature corpse for leather hides and wyrm scales.',
    },
  );

  registry.register(
    'fish',
    async (player, _args, world) => {
      const state = getPlayerWowProfessions(player);
      const fishing = state.secondary.FISHING;
      if (!fishing) {
        player.session.sendLine('{RYou must learn Fishing (`learnprof fishing`) before casting a line.{x');
        return;
      }
      const room = world.rooms.get(player.roomId);
      if (!room) return;
      const hasWater = ResourceNodeManager.isFishableRoom(room);
      if (!hasWater) {
        player.session.sendLine('You need to be near a river, lake, dock, fen, or body of water to fish.');
        return;
      }
      if (player.moves < 4) {
        player.session.sendLine('{YYou are too tired to fish (requires 4 moves).{x');
        return;
      }
      player.moves -= 4;
      grantMaterial(player, 'raw_fish', 1);
      if (Math.random() < 0.15) {
        const bonusGold = 15 + Math.floor(fishing.skill * 0.5);
        player.gold += bonusGold;
        player.session.sendLine(`{Y[Fishing] You reel up a sunken lockbox containing ${bonusGold} gold!{x`);
      }
      trySkillUpWowProf(player, 'FISHING', 0.75);
      await PlayerPersistence.savePlayer(player);
    },
    [],
    {
      category: 'Crafting',
      usage: 'fish',
      description: 'Casts a fishing line in water rooms to catch fish and sunken treasure.',
    },
  );

  registry.register(
    'cook',
    async (player, args, world) => {
      const recipeKey = args.trim().toLowerCase() || 'cook_dragonbreath_chili';
      await registry.execute(player, `craft ${recipeKey}`, world);
    },
    [],
    {
      category: 'Crafting',
      usage: 'cook [recipeKey]',
      description: 'Cooks hearty meals using your Cooking secondary skill.',
    },
  );

  registry.register(
    'bandage',
    async (player, args, world) => {
      const recipeKey = args.trim().toLowerCase() || 'fa_heavy_runecloth_bandage';
      await registry.execute(player, `craft ${recipeKey}`, world);
    },
    ['firstaid'],
    {
      category: 'Crafting',
      usage: 'bandage [recipeKey]',
      description: 'Applies crafted bandages using your First Aid secondary skill.',
    },
  );
  registry.register(
    'setprof',
    async (player, args, world) => {
      if (player.role !== 'ADMIN') {
        player.session.sendLine('{ROnly Admins can use `setprof`.{x');
        return;
      }

      const tokens = args.trim().split(/\s+/).filter(Boolean);
      if (tokens.length === 0) {
        player.session.sendLine(
          'Usage: `setprof all [1-450]` | `setprof <profession> <1-450>` | `setprof <player> <profession|all> [1-450]`',
        );
        return;
      }

      // Resolve target player (defaults to self if first token is 'all' or a profession name)
      let target = player;
      let restTokens = tokens;
      const firstUpper = tokens[0].toUpperCase().replace(/\s+/g, '_');
      if (firstUpper !== 'ALL' && firstUpper !== 'CLEARRECIPES' && !(firstUpper in WOW_PROFESSIONS)) {
        const targetQuery = tokens[0].toLowerCase();
        const onlinePlayers = Array.from(world.players.values());
        const foundTarget =
          onlinePlayers.find((p) => p.name.toLowerCase() === targetQuery) ??
          onlinePlayers.find((p) => p.name.toLowerCase().startsWith(targetQuery));
        if (!foundTarget) {
          player.session.sendLine(`Player '${tokens[0]}' is not online.`);
          return;
        }
        target = foundTarget;
        restTokens = tokens.slice(1);
      }

      if (restTokens.length === 0) {
        player.session.sendLine('Specify `all [1-450]` or `<professionName> <1-450>`.');
        return;
      }
      if (restTokens[0].toLowerCase() === 'clearrecipes') {
        target.knownRecipes.clear();
        await PlayerPersistence.savePlayer(target);
        player.session.sendLine(`{Y[Admin] Cleared all learned boss-drop recipes on ${target.name}.{x`);
        return;
      }

      const profToken = restTokens[0].toUpperCase().replace(/\s+/g, '_');
      const rawSkill = restTokens[1] ? Number.parseInt(restTokens[1], 10) : 450;
      if (Number.isNaN(rawSkill) || rawSkill < 1 || rawSkill > 450) {
        player.session.sendLine('{RSkill level must be between 1 and 450.{x');
        return;
      }

      const capForSkill = WOW_RANK_TIERS.find((t) => t.cap >= rawSkill)?.cap ?? 450;
      const targetState = getPlayerWowProfessions(target);

      // `setprof [target] all [skill]` -> ONLY allowed if target is an ADMIN
      if (profToken === 'ALL') {
        if (target.role !== 'ADMIN') {
          player.session.sendLine(
            `{RRule Violation: Only ADMIN characters can hold all professions (${target.name} is ${target.role}). Standard players are limited to ${MAX_PRIMARY_PROFESSIONS} Primary Professions.{x`,
          );
          return;
        }

        for (const def of Object.values(WOW_PROFESSIONS)) {
          if (def.category === 'SECONDARY') {
            targetState.secondary[def.id as WowSecondaryProfession] = {
              skill: rawSkill,
              maxSkill: capForSkill,
            };
          } else {
            targetState.primary[def.id as WowPrimaryProfession] = {
              skill: rawSkill,
              maxSkill: capForSkill,
            };
          }
        }
        await PlayerPersistence.savePlayer(target);
        player.session.sendLine(
          `{G[Admin] Set ALL 13 Primary & Secondary professions on ${target.name} to ${rawSkill}/${capForSkill}!{x`,
        );
        if (target.characterId !== player.characterId) {
          target.session.sendLine(
            `{G[Admin] ${player.name} unlocked all professions on your Admin character at ${rawSkill}/${capForSkill}!{x`,
          );
        }
        return;
      }

      const def = WOW_PROFESSIONS[profToken as WowProfessionId];
      if (!def) {
        player.session.sendLine(`{RUnknown profession '${restTokens[0]}'.{x`);
        return;
      }

      if (def.category === 'SECONDARY') {
        targetState.secondary[def.id as WowSecondaryProfession] = {
          skill: rawSkill,
          maxSkill: capForSkill,
        };
      } else {
        const priKey = def.id as WowPrimaryProfession;
        const alreadyKnown = Boolean(targetState.primary[priKey]);
        if (
          !alreadyKnown &&
          target.role !== 'ADMIN' &&
          Object.keys(targetState.primary).length >= MAX_PRIMARY_PROFESSIONS
        ) {
          player.session.sendLine(
            `{RRule Violation: ${target.name} already has ${MAX_PRIMARY_PROFESSIONS} Primary Professions (${Object.keys(targetState.primary).join(', ')}). They must \`unlearn\` one first.{x`,
          );
          return;
        }
        targetState.primary[priKey] = {
          skill: rawSkill,
          maxSkill: capForSkill,
        };
      }

      await PlayerPersistence.savePlayer(target);
      player.session.sendLine(`{G[Admin] Set ${def.name} on ${target.name} to ${rawSkill}/${capForSkill}.{x`);
      if (target.characterId !== player.characterId) {
        target.session.sendLine(
          `{G[Admin] ${player.name} set your ${def.name} skill to ${rawSkill}/${capForSkill}!{x`,
        );
      }
    },
    [],
    {
      category: 'OLC / Admin',
      builderOnly: true,
      usage: 'setprof all [1-450] | setprof <player> <profession|all> [1-450]',
      description:
        'Admin tool to set profession skills. Allows unlocking all professions on ADMIN characters while enforcing standard 2-primary rules on players.',
    },
  );
}
