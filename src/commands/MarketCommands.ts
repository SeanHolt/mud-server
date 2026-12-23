import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { itemTemplates, marketListings } from '../db/schema.js';
import { FeatureFlags } from '../engine/FeatureFlags.js';
import type { LivePlayer } from '../world/Entities.js';
import { getItemSockets } from '../world/GemAndEnchantSystem.js';
import type { World } from '../world/World.js';
import type { CommandRegistry } from './CommandRegistry.js';

function isAtMarket(player: LivePlayer, world: World): boolean {
  if (!FeatureFlags.isEnabled('MARKET')) {
    player.session.sendLine('{YThe Grand Bazaar is temporarily closed by administrators.{x');
    return false;
  }
  const room = world.rooms.get(player.roomId);
  if (!room) return false;
  // Town Square (#1), BANK, INN, or MARKET rooms allow bazaar access
  if (
    room.id === 1 ||
    room.flags.includes('MARKET') ||
    room.flags.includes('BANK') ||
    room.flags.includes('INN')
  ) {
    return true;
  }
  player.session.sendLine('You must visit Town Square, a Market, Bank, or Inn to access the Bazaar.');
  return false;
}

export function registerMarketCommands(registry: CommandRegistry): void {
  registry.register(
    'consign',
    async (player, args, world) => {
      if (!isAtMarket(player, world)) return;

      const parts = args.trim().split(/\s+/);
      if (parts.length < 2) {
        player.session.sendLine('Usage: consign <itemKeyword> <goldPrice>');
        return;
      }

      const price = Number.parseInt(parts[parts.length - 1], 10);
      const itemKw = parts.slice(0, -1).join(' ').toLowerCase();

      if (Number.isNaN(price) || price < 1 || price > 1_000_000) {
        player.session.sendLine('Price must be between 1 and 1,000,000 gold.');
        return;
      }

      const item = player.inventory.find((i) =>
        i.keywords
          .toLowerCase()
          .split(/\s+/)
          .some((k) => k.startsWith(itemKw)),
      );
      if (!item) {
        player.session.sendLine("You aren't carrying that item.");
        return;
      }
      if (item.properties.bound) {
        player.session.sendLine(
          `{R${item.shortDesc} is soulbound to you and cannot be sold on the Bazaar.{x`,
        );
        return;
      }

      player.inventory = player.inventory.filter((i) => i !== item);
      const [listing] = await db
        .insert(marketListings)
        .values({
          sellerCharacterId: player.characterId,
          sellerName: player.name,
          templateId: item.templateId,
          customName: item.shortDesc,
          overrides: {
            ...item.properties,
            customKeywords: item.keywords,
            customLongDesc: item.longDesc,
          },
          price,
          status: 'ACTIVE',
        })
        .returning();

      player.session.sendLine(
        `{G[Bazaar] Listed ${item.shortDesc} for ${price} gold (Listing #${listing.id}).{x`,
      );
    },
    ['auction'],
    { category: 'Shops' },
  );

  registry.register(
    'market',
    async (player, args, world) => {
      if (!isAtMarket(player, world)) return;

      const [subCmd, arg] = args.trim().split(/\s+/);
      const action = (subCmd || 'list').toLowerCase();

      if (action === 'list') {
        const rows = await db
          .select({ listing: marketListings, template: itemTemplates })
          .from(marketListings)
          .innerJoin(itemTemplates, eq(marketListings.templateId, itemTemplates.id))
          .where(eq(marketListings.status, 'ACTIVE'));

        player.session.sendLine('\r\n{Y=== Grand Bazaar Consignment Listings ==={x');
        if (rows.length === 0) {
          player.session.sendLine('  No player items are currently listed for sale.');
          return;
        }

        for (const { listing, template } of rows) {
          const name = listing.customName ?? template.shortDesc;
          player.session.sendLine(
            `  [{G#${listing.id}{x] ${name.padEnd(32)} | {Y${String(listing.price).padStart(6)}g{x | Seller: {W${listing.sellerName}{x`,
          );
        }
        player.session.sendLine(
          '\r\nUse `market identify <id>` to inspect stats, `market buy <id>` to purchase, `market cancel <id>` to delist, or `collect` to claim gold.',
        );
        return;
      }

      if (action === 'identify' || action === 'inspect' || action === 'info' || action === 'examine') {
        const id = Number.parseInt(arg ?? '', 10);
        if (Number.isNaN(id)) {
          return player.session.sendLine('Usage: market identify <listingId>');
        }

        const [found] = await db
          .select({ listing: marketListings, template: itemTemplates })
          .from(marketListings)
          .innerJoin(itemTemplates, eq(marketListings.templateId, itemTemplates.id))
          .where(and(eq(marketListings.id, id), eq(marketListings.status, 'ACTIVE')));

        if (!found) {
          return player.session.sendLine('That listing is no longer available.');
        }

        const mergedProps: Record<string, unknown> = {
          ...found.template.properties,
          ...found.listing.overrides,
        };
        const previewItem = {
          templateId: found.template.id,
          keywords: found.template.keywords,
          shortDesc: found.listing.customName ?? found.template.shortDesc,
          longDesc: found.template.longDesc,
          itemType: found.template.itemType,
          wearSlot: found.template.wearSlot,
          setName: found.template.setName,
          properties: mergedProps,
        };

        const minLvl = typeof mergedProps.minLevel === 'number' ? mergedProps.minLevel : 1;
        const enchantLvl = typeof mergedProps.enchantLevel === 'number' ? mergedProps.enchantLevel : 0;
        const { socketCount, socketedGems } = getItemSockets(previewItem);

        player.session.sendLine(`\r\n{Y=== Bazaar Listing #${found.listing.id} — Item Inspection ==={x`);
        player.session.sendLine(`  {WItem       :{x ${previewItem.shortDesc}`);
        player.session.sendLine(
          `  {WSeller     :{x {W${found.listing.sellerName}{x  |  {WPrice:{x {Y${found.listing.price} gold{x`,
        );
        player.session.sendLine(
          `  {WType / Slot:{x {C${previewItem.itemType}{x (${previewItem.wearSlot ?? 'NONE'})  |  {WMin Level:{x ${minLvl}`,
        );
        if (previewItem.setName) {
          player.session.sendLine(`  {WEquip Set  :{x {M${previewItem.setName}{x`);
        }
        if (typeof mergedProps.transmogLabel === 'string') {
          player.session.sendLine(
            `  {WTransmog   :{x {M${mergedProps.transmogLabel}{x (Base: ${String(mergedProps.baseShortDesc ?? found.template.shortDesc)})`,
          );
        }
        if (enchantLvl > 0) {
          player.session.sendLine(`  {WEnchantment:{x {M+${enchantLvl} Arcane Infusion{x`);
        }

        const statKeys: Array<[string, string]> = [
          ['damageDice', 'Damage Dice'],
          ['ac', 'Armor Class'],
          ['hitroll', 'Hitroll'],
          ['damroll', 'Damroll'],
          ['str', 'STR'],
          ['dex', 'DEX'],
          ['con', 'CON'],
          ['int', 'INT'],
          ['wis', 'WIS'],
          ['maxHp', 'Max HP'],
          ['maxMana', 'Max Mana'],
          ['healHp', 'Restores HP'],
          ['healMana', 'Restores Mana'],
          ['capacity', 'Bag Capacity'],
        ];
        const statParts: string[] = [];
        for (const [k, label] of statKeys) {
          const val = mergedProps[k];
          if (typeof val === 'number' && val !== 0) {
            statParts.push(`${label}: ${val > 0 ? `+${val}` : val}`);
          } else if (typeof val === 'string' && val.length > 0) {
            statParts.push(`${label}: ${val}`);
          }
        }
        if (statParts.length > 0) {
          player.session.sendLine(`  {WStats      :{x {G${statParts.join(', ')}{x`);
        }

        if (typeof mergedProps.wearSpell === 'string') {
          player.session.sendLine(`  {WWear Spell :{x {C${mergedProps.wearSpell}{x`);
        }
        if (Array.isArray(mergedProps.wearAffects) && mergedProps.wearAffects.length > 0) {
          player.session.sendLine(
            `  {WWear Aura  :{x {C${(mergedProps.wearAffects as string[]).join(', ')}{x`,
          );
        }
        if (typeof mergedProps.procSpell === 'string') {
          const chance = typeof mergedProps.procChance === 'number' ? mergedProps.procChance : 15;
          player.session.sendLine(`  {WWeapon Proc:{x {R${mergedProps.procSpell}{x (${chance}% on hit)`);
        }
        if (mergedProps.isSocketGem) {
          const reqItemLvl =
            typeof mergedProps.requiredItemLevel === 'number' ? mergedProps.requiredItemLevel : 1;
          player.session.sendLine(
            `  {WSocket Gem :{x {M${String(mergedProps.gemQuality ?? 'CHIPPED')}{x (Requires Item Level ${reqItemLvl}+)`,
          );
        }
        if (socketCount > 0) {
          const gemNames = socketedGems.length > 0 ? socketedGems.map((g) => g.name).join(', ') : 'Empty';
          player.session.sendLine(
            `  {WSockets    :{x ${socketedGems.length}/${socketCount} filled [${gemNames}]`,
          );
        }

        player.session.sendLine(`  {WDescription:{x ${previewItem.longDesc}`);
        player.session.sendLine(
          `\r\n{DType \`market buy ${found.listing.id}\` to purchase this item for ${found.listing.price} gold.{x`,
        );
        return;
      }

      if (action === 'buy') {
        const id = Number.parseInt(arg ?? '', 10);
        if (Number.isNaN(id)) return player.session.sendLine('Usage: market buy <listingId>');

        const [found] = await db
          .select({ listing: marketListings, template: itemTemplates })
          .from(marketListings)
          .innerJoin(itemTemplates, eq(marketListings.templateId, itemTemplates.id))
          .where(and(eq(marketListings.id, id), eq(marketListings.status, 'ACTIVE')));

        if (!found) return player.session.sendLine('That listing is no longer available.');
        if (found.listing.sellerCharacterId === player.characterId) {
          return player.session.sendLine('Use `market cancel <id>` to reclaim your own listing.');
        }
        if (player.gold < found.listing.price) {
          return player.session.sendLine(
            `{RYou need ${found.listing.price} gold, but only have ${player.gold}.{x`,
          );
        }

        player.gold -= found.listing.price;
        await db.update(marketListings).set({ status: 'SOLD' }).where(eq(marketListings.id, id));

        const boughtOverrides = found.listing.overrides as Record<string, unknown>;
        const boughtKeywords =
          typeof boughtOverrides.customKeywords === 'string' && boughtOverrides.customKeywords.length > 0
            ? boughtOverrides.customKeywords
            : found.template.keywords;
        const boughtLongDesc =
          typeof boughtOverrides.customLongDesc === 'string' && boughtOverrides.customLongDesc.length > 0
            ? boughtOverrides.customLongDesc
            : found.template.longDesc;

        player.inventory.push({
          templateId: found.template.id,
          keywords: boughtKeywords,
          shortDesc: found.listing.customName ?? found.template.shortDesc,
          longDesc: boughtLongDesc,
          itemType: found.template.itemType,
          wearSlot: found.template.wearSlot,
          properties: { ...found.template.properties, ...boughtOverrides },
        });

        player.session.sendLine(
          `{G[Bazaar] Purchased ${found.listing.customName ?? found.template.shortDesc} for ${found.listing.price} gold!{x`,
        );

        const onlineSeller = Array.from(world.players.values()).find(
          (p) => p.characterId === found.listing.sellerCharacterId,
        );
        if (onlineSeller) {
          onlineSeller.session.sendLine(
            `\r\n{Y[Bazaar] Your ${found.listing.customName ?? found.template.shortDesc} sold for ${found.listing.price} gold! Use 'collect' to claim it.{x`,
          );
        }
        return;
      }

      if (action === 'cancel') {
        const id = Number.parseInt(arg ?? '', 10);
        if (Number.isNaN(id)) return player.session.sendLine('Usage: market cancel <listingId>');

        const [found] = await db
          .select({ listing: marketListings, template: itemTemplates })
          .from(marketListings)
          .innerJoin(itemTemplates, eq(marketListings.templateId, itemTemplates.id))
          .where(and(eq(marketListings.id, id), eq(marketListings.status, 'ACTIVE')));

        if (!found || found.listing.sellerCharacterId !== player.characterId) {
          return player.session.sendLine('You do not have an active listing with that ID.');
        }

        await db.delete(marketListings).where(eq(marketListings.id, id));
        const cancelOverrides = found.listing.overrides as Record<string, unknown>;
        const restoredKeywords =
          typeof cancelOverrides.customKeywords === 'string' && cancelOverrides.customKeywords.length > 0
            ? cancelOverrides.customKeywords
            : found.template.keywords;
        const restoredLongDesc =
          typeof cancelOverrides.customLongDesc === 'string' && cancelOverrides.customLongDesc.length > 0
            ? cancelOverrides.customLongDesc
            : found.template.longDesc;

        player.inventory.push({
          templateId: found.template.id,
          keywords: restoredKeywords,
          shortDesc: found.listing.customName ?? found.template.shortDesc,
          longDesc: restoredLongDesc,
          itemType: found.template.itemType,
          wearSlot: found.template.wearSlot,
          properties: { ...found.template.properties, ...cancelOverrides },
        });
        player.session.sendLine(
          `{YCancelled Listing #${id} and returned ${found.listing.customName ?? found.template.shortDesc} to your inventory.{x`,
        );
        return;
      }

      player.session.sendLine(
        'Usage: market list | market identify <id> | market buy <id> | market cancel <id>',
      );
    },
    ['bazaar'],
    { category: 'Shops' },
  );

  registry.register(
    'collect',
    async (player, _args, world) => {
      if (!isAtMarket(player, world)) return;

      const soldRows = await db
        .select()
        .from(marketListings)
        .where(
          and(eq(marketListings.sellerCharacterId, player.characterId), eq(marketListings.status, 'SOLD')),
        );

      if (soldRows.length === 0) {
        player.session.sendLine('You have no completed bazaar sales waiting to be collected.');
        return;
      }

      let totalGold = 0;
      for (const row of soldRows) {
        totalGold += row.price;
        await db.delete(marketListings).where(eq(marketListings.id, row.id));
      }

      player.gold += totalGold;
      player.session.sendLine(
        `{Y[Bazaar] Collected ${totalGold} gold from ${soldRows.length} completed sale(s)!{x`,
      );
    },
    [],
    { category: 'Shops' },
  );
}
