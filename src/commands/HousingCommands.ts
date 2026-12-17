import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { itemTemplates, playerHouses, storageItems } from '../db/schema.js';
import type { Room } from '../world/Room.js';
import type { CommandRegistry } from './CommandRegistry.js';

function getRoomPrice(room: Room): number {
  const priceFlag = room.flags.find((f) => f.startsWith('PRICE_'));
  return priceFlag ? Number.parseInt(priceFlag.slice(6), 10) : 500;
}

export function registerHousingCommands(registry: CommandRegistry): void {
  registry.register(
    'buyhouse',
    async (player, _args, world) => {
      const room = world.rooms.get(player.roomId);
      if (!room?.flags.includes('FOR_SALE')) {
        player.session.sendLine('This property is not for sale.');
        return;
      }

      const [existing] = await db.select().from(playerHouses).where(eq(playerHouses.roomId, room.id));
      if (existing) {
        player.session.sendLine('This property is already owned.');
        return;
      }

      const price = getRoomPrice(room);
      if (player.gold < price) {
        player.session.sendLine(`{RThis property costs ${price} gold, and you only have ${player.gold}.{x`);
        return;
      }

      player.gold -= price;
      await db.insert(playerHouses).values({
        roomId: room.id,
        ownerCharacterId: player.characterId,
        guests: [],
      });

      player.session.sendLine(`{GCongratulations! You purchased ${room.title} for ${price} gold!{x`);
      player.session.sendLine(
        `Use {Cchest list|put|get{x here to store items, or {Cpermit <name>{x to invite guests.`,
      );
    },
    ['buyproperty'],
  );

  registry.register('permit', async (player, args, world) => {
    if (!args) {
      player.session.sendLine('Usage: permit <characterName>');
      return;
    }

    const room = world.rooms.get(player.roomId);
    if (!room) return;

    const [house] = await db.select().from(playerHouses).where(eq(playerHouses.roomId, room.id));
    if (!house || house.ownerCharacterId !== player.characterId) {
      player.session.sendLine('You do not own this room.');
      return;
    }

    const guestName = args.trim().charAt(0).toUpperCase() + args.trim().slice(1).toLowerCase();
    const isPermitted = house.guests.includes(guestName);
    const updatedGuests = isPermitted
      ? house.guests.filter((g) => g !== guestName)
      : [...house.guests, guestName];

    await db.update(playerHouses).set({ guests: updatedGuests }).where(eq(playerHouses.id, house.id));
    player.session.sendLine(
      isPermitted
        ? `{YRevoked house access for ${guestName}.{x`
        : `{GGranted house access to ${guestName}.{x`,
    );
  });

  registry.register(
    'chest',
    async (player, args, world) => {
      const room = world.rooms.get(player.roomId);
      if (!room) return;

      const [house] = await db.select().from(playerHouses).where(eq(playerHouses.roomId, room.id));
      const isOwner = house?.ownerCharacterId === player.characterId;
      const isPublicStorage = room.flags.includes('INN') || room.flags.includes('BANK');

      if (!isOwner && !isPublicStorage) {
        player.session.sendLine(
          'You can only access your storage chest in your own house, an inn, or a bank.',
        );
        return;
      }

      const [subCmd, ...rest] = args.trim().split(/\s+/);
      const itemKw = rest.join(' ').toLowerCase();

      if (!subCmd || subCmd.toLowerCase() === 'list') {
        const stored = await db
          .select({ row: storageItems, template: itemTemplates })
          .from(storageItems)
          .innerJoin(itemTemplates, eq(storageItems.templateId, itemTemplates.id))
          .where(eq(storageItems.ownerCharacterId, player.characterId));

        player.session.sendLine('\r\n{Y=== Persistent Storage Chest ==={x');
        if (stored.length === 0) {
          player.session.sendLine('  Your chest is empty.');
          return;
        }
        stored.forEach(({ row, template }, idx) => {
          player.session.sendLine(`  [{G${idx + 1}{x] ${row.customName ?? template.shortDesc}`);
        });
        return;
      }

      if (subCmd.toLowerCase() === 'put' && itemKw) {
        const item = player.inventory.find((i) =>
          i.keywords
            .toLowerCase()
            .split(/\s+/)
            .some((k) => k.startsWith(itemKw)),
        );
        if (!item) return player.session.sendLine("You aren't carrying that.");

        player.inventory = player.inventory.filter((i) => i !== item);
        await db.insert(storageItems).values({
          ownerCharacterId: player.characterId,
          templateId: item.templateId,
          customName: item.shortDesc,
          overrides: item.properties,
        });

        player.session.sendLine(`{GYou store ${item.shortDesc} safely in your chest.{x`);
        return;
      }

      if (subCmd.toLowerCase() === 'get' && itemKw) {
        const stored = await db
          .select({ row: storageItems, template: itemTemplates })
          .from(storageItems)
          .innerJoin(itemTemplates, eq(storageItems.templateId, itemTemplates.id))
          .where(eq(storageItems.ownerCharacterId, player.characterId));

        const num = Number.parseInt(itemKw, 10);
        const match = !Number.isNaN(num)
          ? stored[num - 1]
          : stored.find(({ template }) =>
              template.keywords
                .toLowerCase()
                .split(/\s+/)
                .some((k) => k.startsWith(itemKw)),
            );

        if (!match) return player.session.sendLine('That item is not in your chest.');

        await db.delete(storageItems).where(eq(storageItems.id, match.row.id));
        player.inventory.push({
          templateId: match.template.id,
          keywords: match.template.keywords,
          shortDesc: match.row.customName ?? match.template.shortDesc,
          longDesc: match.template.longDesc,
          itemType: match.template.itemType,
          wearSlot: match.template.wearSlot,
          properties: { ...match.template.properties, ...match.row.overrides },
        });

        player.session.sendLine(
          `{GYou retrieve ${match.row.customName ?? match.template.shortDesc} from your chest.{x`,
        );
        return;
      }

      player.session.sendLine('Usage: chest list | chest put <item> | chest get <item|number>');
    },
    ['locker', 'vault'],
  );
}
