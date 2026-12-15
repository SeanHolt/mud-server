import { and, eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { workOrders } from "../db/schema.js";
import { PlayerPersistence } from "../db/PlayerPersistence.js";
import { CommandRegistry } from "./CommandRegistry.js";
import { applyUpgradeToItem } from "./ProfessionCommands.js";
import {
  awardProfessionExp,
  GUILD_INFO,
  GUILD_RECIPES,
  isRecipeKnownByPlayer,
  MATERIALS,
} from "../world/ProfessionCatalog.js";
import { LiveItem, LivePlayer } from "../world/Entities.js";
import { World } from "../world/World.js";
import {
  findInventoryItemWithIndex,
  isAtServiceHub,
} from "../world/PlayerUtils.js";

const MAX_ENHANCEMENTS_PER_ITEM = 3;

function isAtWorkOrderBoard(player: LivePlayer, world: World): boolean {
  const room = world.rooms.get(player.roomId);
  if (!room) return false;
  if (
    room.id === 1 ||
    room.flags.includes("SAFE") ||
    room.flags.includes("MARKET") ||
    room.flags.includes("FORGE") ||
    room.flags.includes("ALCHEMY")
  ) {
    return true;
  }
  player.session.sendLine(
    "Visit Town Square (#1), the Bazaar, or a Crafting Hall to use the Work Order Board.",
  );
  return false;
}

export function registerWorkOrderCommands(registry: CommandRegistry): void {
  registry.register(
    "workorder",
    async (player, args, world) => {
      if (!isAtWorkOrderBoard(player, world)) return;

      const parts = args.trim().split(/\s+/).filter(Boolean);
      const action = (parts[0] || "list").toLowerCase();

      if (action === "list") {
        const allOrders = await db.select().from(workOrders);
        const openOrders = allOrders.filter((o) => o.status === "OPEN");
        const readyClaims = allOrders.filter(
          (o) =>
            o.status === "COMPLETED" &&
            o.requesterCharacterId === player.characterId,
        );

        player.session.sendLine(
          "\r\n{Y=== Crafting Guild Commission & Work Order Board ==={x",
        );
        if (readyClaims.length > 0) {
          player.session.sendLine(
            `  {G*** You have ${readyClaims.length} completed work order(s) ready! Type \`workorder claim\` to collect! ***{x\r\n`,
          );
        }

        if (openOrders.length === 0) {
          player.session.sendLine("  No open player work orders right now.");
        } else {
          for (const ord of openOrders) {
            const item = ord.itemPayload as unknown as LiveItem;
            const recipe = GUILD_RECIPES[ord.recipeKey];
            const matText = recipe
              ? Object.entries(recipe.materials)
                  .map(([k, q]) => `${q}x ${MATERIALS[k]?.name ?? k}`)
                  .join(", ")
              : ord.recipeKey;
            player.session.sendLine(
              `  [{W#${ord.id}{x] {C[${ord.profession}]{x ${item.shortDesc} -> {W${recipe?.name ?? ord.recipeKey}{x`,
            );
            player.session.sendLine(
              `        Client: ${ord.requesterName} | Commission Fee: {Y${ord.goldFee}g{x | Mats: ${matText}`,
            );
          }
        }

        player.session.sendLine(
          "\r\nCommands: `workorder post <item> <recipeKey> <goldFee>` | `workorder fulfill <id>` | `workorder claim` | `workorder cancel <id>`",
        );
        return;
      }

      if (action === "post") {
        if (parts.length < 4) {
          player.session.sendLine(
            "Usage: `workorder post <inventoryItemKeyword> <recipeKey> <goldFee>`",
          );
          player.session.sendLine(
            "Tip: Type `workorder recipes` to browse all guild enhancements you can request.",
          );
          return;
        }

        const fee = Number.parseInt(parts[parts.length - 1], 10);
        const recipeKey = parts[parts.length - 2].toLowerCase();
        const itemKw = parts.slice(1, -2).join(" ").toLowerCase();

        if (Number.isNaN(fee) || fee < 50) {
          player.session.sendLine(
            "{RCommission fee must be at least 50 gold.{x",
          );
          return;
        }
        if (player.gold < fee) {
          player.session.sendLine(
            `{RYou do not have ${fee} gold on hand to escrow this commission.{x`,
          );
          return;
        }

        const recipe = GUILD_RECIPES[recipeKey];
        if (!recipe || recipe.upgradeType === "ELIXIR") {
          player.session.sendLine(
            `'${recipeKey}' is not a valid equipment enhancement recipe. Type \`workorder recipes\`.`,
          );
          return;
        }

        const found = findInventoryItemWithIndex(player, itemKw);
        if (!found) {
          player.session.sendLine(
            "You aren't carrying any item matching that name.",
          );
          return;
        }

        const { item, index: itemIdx } = found;

        if (item.itemType !== "WEAPON" && item.itemType !== "ARMOR") {
          player.session.sendLine(
            "Only weapons and armor can be submitted for work orders.",
          );
          return;
        }
        if (item.properties.bound) {
          player.session.sendLine(
            `{R${item.shortDesc} is soulbound and cannot be placed in work-order escrow.{x`,
          );
          return;
        }

        const curEnh =
          typeof item.properties.enhancementCount === "number"
            ? item.properties.enhancementCount
            : 0;
        if (curEnh >= MAX_ENHANCEMENTS_PER_ITEM) {
          player.session.sendLine(
            `{R${item.shortDesc} is already at the maximum +${MAX_ENHANCEMENTS_PER_ITEM} enhancements.{x`,
          );
          return;
        }

        // Escrow item and gold fee
        player.inventory.splice(itemIdx, 1);
        player.gold -= fee;

        const [created] = await db
          .insert(workOrders)
          .values({
            requesterCharacterId: player.characterId,
            requesterName: player.name,
            profession: recipe.profession,
            recipeKey: recipe.key,
            goldFee: fee,
            itemPayload: item as unknown as Record<string, unknown>,
            status: "OPEN",
          })
          .returning();

        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(
          `{G[Work Order #${created.id}] Escrowed ${item.shortDesc} + ${fee}g requesting '${recipe.name}' (${recipe.profession})!{x`,
        );
        return;
      }

      if (action === "cancel") {
        const orderId = Number.parseInt(parts[1] ?? "", 10);
        if (Number.isNaN(orderId)) {
          player.session.sendLine("Usage: `workorder cancel <orderId>`");
          return;
        }

        const [order] = await db
          .select()
          .from(workOrders)
          .where(
            and(
              eq(workOrders.id, orderId),
              eq(workOrders.requesterCharacterId, player.characterId),
            ),
          );

        if (!order) {
          player.session.sendLine(
            `Work order #${orderId} not found under your name.`,
          );
          return;
        }
        if (order.status !== "OPEN") {
          player.session.sendLine(
            "That order has already been completed — use `workorder claim` to collect your upgraded item!",
          );
          return;
        }

        const returnedItem = order.itemPayload as unknown as LiveItem;
        await db.delete(workOrders).where(eq(workOrders.id, order.id));
        player.inventory.push(returnedItem);
        player.gold += order.goldFee;
        await PlayerPersistence.savePlayer(player);

        player.session.sendLine(
          `{Y[Work Order #${order.id}] Cancelled. Returned ${returnedItem.shortDesc} and refunded ${order.goldFee}g.{x`,
        );
        return;
      }

      if (action === "recipes") {
        player.session.sendLine(
          "\r\n{Y=== Available Enhancement Recipes for Work Orders ==={x",
        );
        for (const r of Object.values(GUILD_RECIPES)) {
          if (r.upgradeType === "ELIXIR") continue;
          const mats = Object.entries(r.materials)
            .map(([k, q]) => `${q}x ${MATERIALS[k]?.name ?? k}`)
            .join(", ");
          player.session.sendLine(
            `  {C[${r.profession.padEnd(13)}]{x {W${r.key.padEnd(20)}{x - ${r.description}`,
          );
          player.session.sendLine(
            `                   Crafter Materials: ${mats}`,
          );
        }
        return;
      }

      if (action === "fulfill" || action === "craft") {
        if (!player.profession) {
          player.session.sendLine(
            "You must belong to a Crafting Guild (`guild join <name>`) to fulfill work orders.",
          );
          return;
        }

        const orderId = Number.parseInt(parts[1] ?? "", 10);
        if (Number.isNaN(orderId)) {
          player.session.sendLine("Usage: `workorder fulfill <orderId>`");
          return;
        }

        const [order] = await db
          .select()
          .from(workOrders)
          .where(eq(workOrders.id, orderId));
        if (!order || order.status !== "OPEN") {
          player.session.sendLine(`Open work order #${orderId} not found.`);
          return;
        }
        if (order.requesterCharacterId === player.characterId) {
          player.session.sendLine(
            "You cannot fulfill your own work order — use `enhance` directly instead.",
          );
          return;
        }

        const recipe = GUILD_RECIPES[order.recipeKey];
        if (!recipe || recipe.profession !== player.profession.profession) {
          player.session.sendLine(
            `{RThis order requires ${GUILD_INFO[order.profession as keyof typeof GUILD_INFO]?.title ?? order.profession}.{x`,
          );
          return;
        }
        if (!isRecipeKnownByPlayer(player, recipe)) {
          player.session.sendLine(
            `{RYou do not know '${recipe.name}' or lack rank ${recipe.requiredProfLevel} in ${player.profession.profession}.{x`,
          );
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

        for (const [matKey, reqQty] of Object.entries(recipe.materials)) {
          const next = (player.materials.get(matKey) ?? 0) - reqQty;
          if (next <= 0) player.materials.delete(matKey);
          else player.materials.set(matKey, next);
        }

        const upgradedItem = order.itemPayload as unknown as LiveItem;
        applyUpgradeToItem(upgradedItem, recipe);

        await db
          .update(workOrders)
          .set({
            itemPayload: upgradedItem as unknown as Record<string, unknown>,
            status: "COMPLETED",
            crafterName: player.name,
            completedAt: new Date(),
          })
          .where(eq(workOrders.id, order.id));

        player.gold += order.goldFee;
        awardProfessionExp(player, recipe.expGain + 15);
        await PlayerPersistence.savePlayer(player);

        player.session.sendLine(
          `{G*** Completed Work Order #${order.id} for ${order.requesterName}! You earned ${order.goldFee}g and bonus Profession XP! ***{x`,
        );

        const requesterOnline = world.players.get(order.requesterCharacterId);
        if (requesterOnline) {
          requesterOnline.session.sendLine(
            `\r\n{G[Work Order] ${player.name} has completed your commission (#${order.id}: ${upgradedItem.shortDesc})! Type \`workorder claim\` at Town Square!{x`,
          );
        }
        return;
      }

      if (action === "claim" || action === "collect") {
        const completed = await db
          .select()
          .from(workOrders)
          .where(
            and(
              eq(workOrders.requesterCharacterId, player.characterId),
              eq(workOrders.status, "COMPLETED"),
            ),
          );

        if (completed.length === 0) {
          player.session.sendLine(
            "You have no completed work orders ready to claim.",
          );
          return;
        }

        for (const ord of completed) {
          const item = ord.itemPayload as unknown as LiveItem;
          player.inventory.push(item);
          await db.delete(workOrders).where(eq(workOrders.id, ord.id));
          player.session.sendLine(
            `{G[Claimed] Retrieved ${item.shortDesc} (crafted by ${ord.crafterName ?? "a Guild Master"})!{x`,
          );
        }

        await PlayerPersistence.savePlayer(player);
        return;
      }

      player.session.sendLine(
        "Usage: `workorder list` | `workorder recipes` | `workorder post <item> <recipeKey> <fee>` | `workorder fulfill <id>` | `workorder claim` | `workorder cancel <id>`",
      );
    },
    ["workorders", "commission"],
    { category: "Crafting" },
  );
}
