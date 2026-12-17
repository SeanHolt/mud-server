import type { LivePlayer } from '../world/Entities.js';
import type { RecipeRecord } from '../world/World.js';
import type { CommandRegistry } from './CommandRegistry.js';

const roomGatherCooldowns: Map<number, number> = new Map();

function hasIngredients(player: LivePlayer, recipe: RecipeRecord): boolean {
  for (const req of recipe.ingredients) {
    const owned = player.inventory.filter((i) => i.templateId === req.itemTemplateId).length;
    if (owned < req.count) return false;
  }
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

  registry.register('craft', (player, args, world) => {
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
    ['mine', 'forage'],
  );
}
